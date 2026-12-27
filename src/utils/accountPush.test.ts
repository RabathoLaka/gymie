import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dueAlerts,validSchedule,validPushEndpoint,type Schedule} from '../db/pushSchedule';
const schedule:Schedule={
  timeZone:'Africa/Johannesburg',days:[0],sessions:[],notifyWorkoutReminders:true,notifyGoalUpdates:true,
  notifyPartnerChallenges:true,reminderTime:'07:00',reminderFrequency:'training_days',quietHoursEnabled:true,
  quietHoursStart:'21:00',quietHoursEnd:'06:30',
};
const day=(n:number,hour=5)=>new Date(Date.UTC(2000,0,n,hour));
const none={goal:false,partner:false};
test('push evaluates local time, weekly plans, daily and weekdays',()=>{
  assert.deepEqual(dueAlerts(schedule,day(3),none).map(j=>j.kind),['workout']);
  assert.deepEqual(dueAlerts(schedule,day(4),none),[]);
  assert.deepEqual(dueAlerts({...schedule,reminderFrequency:'weekdays'},day(1),none),[]);
  assert.equal(dueAlerts({...schedule,reminderFrequency:'daily'},day(1),none).length,1);
  assert.equal(dueAlerts({...schedule,reminderFrequency:'weekdays'},day(4),none).length,1);
});
test('push honours quiet hours, coalesces training with coaching, and respects independent opt-ins',()=>{
  assert.deepEqual(dueAlerts(schedule,day(3,20),{goal:true,partner:true}),[]);
  assert.deepEqual(dueAlerts(schedule,day(3,1),{goal:true,partner:true}),[]);
  assert.deepEqual(dueAlerts({...schedule,sessions:['2000-01-03T07:00'],notifyPartnerChallenges:false},day(3),{goal:true,partner:true}).map(j=>j.kind),['coach','goal']);
  assert.deepEqual(dueAlerts({...schedule,notifyWorkoutReminders:false,notifyGoalUpdates:false},day(3),{goal:true,partner:true}).map(j=>j.kind),['partner']);
});
test('push accepts only supported service endpoints and valid schedules',()=>{
  assert.equal(validSchedule(schedule),true);
  for (const bad of [{timeZone:'not_a_zone'},{days:[9]},{sessions:['2000-02-31T08:00']},{quietHoursEnd:'25:00'}]){
    assert.equal(validSchedule({...schedule,...bad}),false);
  }
  assert.equal(validPushEndpoint('https://web.push.apple.com/unit-fixture'),true);
  assert.equal(validPushEndpoint('https://unrelated.invalid/unit-fixture'),false);
  assert.equal(validPushEndpoint('http://web.push.apple.com/unit-fixture'),false);
});
test('worker directs displayed alerts to associated tabs and keeps live clients intact',async()=>{
  const handlers:Record<string,Function>={};
  const messages:any[]=[];
  let existing=false;
  const scope='https://fixture.example/app/';
  const self={
    addEventListener:(name:string,fn:Function)=>handlers[name]=fn,
    registration:{scope,showNotification:(_:string,options:any)=>messages.push(options)},
    clients:{matchAll:async()=>existing?[{url:scope,focus:async()=>{},postMessage:(m:unknown)=>messages.push(m)}]:[],
      openWindow:(url:string)=>messages.push(url)},
  };
  runInNewContext(readFileSync(new URL('../../push-sw.js',import.meta.url),'utf8'),{self,URL});
  let operation:unknown;
  const waitUntil=(value:unknown)=>{operation=value;};
  handlers.push({waitUntil,data:{json:()=>({kind:'coach',title:'private'})}});
  await operation;
  assert.equal(messages[0].body.includes('private'),false);
  const activate=(kind:string)=>handlers.notificationclick({notification:{close(){},data:{kind}},waitUntil});
  activate('goal');await operation;
  assert.equal(new URL(messages[1]).searchParams.get('open'),'progress');
  existing=true;activate('partner');await operation;
  assert.equal(messages[2].tab,'account');
  activate('other');await operation;assert.equal(messages[3].tab,'train');
});
