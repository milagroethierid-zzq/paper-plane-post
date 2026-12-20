// Measures the frame rate of a running mission in headless Edge and reports the WebGL renderer
// in use: node tools/fps.mjs "?mission=1"

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './edgeDriver.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 8125;
const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(port)], { stdio: 'ignore' });
await sleep(600);
const browser = await launchBrowser({ width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 720) });
try {
  await browser.open(`http://localhost:${port}/${process.argv[2] ?? '?mission=1'}`);
  await sleep(1500);
  await browser.press('Space');
  // Optional page tweak before measuring, e.g. PRE="document.getElementById('hud').style.display='none'".
  if (process.env.PRE) await browser.eval(process.env.PRE);
  const info = await browser.eval(`(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  })()`);
  const fps = await browser.eval(`new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else resolve(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  })`);
  console.log(`renderer: ${info}\nfps: ${fps.toFixed(1)}`);
  const perf = await browser.eval('window.__ppp.perf()');
  if (perf) console.log('ms per layer:', Object.entries(perf).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
} finally {
  await browser.close();
  server.kill();
}
