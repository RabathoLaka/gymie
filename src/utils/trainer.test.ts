import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import type { ExerciseItem, HouseholdProfile, ScheduledTrainerSession } from '../types/gymie';
import { issueTrainerToken } from '../trainerRoute';
import { EXACT_EXERCISE_CLIP_MAP } from './exerciseMedia';
import { createActiveWorkoutDraft } from './workoutSession';
import { commands, jointAngle, parseCommand, poseCue, sessionClash, tracksPose, trainerContext, wellnessTrends, type Point } from './trainer';

test('hands-free requests require complete commands and a separate confirmation',()=>{
  for(const c of commands) assert.equal(parseCommand('Gymie, '+c.toUpperCase()+'!'),c);
  for(const c of ['','unpause workout','cancel that set','do not log set','log set then confirm','confirm and finish workout']) assert.equal(parseCommand(c),undefined);
});

test('camera selects only reviewed movements and rejects low confidence frames',()=>{
  const supported=Object.keys(EXACT_EXERCISE_CLIP_MAP).filter(tracksPose);
  assert.equal(supported.length,12);
  for(const clip of ['calf-extension','wall-balls','ski-erg','leg-press','custom','__proto__']){
    assert.equal(tracksPose(clip),false);
    assert.match(poseCue(clip,[]),/demonstration/);
  }
  const make=(x:number,y:number,visibility=1)=>({x,y,visibility});
  const rows:Point[]=[];
  rows[11]=make(.2,.5);rows[23]=make(.5,.5);rows[27]=make(.8,.5,.74);
  assert.match(poseCue('plank',rows),/Step back/);
  rows[27].visibility=.75;
  assert.match(poseCue('plank',rows),/long line/);
  rows[27]=make(.5,.8);
  assert.match(poseCue('plank',rows),/hips/);
  assert.equal(jointAngle(rows[11],rows[23],rows[27]),90);
  assert.ok(Number.isNaN(jointAngle(rows[11],rows[11],rows[27])));
  rows[25]=make(.8,.5);
  assert.match(poseCue('ex-1',rows,16/9),/foot/);
});

test('coach bookings detect overlaps across midnight and allow adjacent appointments or own reschedule',()=>{
  const day=new Date(0).toISOString().slice(0,10);
  const session:ScheduledTrainerSession={
    id:'test',profileKey:'male',trainerName:'Test',trainerRole:'head_coach',
    title:'Test',scheduledDate:day,scheduledTime:'23:45',durationMin:30,status:'scheduled',
  };
  const start=Date.parse(day+'T23:45');
  assert.equal(sessionClash([session],start+20*60000,5),true);
  assert.equal(sessionClash([session],start-10*60000,15),true);
  assert.equal(sessionClash([session],start+30*60000,5),false);
  assert.equal(sessionClash([session],start-30*60000,30),false);
  assert.equal(sessionClash([session],start,15,session.id),false);
  assert.equal(sessionClash([{...session,status:'cancelled'}],start,15),false);
});

test('health summary uses available owner data in the last seven days only',()=>{
  const date=(offset:number)=>new Date(offset*86400000).toISOString().slice(0,10);
  const sample={profileKey:'male',loggedDate:date(0),steps:10,source:'manual'} as const;
  const trends=wellnessTrends('male',[
    sample,{...sample,profileKey:'female',steps:80},{...sample,loggedDate:date(-6),steps:12,sleepHours:8},
    {...sample,loggedDate:date(1),steps:30},{...sample,loggedDate:date(-7),steps:90},
    {...sample,loggedDate:date(-1),steps:0,stepsAvailable:false,activeCaloriesKcal:120},
  ],[{id:'synthetic',profileKey:'male',label:'Test',loggedDate:date(-2),activityType:'sleep_checkin',durationMin:0,pointsAwarded:0,sleepHours:7}],date(0));
  assert.deepEqual(trends,{steps:11,sleepHours:7.5,activeEnergy:120});
  assert.deepEqual(wellnessTrends('male',[],[],date(0)),{});
});

test('live summaries exclude names, arbitrary notes, invalid values and another account’s draft',()=>{
  const profile={profileKey:'male',name:'PRIVATE',goal:'Strength PRIVATE',targetCalories:0,targetProtein:0} as HouseholdProfile;
  const ex:ExerciseItem={id:'ex-1',name:'PRIVATE',muscleGroup:'Test',equipment:'Test',category:'Strength',defaultSets:1,defaultReps:'4',restSeconds:30,cue:'PRIVATE',motionType:'squat'};
  const draft=createActiveWorkoutDraft({profileKey:'male',title:'PRIVATE',dayIndex:0,exercises:[ex],lastPerformanceMap:{},nowMs:1});
  const row=draft.setsByExId[ex.id][0];
  Object.assign(row,{effort:'PRIVATE',done:true,weightKg:'PRIVATE',reps:4});
  const raw=trainerContext(profile,draft,[],{protein:0},{steps:10,PRIVATE:50});
  assert.ok(!raw.includes('PRIVATE'));
  assert.deepEqual(JSON.parse(raw),{goal:['strength'],training:'bb-squat',completed:1,lastReps:4,calorieTarget:0,proteinTarget:0,proteinG:0,trends:{steps:10}});
  const other=JSON.parse(trainerContext(profile,{...draft,profileKey:'female'},[]));
  assert.equal(other.training,undefined);
  assert.equal(other.completed,undefined);
});

test('live token requests reject missing consent, invalid roles and unapproved personal summaries without contacting Gemini',async()=>{
  const previous=process.env;
  try {
    process.env={};
    async function request(body:object,expected:number){
      let status=0;
      const res={
        set(k:string,v:string){assert.equal(k,'Cache-Control');assert.match(v,/no-store/);},
        status(n:number){status=n;return this;},
        json(value:object){assert.ok('error' in value);assert.ok(!('token' in value));},
      };
      await issueTrainerToken({body} as Request,res as unknown as Response);
      assert.equal(status,expected);
    }
    await request({role:'auto'},400);
    await request({role:'__proto__',consent:true},400);
    await request({role:'auto',consent:true},503);
    process.env.GEMINI_API_KEY='synthetic';
    await request({role:'head_coach',consent:true,context:true},403);
  }finally{process.env=previous;}
});
