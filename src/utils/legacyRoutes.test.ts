import test from 'node:test';
import assert from 'node:assert/strict';
import {studioScope,readStudio} from '../db/legacyRoutes';
import {evaluateHouseholdAccess,parseHouseholdAuthConfig} from './householdAuth';

const env = {HOUSEHOLD_MALE_EMAIL:'one@example.test',HOUSEHOLD_FEMALE_EMAIL:'two@example.test',
  HOUSEHOLD_ALLOWED_EMAILS:'third@example.test',GYMIE_STUDIO_ROLES_CONFIRMED:'true'};
function fixture(email:string) {
  const user={email,uid:'sample',email_verified:true};
  const auth=evaluateHouseholdAccess(user,parseHouseholdAuthConfig(env));
  assert.ok(auth.allowed);
  return {user,member:auth.member};
}
test('Studio import requires confirmed distinct verified original roles',()=>{
  const {user,member}=fixture(env.HOUSEHOLD_FEMALE_EMAIL);
  const extra=fixture(env.HOUSEHOLD_ALLOWED_EMAILS);
  assert.deepEqual(studioScope(user,member,env),{role:'female',anchor:env.HOUSEHOLD_MALE_EMAIL});
  assert.equal(studioScope(extra.user,extra.member,env),null);
  assert.equal(studioScope({...user,email_verified:false},member,env),null);
  assert.equal(studioScope(user,member,{...env,GYMIE_STUDIO_ROLES_CONFIRMED:''}),null);
  assert.equal(studioScope(user,member,{...env,HOUSEHOLD_FEMALE_EMAIL:env.HOUSEHOLD_MALE_EMAIL}),null);
  assert.equal(studioScope(user,{...member,allowedProfileKeys:['male']},env),null);
});
test('Studio preview and copy use only scoped SELECTs and no unowned custom exercises',async()=>{
  const scope={anchor:env.HOUSEHOLD_MALE_EMAIL,role:'male' as const};
  const query=async(sql:string,binds:string[])=>{
    assert.match(sql,/^SELECT /);
    assert.doesNotMatch(sql,/custom_exercises/);
    assert.match(sql,/AND r.profile_key=\$3/);
    assert.deepEqual(binds,['household:'+scope.anchor,scope.anchor,scope.role]);
    if(sql.includes('COUNT(*)'))return {rows:[{n:1}]};
    return {rows:[
      {profile_key:'male',id:'1',image_data:'data:image/png;base64,YQ=='},
      {profile_key:'female',id:'2',image_data:'data:image/png;base64,Yg=='}
    ]};
  };
  const preview=await readStudio(scope,query,true);
  assert.equal(preview.communityPhotos,1);
  assert.equal((await readStudio(scope,query,false)).communityPhotos,undefined);
  const payload=await readStudio(scope,query,false,true);
  assert.equal((payload.communityPhotos as unknown[]).length,1);
  assert.doesNotMatch(JSON.stringify(payload),/female|Yg==/);
});

test('Studio SQL column mapping merges once while preserving newer device edits',async()=>{
  const {importGymieBackup}=await import('./v13Import');
  const entries=new Map<string,string>();
  const storage={
    getItem:(k:string)=>entries.get(k)??null,
    setItem:(k:string,v:string)=>{entries.set(k,v)},
    removeItem:(k:string)=>{entries.delete(k)}
  };
  const created='2000-01-01T00:00:00Z';
  const state=await readStudio({anchor:env.HOUSEHOLD_MALE_EMAIL,role:'female'},async sql=>{
    const data:Record<string,unknown>={profile_key:'female',id:'1'};
    const daily={logged_date:created.slice(0,10),logged_at_iso:created};
    if(sql.includes('FROM household_profiles'))Object.assign(data,{name:'Fixture B',goal:'Strength',blood_type:'O',target_calories:1,target_protein:1,target_carbs:1,target_fats:1,vitality_goal:1,club_branch:'',club_member_id:''});
    if(sql.includes('FROM workout_logs'))Object.assign(data,daily,{title:'Fixture',category:'Strength',calories_burned:1,duration_min:1,total_volume_kg:1,sets_completed:1,vitality_awarded:1,notes:''});
    if(sql.includes('FROM meal_logs'))Object.assign(data,daily,{name:'Fixture',source:'Fixture',meal_slot:'Lunch',calories:1,protein:1,carbs:1,fats:1});
    if(sql.includes('FROM trail_sessions'))Object.assign(data,daily,{trail_id:'test',trail_name:'Fixture',activity_type:'Cycle',distance_km:1,calories_burned:1,duration_min:1,avg_pace:'-'});
    if(sql.includes('FROM club_bookings'))Object.assign(data,{class_id:'class-1',class_title:'Fixture',club_brand:'Fixture',day_label:'Test',time_label:'-',instructor:'',status:'planned'});
    if(sql.includes('FROM community_photos'))Object.assign(data,{author_name:'Fixture',caption:'',image_data:'data:image/png;base64,YQ==',tag:'Test',likes:0,created_at:created});
    return {rows:[data]};
  },false,true);
  const payload=JSON.stringify({format:'gymie-15',state});
  assert.match(importGymieBackup(payload,storage),/Added 5 records/);
  const read=()=>JSON.parse(storage.getItem('gymie_v14_state')!);
  const old=read();
  old.workouts[0].notes='Newer edit';
  storage.setItem('gymie_v14_state',JSON.stringify(old));
  assert.match(importGymieBackup(payload,storage),/Added 0 records/);
  assert.equal(read().workouts[0].notes,'Newer edit');
  assert.equal(read().trailSessions[0].activityType,'Cycle');
  assert.deepEqual(Object.keys(read().profiles),['female']);
});
