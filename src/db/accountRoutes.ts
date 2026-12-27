import {installHouseholdFeed, pairFor} from './householdFeed.ts';
import type { Express, RequestHandler, Response } from 'express';
import {randomUUID} from 'node:crypto';
import {createPool} from './index.ts';
import {adminAuth, getWebConfig} from '../lib/firebase-admin.ts';
import {type AuthRequest, requireAuth} from '../middleware/auth.ts';
import {validGoal, usernamePattern} from '../utils/accountCommunity.ts';
import {validSnapshot} from '../utils/accountStorage.ts';
import {normalizeEmail, parseHouseholdAuthConfig} from '../utils/householdAuth.ts';

const pool = createPool();
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const invalid = (res:Response) => res.status(400).json({error:'Check your details and try again.'});
function wrap(handler:(req:AuthRequest,res:Response)=>Promise<unknown>):RequestHandler {
  return (req,res) => {
    res.setHeader('Cache-Control','no-store');
    void handler(req,res).catch((e) => {
      if (!res.headersSent) {
        if (e?.code === '23505') res.status(409).json({error:'Choose a different username.'});
        else res.status(503).json({error:'Account service unavailable. Your device records are unchanged.'});
      }
    });
  };
}

export function installAccountRoutes(app:Express, limit:(n:number, ms:number)=>RequestHandler) {
  // Verify username credentials with Identity Toolkit before disclosing the
  // corresponding address to Firebase's browser SDK. No lookup API or logging.
  app.post('/api/account/username-login',limit(8,60_000),wrap(async(req,res) => {
    const fail = () => res.status(401).json({error:'Check your sign-in details.'});
    if (!req.secure && !['127.0.0.1','localhost','::1'].includes(req.hostname)) return fail();
    const name = String(req.body?.username || '').toLowerCase();
    const pass = req.body?.password;
    if (!usernamePattern.test(name) || typeof pass !== 'string' || !pass || pass.length > 4096) return fail();
    const {rows} = await pool.query('SELECT uid FROM gymie_accounts WHERE username=$1',[name]);
    const found = rows[0] && await adminAuth.getUser(rows[0].uid);
    const email = normalizeEmail(found?.email);
    if (!email || !found.emailVerified || found.disabled ||
        !parseHouseholdAuthConfig(process.env).allowedEmails.includes(email)) return fail();
    const key = getWebConfig().apiKey;
    if (!key) return fail();
    const login = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(key),{
      method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),
      body:JSON.stringify({email,password:pass,returnSecureToken:true}),
    });
    if (!login.ok) return fail();
    const proof = await login.json();
    if (!proof.idToken || proof.mfaPendingCredential || proof.localId !== found.uid) return fail();
    return res.json({email});
  }));
  app.use('/api/account', requireAuth, limit(90,60_000));
  installHouseholdFeed(app);
  app.get('/api/account/snapshot',wrap(async(req,res)=>{
    const uid = req.user!.uid;
    await pool.query('INSERT INTO gymie_accounts(uid) VALUES($1) ON CONFLICT DO NOTHING',[uid]);
    const pair = pairFor(req);
    const {rows} = await pool.query('SELECT username,revision,snapshot ? \'__household\' AS paired,snapshot - \'__household\' AS snapshot,updated_at FROM gymie_accounts WHERE uid=$1',[uid]);
    res.json({...rows[0],pairOnSync:!!pair && !!rows[0].snapshot && !rows[0].paired,profile:req.household!.defaultProfileKey});
  }));
  app.put('/api/account/snapshot',wrap(async(req,res)=>{
    const {snapshot,revision} = req.body ?? {};
    if (!Number.isSafeInteger(revision) || revision < 0 || !validSnapshot(snapshot)) return invalid(res);
    const pair = pairFor(req);
    const r = await pool.query(`UPDATE gymie_accounts SET
      snapshot=$1::jsonb || CASE WHEN $4::jsonb IS NULL THEN '{}'::jsonb ELSE
        jsonb_build_object('__household',$4::jsonb || jsonb_build_object('share',
          coalesce(snapshot->'__household'->'share','true'::jsonb))) END,
      revision=revision+1,updated_at=now() WHERE uid=$2 AND revision=$3 RETURNING revision`,
      [JSON.stringify(snapshot),req.user!.uid,revision,pair?JSON.stringify(pair):null]);
    if (!r.rowCount) return res.status(409).json({error:'There is a newer copy on another device.'});
    res.json(r.rows[0]);
  }));
  app.put('/api/account/username',wrap(async(req,res)=>{
    const name=String(req.body?.username||'').trim().toLowerCase();
    if (!usernamePattern.test(name)) return invalid(res);
    const changed = await pool.query('UPDATE gymie_accounts SET username=$1 WHERE uid=$2 RETURNING username',[name,req.user!.uid]);
    if (!changed.rowCount) return invalid(res);
    res.json(changed.rows[0]);
  }));
  app.get('/api/account/groups',wrap(async(req,res)=>{
    const {rows} = await pool.query(`
      SELECT g.id,g.title,g.metric,g.target,g.starts::text,g.ends::text,g.owner=$1 AS host,
        CASE WHEN g.owner=$1 THEN g.invitation END AS invitation,me.alias,me.progress,me.milestone,
        COALESCE((SELECT json_agg(json_build_object('alias',m.alias,'progress',m.progress,'milestone',m.milestone)
          ORDER BY m.progress DESC) FROM gymie_members m
          WHERE m.group_id=g.id AND m.progress IS NOT NULL AND me.progress IS NOT NULL),'[]') AS board
      FROM gymie_groups g INNER JOIN gymie_members me ON me.group_id=g.id
      WHERE me.uid=$1 ORDER BY g.ends DESC`, [req.user!.uid]);
    res.json(rows);
  }));
  app.post('/api/account/groups',wrap(async(req,res)=>{
    const uid=req.user!.uid, body=req.body;
    if (body?.action==='create' && validGoal(body)) {
      const id=randomUUID();
      await pool.query(`WITH g AS (
        INSERT INTO gymie_groups(id,owner,title,metric,target,starts,ends)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,owner)
        INSERT INTO gymie_members(group_id,uid) SELECT id,owner FROM g`,
        [id,uid,body.title.trim(),body.metric,body.target,body.starts,body.ends]);
      return res.json({id});
    }
    if (body?.action==='join' && uuid.test(body.invitation)) {
      const r=await pool.query(`INSERT INTO gymie_members(group_id,uid)
        SELECT id,$1 FROM gymie_groups WHERE invitation=$2 AND ends>=CURRENT_DATE ON CONFLICT DO NOTHING`,[uid,body.invitation]);
      return r.rowCount ? res.json({ok:true}) : invalid(res);
    }
    if (!uuid.test(body?.id)) return invalid(res);
    const args=[body.id,uid];
    let changed;
    if (body.action==='invite' || body.action==='revoke') {
      changed=await pool.query('UPDATE gymie_groups SET invitation=$3 WHERE id=$1 AND owner=$2',[...args,body.action==='invite'? randomUUID():null]);
    } else if (body.action==='leave') {
      changed=await pool.query('DELETE FROM gymie_members WHERE group_id=$1 AND uid=$2 AND NOT EXISTS (SELECT 1 FROM gymie_groups WHERE id=$1 AND owner=$2)',args);
    } else if (body.action==='close') {
      changed=await pool.query('DELETE FROM gymie_groups WHERE id=$1 AND owner=$2',args);
    } else if (body.action==='hide') {
      changed=await pool.query('UPDATE gymie_members SET alias=NULL,progress=NULL,milestone=NULL WHERE group_id=$1 AND uid=$2',args);
    } else if (body.action==='share' && typeof body.alias==='string' && body.alias.trim() && body.alias.length<=24 &&
        Number.isFinite(body.progress) && body.progress>=0 && body.progress<=1e6) {
      changed=await pool.query(`UPDATE gymie_members SET alias=$3,progress=$4,milestone=$5
        WHERE group_id=$1 AND uid=$2`,[...args,body.alias.trim(),body.progress,body.milestone===true?'Goal reached':null]);
    }
    if (!changed?.rowCount) return invalid(res);
    return res.json({ok:true});
  }));
  app.delete('/api/account',wrap(async(req,res)=>{
    if (req.body?.confirm!=='DELETE' || Date.now()/1000 - req.user!.auth_time > 300) {
      return res.status(403).json({error:'Sign out and sign back in before deleting your account.'});
    }
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const uid=req.user!.uid, owner=req.household!.householdUid;
      await client.query('DELETE FROM gymie_accounts WHERE uid=$1',[uid]);
      for (const table of ['household_profiles','workout_logs','meal_logs','club_bookings','community_photos','custom_exercises','trail_sessions']) {
        await client.query('DELETE FROM '+table+' WHERE user_id IN (SELECT id FROM users WHERE uid=$1)',[owner]);
      }
      await client.query('DELETE FROM users WHERE uid=$1',[owner]);
      await client.query('COMMIT');
    } catch(error) {await client.query('ROLLBACK'); throw error;}
    finally {client.release();}
    try { await adminAuth.deleteUser(req.user!.uid); }
    catch { return res.status(503).json({error:'Cloud records removed. Sign-in removal failed. Retry account deletion.'}); }
    return res.json({ok:true});
  }));
}
