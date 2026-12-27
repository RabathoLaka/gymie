// Publish one prebuilt application at the repository root and one identical
// dist tree for a private server. No workstation files enter either manifest.
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, copyFileSync, mkdirSync, renameSync, readdirSync, unlinkSync, existsSync} from 'node:fs';
const privateBuild = process.argv.includes('--private');
if(!privateBuild && process.env.VITE_HOUSEHOLD_SERVER==='true') throw Error('Use npm run build:private');
const read = p => readFileSync(p);
const staticFiles = ['manifest.json','journal.json','push-sw.js',
  ...['icon-180.png','icon-192.png','icon-512.png','studio.webp','logo.webp','trail.webp','food.webp','community.jpg',
    ...['iphone','ipad'].flatMap(d=>['portrait','landscape'].map(o=>'apple-splash-'+d+'-'+o+'.png'))].map(x=>'assets/'+x)];
const videos = readdirSync('media/exercises').filter(f=>/^[a-z0-9-]+\.mp4$/.test(f)).sort().map(f=>'media/exercises/'+f);
if(videos.length!==36) throw Error('Expected 36 MP4 files');
const built = readdirSync('dist/assets').sort().map(f=>'assets/'+f);
const outputList='scripts/built-assets.json';
if (!privateBuild && existsSync(outputList)) {
  for (const file of JSON.parse(read(outputList))) {
    if (/^assets\/[\w.-]+-[\w-]{8}\.(js|woff2|css|png)$/.test(file) &&
        !built.includes(file) && existsSync(file)) unlinkSync(file);
  }
}
if(!privateBuild) writeFileSync(outputList, JSON.stringify(built,null,2)+'\n');
renameSync('dist/app.html','dist/index.html');
if(!privateBuild) for (const path of ['index.html',...built]) copyFileSync('dist/'+path,path);
for (const file of [...staticFiles,...videos]) {
  mkdirSync('dist/'+file.split('/').slice(0,-1).join('/'),{recursive:true});
  copyFileSync(file,'dist/'+file);
}
const shell=['index.html',...staticFiles,...built.filter(path=>!path.includes('/player-') && (privateBuild || !path.includes('firebase')) && !/\/(?:vision_bundle|zxing|browser-barcode|three)[.-]/.test(path))];
const hash = createHash('sha256');
for (const f of [...shell,...videos,...built]) hash.update(read('dist/'+f));
hash.update(read('scripts/service-worker.js'));
const sw=read('scripts/service-worker.js').toString().replace('__REVISION__',hash.digest('hex').slice(0,12))
  .replace('/*__SHELL__*/',JSON.stringify(shell,null,2));
writeFileSync('dist/sw.js',sw);
if(!privateBuild) copyFileSync('dist/sw.js','sw.js');
console.log('Installed',shell.length,'shell files and',videos.length,'offline exercise videos.');
