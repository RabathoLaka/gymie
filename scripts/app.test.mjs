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
