// Renders the screenshot scenes in headless Edge at 1280 x 720 and saves them to screenshots/
// as JPEGs under the gate's 256 KiB cap: node tools/takeShots.mjs

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './edgeDriver.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 8126;
const MAX_BYTES = 256 * 1024;
// Name order is cover order: the in-flight chase view first.
const SHOTS = [
  ['1-flight-morning-mail.jpg', 'cover'],
  ['2-crosswind-final-approach.jpg', 'approach'],
  ['3-crash-replay.jpg', 'replay'],
  ['4-delivery-receipt.jpg', 'receipt'],
];

mkdirSync(join(repo, 'screenshots'), { recursive: true });
const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(port)], { stdio: 'ignore' });
await sleep(600);
const browser = await launchBrowser({ width: 1280, height: 720, port: 9334 });
try {
  for (const [file, scene] of SHOTS) {
    await browser.open(`http://localhost:${port}/?shot=${scene}`);
    const ready = await browser.waitFor('window.__shotReady', 180000);
    await sleep(800);
    let quality = 88;
    let bytes = Infinity;
    while (bytes > MAX_BYTES && quality >= 50) {
      bytes = await browser.screenshot(join(repo, 'screenshots', file), { format: 'jpeg', quality });
      quality -= 6;
    }
    console.log(`${file}: scene ${scene}, ${ready.steps} steps (${(ready.steps / 60).toFixed(1)} s of flight), ${bytes} bytes`);
  }
  if (browser.errors.length) console.log(`console errors:\n${browser.errors.join('\n')}`);
} finally {
  await browser.close();
  server.kill();
}
