// `pnpm spike:ctm`: build the spike, serve it on the LAN with `vite preview --host`, and print the
// laptop URLs and the phone URL (LAN IP) with a QR code in the terminal. Plain HTTP is fine here:
// the spike needs no Wake Lock or gyro.
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';

const root = join(import.meta.dirname, '..');
const port = Number(process.env.PORT ?? 4173);
const bin = (name) => join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);

// Same ranking as @pcg/game-kit's pickLanAddress: physical adapters first, then 192.168 > 10 > 172.
const VIRTUAL = /vethernet|wsl|docker|virtualbox|vmware|hyper-v|vbox|utun|tailscale|zerotier/i;
function lanAddress() {
  let best = null;
  for (const [name, infos] of Object.entries(networkInterfaces())) {
    for (const i of infos ?? []) {
      const v4 = i.family === 'IPv4' || i.family === 4;
      if (!v4 || i.internal || i.address.startsWith('169.254.')) continue;
      const a = i.address;
      const rank = a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3;
      const score = (VIRTUAL.test(name) ? 10 : 0) + rank;
      if (!best || score < best.score) best = { address: a, score };
    }
  }
  return best?.address ?? null;
}

console.log('Building the spike…');
const build = spawnSync(bin('vite'), ['build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (build.status !== 0) process.exit(build.status ?? 1);
spawnSync(process.execPath, [join(root, 'scripts', 'sizes.mjs')], { cwd: root, stdio: 'inherit' });

const preview = spawn(bin('vite'), ['preview', '--host', '--port', String(port), '--strictPort'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'inherit'],
  shell: process.platform === 'win32',
});
let shown = false;
preview.stdout.on('data', async (chunk) => {
  if (shown) return;
  if (!/Local|localhost/.test(String(chunk))) return;
  shown = true;
  const ip = lanAddress();
  const local = `http://localhost:${port}`;
  const lan = ip ? `http://${ip}:${port}` : null;
  const phone = `${lan ?? local}/phone.html?hud=1`;
  console.log(`
────────────────────────────────────────────────────────────────
 Catch That Monkey! 3D spike is running (Ctrl+C to stop)

 Laptop (as the TV), in this order:
   ${local}/tv.html?keepers=4&hud=1      play keeper 1: WASD + Space
   ${local}/tv.html?keepers=4&bench=1    30 s benchmark card
   ${local}/tv.html?keepers=2&hud=1   ·   ${local}/tv.html?keepers=3&hud=1
   ${local}/tv.html?catch=1              catch cam after 3 s
   ${local}/poses.html                   every animation side by side
   ${local}/                             all links

 Phone (as the monkey), same Wi-Fi:
   ${phone}
   ${(lan ?? local)}/phone.html?bench=1
${lan ? '' : '\n   No LAN address found: connect the laptop to the same Wi-Fi as the phone.\n'}`);
  if (lan) {
    console.log(' Scan to open the phone page:\n');
    console.log(await QRCode.toString(phone, { type: 'terminal', small: true }));
  }
  console.log('────────────────────────────────────────────────────────────────');
});
preview.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => preview.kill(sig));
