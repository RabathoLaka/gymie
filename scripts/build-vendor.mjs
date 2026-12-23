// Run with Node after npm ci. Keep app libraries local so the home screen works offline.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const assets = join(root, 'assets');
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const read = path => readFileSync(path, 'utf8');
const nodePaths = process.env.NODE_PATH?.split(delimiter).filter(Boolean) ?? [];
mkdirSync(join(assets, 'images'), { recursive: true });

// Explicitly list icons selected by dynamic expressions or menu data.
const icons = new Set([
  'arrow-right', 'bar-chart-3', 'book-open', 'chart-column', 'check', 'chevron-right',
  'list', 'map-pin', 'maximize', 'moon', 'pause', 'play', 'plus', 'qr-code', 'sparkles',
  'sun', 'thermometer'
]);
for (const filename of readdirSync(root).filter(name => /^(index\.html|[\w-]+\.js)$/.test(name))) {
  const source = read(join(root, filename));
  for (const match of source.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)) icons.add(match[1]);
}
const names = [...icons].sort().map(name => name.replace(/(?:^|-)(.)/g, (_, char) => char.toUpperCase())).join(', ');
const contents = `
  import { Chart, BarController, BarElement, LineController, LineElement, PointElement,
           CategoryScale, LinearScale, Filler, Tooltip } from 'chart.js';
  import L from 'leaflet';
  import confetti from 'canvas-confetti';
  import { createIcons, ${names} } from 'lucide';
  Chart.register(BarController, BarElement, LineController, LineElement, PointElement,
                 CategoryScale, LinearScale, Filler, Tooltip);
  const icons = { ${names} };
  window.lucide = { createIcons(options) { createIcons({ ...options, icons }); } };
  window.Chart = Chart;
  window.L = L;
  window.confetti = confetti;
`;
const build = await esbuild.build({
  stdin: { contents, resolveDir:root, loader:'js' },
  bundle:true, minify:true, format:'iife', target:'safari15', nodePaths,
  legalComments:'none', banner:{ js:'/*! Third-party licences: vendor-licences.txt */' }, write:false
});
const packages = ['chart.js', '@kurkle/color', 'leaflet', 'lucide', 'canvas-confetti'];
const licences = packages.map(name => {
  const from = name === '@kurkle/color' ? createRequire(require.resolve('chart.js')) : require;
  const dir = join(dirname(from.resolve(name)), name === 'lucide' ? '../..' : '..');
  const pkg = JSON.parse(read(join(dir, 'package.json')));
  if (name !== pkg.name) throw new Error('Could not locate the licence for ' + name);
  const license = readdirSync(dir).find(file => /^license(\.md)?$/i.test(file));
  return name + ' ' + pkg.version + '\n\n' + read(join(dir, license)).replace(/\r\n/g, '\n').trim();
});
const leaflet = dirname(require.resolve('leaflet'));
const css = await esbuild.transform(read(join(leaflet, 'leaflet.css')), { loader:'css', minify:true, target:'safari15' });
for (const name of readdirSync(join(leaflet, 'images')).filter(name => name.endsWith('.png'))) {
  copyFileSync(join(leaflet, 'images', name), join(assets, 'images', name));
}
writeFileSync(join(assets, 'vendor-licences.txt'), licences.join('\n\n========================================\n\n') + '\n');
writeFileSync(join(assets, 'vendor.js'), build.outputFiles[0].contents);
writeFileSync(join(assets, 'leaflet.css'), css.code);
console.log('Built Gymie browser libraries with ' + icons.size + ' icon names.');
