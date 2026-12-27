import type { Express, RequestHandler } from 'express';
import { createPool } from './index.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { normalizeEmail, parseHouseholdAuthConfig, type HouseholdMemberContext } from '../utils/householdAuth.ts';
import { isSafeImageDataOrAsset } from '../utils/serverValidation.ts';

type Account = {uid?:string;email?:string;email_verified?:boolean};
type Scope = {anchor:string;role:'male'|'female'};

// Studio stored the primary email and a profile key, not individual Firebase UIDs.
// A host must confirm the original assignments before exposing that older partition.
export function studioScope(user:Account|undefined, member:HouseholdMemberContext|undefined,
  env:Record<string,string|undefined>):Scope|null {
  if(env.GYMIE_STUDIO_ROLES_CONFIRMED!=='true' || !user?.uid || user.email_verified!==true ||
     member?.mode!=='two-partner-isolated-writes' || member.allowedProfileKeys.length!==1) return null;
  const {maleEmail,femaleEmail}=parseHouseholdAuthConfig(env);
  if(!maleEmail || !femaleEmail || maleEmail===femaleEmail) return null;
  const email=normalizeEmail(user.email);
  const role=member.allowedProfileKeys[0];
  if((role!=='male' && role!=='female') || member.defaultProfileKey!==role ||
    member.email!==email || email!==(role==='male'?maleEmail:femaleEmail)) return null;
  return {anchor:maleEmail,role};
}

// Project only the selected partner's fields. Studio custom exercises did not store an
// owner profile, so they cannot safely be included. Optional fields vary by SQL version.
const sources = {
  profiles:['household_profiles',`r.name,r.goal,r.blood_type,r.target_calories,r.target_protein,r.target_carbs,
    r.target_fats,r.club_branch,r.club_member_id,r.vitality_goal,
    (to_jsonb(r)->>'target_fibre')::int AS target_fibre,(to_jsonb(r)->>'age_years')::int AS age_years,
    (to_jsonb(r)->>'height_cm')::int AS height_cm,(to_jsonb(r)->>'body_weight_kg')::real AS body_weight_kg,
    to_jsonb(r)->>'sex_option' AS sex_option,to_jsonb(r)->>'activity_level' AS activity_level,
    to_jsonb(r)->>'equipment' AS equipment,to_jsonb(r)->>'experience_level' AS experience_level,
    (to_jsonb(r)->>'weekly_days_target')::int AS weekly_days_target`],
  workouts:['workout_logs',`r.title,r.category,r.duration_min,r.calories_burned,r.total_volume_kg,
    r.sets_completed,r.vitality_awarded,r.notes,r.logged_date,r.created_at AS logged_at_iso`],
  meals:['meal_logs',`r.name,r.source,r.calories,r.protein,r.carbs,r.fats,
    (to_jsonb(r)->>'fibre_g')::int AS fibre,r.meal_slot,r.logged_date,r.created_at AS logged_at_iso`],
  trailSessions:['trail_sessions',`r.trail_id,r.trail_name,r.activity_type,r.distance_km,r.duration_min,
    r.calories_burned,r.avg_pace,r.logged_date,r.created_at AS logged_at_iso`],
  bookings:['club_bookings',`r.class_id,r.class_title,r.club_brand,r.day_label,r.time_label,
    r.instructor,r.status,r.created_at AS updated_at_iso`],
  communityPhotos:['community_photos','r.author_name,r.caption,r.image_data,r.tag,r.likes,r.created_at']
} as const;
type Category=keyof typeof sources;
const categories=Object.keys(sources) as Category[];
type Query = (text:string, values:string[])=>Promise<{rows:Record<string,unknown>[]}>;

export async function readStudio(scope:Scope, query:Query, preview:boolean, photos=false) {
  const result:Record<string,unknown>={activeProfileKey:scope.role};
  for(const kind of categories) {
    if(kind==='communityPhotos' && !photos && !preview) continue;
    const [table,fields]=sources[kind];
    const projection=preview?'COUNT(*)::int AS n':'r.id::text AS id,r.profile_key,'+fields;
    const sort=preview?'':kind==='profiles'?'ORDER BY r.updated_at DESC NULLS LAST, r.id DESC LIMIT 1':'ORDER BY r.id DESC';
    const {rows}=await query(`SELECT ${projection} FROM ${table} r INNER JOIN users u ON u.id=r.user_id
      WHERE u.uid=$1 AND lower(u.email)=$2 AND r.profile_key=$3 ${sort}`,
      ['household:'+scope.anchor,scope.anchor,scope.role]);
    if(preview){result[kind]=Number(rows[0]?.n||0);continue;}
    const own=rows.filter(r=>r.profile_key===scope.role).map(row=>Object.fromEntries(
      Object.entries(row).filter(([,v])=>v!=null).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),v])
    ));
    if(kind==='profiles') result[kind]=own.length?{[scope.role]:own[0]}:{};
    else if(kind==='communityPhotos') result[kind]=own.filter(p=>isSafeImageDataOrAsset(p.imageData));
    else result[kind]=own;
  }
  return result;
}

export function installLegacyRoutes(app:Express, limit:(n:number,ms:number)=>RequestHandler) {
  const serve=(preview:boolean):RequestHandler=>(request,res)=>{
    const req=request as AuthRequest;
    const scope=studioScope(req.user,req.household,process.env);
    if(!scope){res.status(403).json({error:'Studio import is unavailable for this account.'});return;}
    if(!preview && (req.body?.confirm!==true || req.body.profile!==scope.role)){
      res.status(400).json({error:'Review the Studio profile first.'});return;
    }
    const pool=createPool();
    void readStudio(scope,(text,values)=>pool.query(text,values),preview,req.body?.photos===true)
      .then(data=>res.json(data))
      .catch(()=>res.status(503).json({error:'Studio records are unavailable. No records changed.'}));
  };
  app.use('/api/legacy',requireAuth,limit(8,60000));
  app.get('/api/legacy/studio',serve(true));
  app.post('/api/legacy/studio',serve(false));
}
