// Prints gzipped JS/CSS sizes per page from Vite's manifest: tv.html, phone.html's initial page
// and its lazy scene chunk (SPEC §3: the monkey's scene is lazy-loaded). Writes dist/sizes.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = join(import.meta.dirname, '..', 'dist');
const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));

function closure(key, seen = new Set()) {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const imp of manifest[key]?.imports ?? []) closure(imp, seen);
  return seen;
}

function files(keys) {
  const out = new Set();
  for (const k of keys) {
    const e = manifest[k];
    if (!e) continue;
    out.add(e.file);
    for (const c of e.css ?? []) out.add(c);
  }
  return [...out];
}

function measure(list) {
  let raw = 0;
  let gz = 0;
  let js = 0;
  for (const f of list) {
    const buf = readFileSync(join(dist, f));
    raw += buf.length;
    const g = gzipSync(buf, { level: 9 }).length;
    gz += g;
    if (f.endsWith('.js')) js += g;
  }
  return { files: list, raw, gzip: gz, gzipJs: js };
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const tv = measure(files(closure('tv.html')));
const phoneInitialKeys = closure('phone.html');
const phoneInitial = measure(files(phoneInitialKeys));
const sceneKeys = new Set();
for (const d of manifest['phone.html']?.dynamicImports ?? [])
  for (const k of closure(d)) if (!phoneInitialKeys.has(k)) sceneKeys.add(k);
const scene = measure(files(sceneKeys));
const glb = ['kit/rock_largeA.glb', 'kit/barrel.glb'].map((f) => {
  const buf = readFileSync(join(dist, f));
  return { file: f, raw: buf.length, gzip: gzipSync(buf, { level: 9 }).length };
});

const result = { tv, phoneInitial, phoneScene: scene, glb };
writeFileSync(join(dist, 'sizes.json'), JSON.stringify(result, null, 2));
console.log('\nGzipped sizes (level 9):');
console.log(
  `  tv.html            JS ${kb(tv.gzipJs)}   (JS+CSS ${kb(tv.gzip)}, raw ${kb(tv.raw)})`,
);
console.log(
  `  phone.html initial JS ${kb(phoneInitial.gzipJs)}   (JS+CSS ${kb(phoneInitial.gzip)}, raw ${kb(phoneInitial.raw)})`,
);
console.log(
  `  phone scene chunk  JS ${kb(scene.gzipJs)}   (JS+CSS ${kb(scene.gzip)}, raw ${kb(scene.raw)})`,
);
for (const g of glb) console.log(`  ${g.file.padEnd(18)} ${kb(g.gzip)} gzip (${kb(g.raw)} raw)`);
