import type { Express } from 'express';
import { createHash } from 'node:crypto';
import type { AuthRequest } from '../middleware/auth.ts';
import { parseHouseholdAuthConfig } from '../utils/householdAuth.ts';
import { createPool } from './index.ts';

const db = createPool();
type Role = 'male' | 'female';

// The server stamps the recipient on an authenticated save. Never accept a
// recipient, UID, arbitrary profile selector or email address from the client.
export function pairFor(req:AuthRequest) {
  const { maleEmail, femaleEmail } = parseHouseholdAuthConfig(process.env);
  const email = req.household?.email;
  if (!req.user?.email_verified || !maleEmail || !femaleEmail || maleEmail===femaleEmail ||
      (email!==maleEmail && email!==femaleEmail)) return null;
  const key = createHash('sha256').update(JSON.stringify([maleEmail,femaleEmail])).digest('hex');
  const role: Role = email===maleEmail?'male':'female';
  return {key,role};
}

function number(value:unknown) { return typeof value==='number' && Number.isFinite(value) ? Math.max(0,value) : 0; }
function records(array:unknown,role:Role):any[] {
  return Array.isArray(array)?array.filter(r=>r && r.profileKey===role):[];
}
function label(value:unknown, limit=72) { return typeof value==='string'?value.trim().slice(0,limit):''; }
function parse(value:unknown) {
  if(typeof value!=='string')return null;
  try {return JSON.parse(value);}catch{return null;}
}

function summary(snapshot:any, role:Role, first:string, last:string, images:boolean) {
  const data=parse(snapshot?.gymie_v14_state);
  if(!data?.profiles?.[role])return null;
  const week=(items:any)=>records(items,role).filter(r=>typeof r.loggedDate==='string'&&r.loggedDate>=first&&r.loggedDate<=last);
  const workouts=week(data.workouts), trails=week(data.trailSessions);
  const recovery=week(parse(snapshot.gymie_recovery_logs_v1));
  const meals=week(data.meals).filter(r=>r.loggedDate===last);
  const days=new Set([...workouts,...trails,...recovery].map(r=>r.loggedDate));
  const shared=records(data.communityPhotos,role).filter(p=>typeof p.imageData==='string'&&p.imageData.length<2000000&&
      /^data:image\/(?:jpeg|png|webp);base64,/.test(p.imageData)).slice(0,6);
  const sessions=[...workouts.map(w=>({day:w.loggedDate,activity:label(w.title)||'Workout',minutes:Math.round(number(w.durationMin)),sets:number(w.setsCompleted)})),
    ...trails.map(t=>({day:t.loggedDate,activity:label(t.activityType)||'Outdoor',minutes:Math.round(number(t.durationMin)),sets:0}))]
      .sort((a,b)=>b.day.localeCompare(a.day)).slice(0,10);
  return { name:label(data.profiles[role].name,35)||'Member', days:days.size, workouts:workouts.length,
    km:Math.round(trails.reduce((n,t)=>n+number(t.distanceKm),0)*10)/10, recovery:new Set(recovery.map(r=>r.loggedDate)).size,
    nutrition:meals.length?{calories:Math.round(meals.reduce((n,m)=>n+number(m.calories),0)),protein:Math.round(meals.reduce((n,m)=>n+number(m.protein),0))}:null,
    sessions, photoCount:shared.length, photos:images?shared.map(p=>({image:p.imageData,caption:label(p.caption,240)})):[] };
}

// Mount after the common Firebase access and rate-limit middleware.
export function installHouseholdFeed(app:Express) {
  app.get('/api/account/household',async(req:AuthRequest,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const pair=pairFor(req);
    if(!pair)return res.json({configured:false});
    const other:Role=pair.role==='male'?'female':'male';
    try {
      const {rows}=await db.query(`SELECT uid=$1 AS mine,snapshot,revision FROM gymie_accounts
        WHERE uid=$1 OR (uid<>$1 AND snapshot->'__household'->>'key'=$2 AND snapshot->'__household'->>'role'=$3
        AND snapshot->'__household'->>'share'='true')`,[req.user!.uid,pair.key,other]);
      const own=rows.find(r=>r.mine);
      const partners=rows.filter(r=>!r.mine);
      const remote=partners.length===1?partners[0]:null;
      const today = new Date(Date.now()+7200000).toISOString().slice(0,10);
      const first = new Date(Date.parse(today)-6*86400000).toISOString().slice(0,10);
      const images=req.query.photos==='1';
      res.json({configured:true,sharing:own?.snapshot?.__household?.share!==false,
        today,first,self:summary(own?.snapshot,pair.role,first,today,false),
        partner:summary(remote?.snapshot,other,first,today,images),revision:remote?.revision??0});
    } catch {res.status(503).json({error:'Could not open the household feed.'});}
  });
  app.put('/api/account/partner-sharing',async(req:AuthRequest,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const pair=pairFor(req);
    if(!pair||typeof req.body?.enabled!=='boolean')return res.status(400).json({error:'Choose a household sharing setting.'});
    try {
      const stamp={...pair,share:req.body.enabled};
      const result=await db.query(`UPDATE gymie_accounts SET snapshot=jsonb_set(snapshot,'{__household}',$1::jsonb)
        WHERE uid=$2 AND snapshot IS NOT NULL AND (NOT $3::boolean OR NOT (snapshot ? '__household'))`,[JSON.stringify(stamp),req.user!.uid,req.body.initial===true]);
      if(!result.rowCount)return res.status(409).json({error:'Save the first cloud copy before changing this setting.'});
      res.json({sharing:stamp.share});
    }catch{res.status(503).json({error:'Could not change sharing.'});}
  });
}
