import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const html = read('index.html');
const worker = read('sw.js');
const main = html.split('<script>').at(-1).split('</script>')[0];

test('check executable sources and install assets',()=>{
  for(const js of [main,worker,...['home.js','duo.js','push-sw.js','journal.js'].map(read)]) new vm.Script(js);
  const manifest=JSON.parse(read('manifest.json'));
  assert.equal(manifest.scope,'./');
  assert.match(html,/serviceWorker.register\('\.\/sw.js'/);
  assert.match(worker,/['"]gymie-v13['"]/);
  for(const item of manifest.icons)assert.ok(existsSync(item.src));
  for(const [,file] of worker.match(/const SHELL =[\s\S]*?\.map\(assetURL\)/)[0].matchAll(/'([^']+)'/g)) assert.ok(existsSync(file),file);
});
test('every clip is named in the worker, exercise library and player',()=>{
  const media=readdirSync('media/exercises').filter(f=>f.endsWith('.mp4')).map(x=>x.slice(0,-4)).sort();
  assert.equal(media.length,36);
  const ids=JSON.parse(main.match(/const clips = new Set\((\[.*?\])\)/)[1]);
  assert.deepEqual(ids,media);
  for(const id of media) {
    assert.ok(worker.includes(id),id);
    assert.match(main,new RegExp("id: *'"+id+"'"));
    const clip=readFileSync('media/exercises/'+id+'.mp4');
    assert.equal(clip.toString('ascii',4,8),'ftyp');
    assert.ok(clip.includes('avc1'));
  }
  for(const id of ['skierg-row','wall-balls','leg-press']) assert.ok(!ids.includes(id));
});
test('range playback returns valid partial responses and rejects out of range bytes',async()=>{
  const src=worker.slice(worker.indexOf('async function play('),worker.indexOf("self.addEventListener('fetch'"));
  const play=vm.runInNewContext(src+'\nplay',{wholeVideo:async()=>new Blob(['0123456789']),Headers,Response});
  for(const [range,status,body] of [['bytes=0-1',206,'01'],['bytes=-2',206,'89'],['bytes=8-',206,'89'],['bytes=13-',416,'']]){
    const response=await play(new Request('https://example.org/gymie/test.mp4',{headers:{Range:range}}));
    assert.equal(response.status,status);
    assert.equal(await response.text(),body);
  }
});
test('warm-up and recovery previews match all timed movements without strength substitutions',()=>{
  const section=(start,end)=>main.slice(main.indexOf(start),main.indexOf(end,main.indexOf(start)));
  const src=[
    section('const EXERCISES =','const GYM_PROFILES ='),
    section('const STRETCHES =','const AI_COACH_AGENTS ='),
    section('function findExercise(', 'function getEx('),
    section('function getEx(', '\n'),
    section('const clips =','const baseLibrary ='),
    section('function workoutExercise(', 'function restoreWorkout('),
    section('function renderHeroAnimation(', 'function openAnimModal('),
    '({startFlow, flowCard, getEx, renderHeroAnimation})'
  ].join('\n');
  for(const key of ['warmup','recovery']) {
    const state={activeProfile:'a'};
    const noop=()=>{};
    const app=vm.runInNewContext(src,{state,restoreWorkout:noop,updateHeader:noop,navigate:noop,escapeHTML:v=>v,matchMedia:()=>({matches:false})});
    const card=app.flowCard(key,'','');
    app.startFlow(key);
    const session=state.activeSession;
    assert.equal(session.mobility,key);
    assert.equal(session.exercises.length,5);
    const ids=Array.from(session.exercises,item=>item.id);
    assert.deepEqual(ids,Array.from(card.matchAll(/openAnimModal\('([^']+)'\)/g),m=>m[1]));
    assert.equal(session.exercises.reduce((s,x)=>s+x.sets[0].r,0)+30*(ids.length-1),300);
    for(const item of session.exercises) {
      assert.ok(item.timed);
      assert.equal(item.sets.length,1);
      assert.equal(item.sets[0].w,0);
      const ex=app.getEx(item.id);
      assert.equal(item.id,ex.id);
      assert.ok(card.includes(ex.name));
      const rendered=app.renderHeroAnimation(ex,true);
      if(key==='recovery' && item.id!=='ankle-mobility') {
        assert.match(rendered,/Form guide/);
        assert.doesNotMatch(rendered,/<video/);
      } else assert.ok(rendered.includes('./media/exercises/'+item.id+'.mp4'));
    }
  }
  assert.ok(main.includes("startWorkout(getEx('${id}').name, ['${id}'])"));
});
