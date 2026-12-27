import type {Express, RequestHandler, Response} from 'express';
import {randomUUID} from 'node:crypto';
import {sendNotification} from 'web-push';
import {createPool} from './index.ts';
import {requireAuth, type AuthRequest} from '../middleware/auth.ts';
import {dueAlerts,validPushEndpoint,validSchedule} from './pushSchedule.ts';
import {adminAuth} from '../lib/firebase-admin.ts';
import {evaluateHouseholdAccess,parseHouseholdAuthConfig} from '../utils/householdAuth.ts';

function vapid() {
  const {VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:subject}=process.env;
  if(!subject||!publicKey||!privateKey||!/^mailto:|^https:\/\//.test(subject)||
    !/^[\w-]{87}$/.test(publicKey)||!/^[\w-]{43}$/.test(privateKey))return null;
  return {publicKey,privateKey,subject};
}

const pool=createPool();
const unavailable=(res:Response)=>res.status(503).json({error:'Scheduled notifications are unavailable on this host.'});
function route(fn:(req:AuthRequest,res:Response)=>Promise<unknown>):RequestHandler {
  return (req,res)=>{void fn(req,res).catch(()=>unavailable(res));};
}

export function installPushRoutes(app:Express,limit:(n:number,ms:number)=>RequestHandler) {
  app.use('/api/push',requireAuth,limit(24,60000));
  app.get('/api/push/config',route(async(_req,res)=>{
    const config=vapid();
    if(!config)return res.json({enabled:false});
    await pool.query('SELECT 1 FROM gymie_push LIMIT 0');
    return res.json({enabled:true,key:config.publicKey});
  }));
  app.put('/api/push/device',route(async(req,res)=>{
    const {subscription,schedule}=req.body??{};
    if(!vapid())return unavailable(res);
    if(!validPushEndpoint(subscription?.endpoint)||!validSchedule(schedule)||
       !/^[a-zA-Z0-9_-]{87}$/.test(subscription?.keys?.p256dh)||!/^[a-zA-Z0-9_-]{22}$/.test(subscription?.keys?.auth))
      return res.status(400).json({error:'Invalid device or reminder settings.'});
    const keys={p256dh:subscription.keys.p256dh,auth:subscription.keys.auth};
    const {rowCount}=await pool.query(`INSERT INTO gymie_push(id,uid,endpoint,keys,schedule) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT(endpoint) DO UPDATE SET keys=EXCLUDED.keys,schedule=EXCLUDED.schedule,
      partner_at=CASE WHEN EXCLUDED.schedule->>'notifyPartnerChallenges'='true' THEN gymie_push.partner_at END,
      goal_at=CASE WHEN EXCLUDED.schedule->>'notifyGoalUpdates'='true' THEN gymie_push.goal_at END
      WHERE gymie_push.uid=EXCLUDED.uid`, [randomUUID(),req.user!.uid,subscription.endpoint,keys,schedule]);
    if(!rowCount)return res.status(409).json({error:'Disconnect the existing account before switching reminders.'});
    res.json({ok:true});
  }));
  app.post('/api/push/progress',route(async(req,res)=>{
    if(!vapid())return unavailable(res);
    await pool.query("UPDATE gymie_push SET goal_at=now() WHERE uid=$1 AND schedule->>'notifyGoalUpdates'='true'",[req.user!.uid]);
    res.json({ok:true});
  }));
  app.delete('/api/push/device',route(async(req,res)=>{
    if(!validPushEndpoint(req.body?.endpoint))return res.status(400).json({error:'Choose a valid device.'});
    await pool.query('DELETE FROM gymie_push WHERE endpoint=$1 AND uid=$2',[req.body.endpoint,req.user!.uid]);
    res.json({ok:true});
  }));

  // A private, always-on Express process runs this worker. SQL receipts deduplicate replicas.
  if(vapid()&&process.env.GYMIE_PUSH_WORKER!=='off'){
    let busy=false;
    const run=async()=>{
      if(busy)return;
      busy=true;
      try{await deliverPush();}catch{console.warn('Gymie could not check scheduled reminders.');}finally{busy=false;}
    };
    setInterval(run,30000).unref();
    void run();
  }
}
export async function deliverPush(now=new Date()) {
  const config=vapid();
  if(!config) return;
  await pool.query("DELETE FROM gymie_push_receipts WHERE claimed_at < now() - interval '3 days'");
  const {rows}=await pool.query(`SELECT id,uid,endpoint,keys,schedule,
    goal_at > now() - interval '18 hours' AS goal,partner_at > now() - interval '18 hours' AS partner
    FROM gymie_push`);
  for(const r of rows){
    if(!validSchedule(r.schedule)||!validPushEndpoint(r.endpoint))continue;
    const jobs=dueAlerts(r.schedule,now,r);
    if(!jobs.length)continue;
    const owner=await adminAuth.getUser(r.uid).catch(()=>null);
    if(!owner||owner.disabled||!evaluateHouseholdAccess({uid:owner.uid,email:owner.email,
      email_verified:owner.emailVerified},parseHouseholdAuthConfig(process.env)).allowed)continue;
    for(const job of jobs) {
      const claim=await pool.query('INSERT INTO gymie_push_receipts(device,occurrence) VALUES ($1,$2) ON CONFLICT DO NOTHING',[r.id,job.key]);
      if(!claim.rowCount)continue;
      try {
        await sendNotification({endpoint:r.endpoint,keys:r.keys},JSON.stringify({kind:job.kind}),{vapidDetails:config,TTL:120,timeout:8000});
        if(job.kind==='goal'||job.kind==='partner'){
          const column=job.kind==='goal'?'goal_at':'partner_at';
          await pool.query('UPDATE gymie_push SET '+column+'=NULL WHERE id=$1 AND '+column+' <= $2',[r.id,now]);
        }
      } catch(e:any){
        if(e?.statusCode===404||e?.statusCode===410){await pool.query('DELETE FROM gymie_push WHERE id=$1',[r.id]);break;}
        await pool.query('DELETE FROM gymie_push_receipts WHERE device=$1 AND occurrence=$2',[r.id,job.key]);
      }
    }
  }
}
