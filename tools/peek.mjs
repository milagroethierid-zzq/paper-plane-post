// Opens the game headless at a query string, waits, prints the flight snapshot and any
// console errors, and saves a screenshot: node tools/peek.mjs "?mission=1" out/peek.jpg [waitMs]

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './edgeDriver.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const query = process.argv[2] ?? '';
const outFile = process.argv[3] ?? join(repo, 'out', 'peek.jpg');
const waitMs = Number(process.argv[4] ?? 3000);
const port = 8123;

mkdirSync(dirname(outFile), { recursive: true });
const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(port)], { stdio: 'ignore' });
await sleep(600);
const browser = await launchBrowser({ port: 9335 });
try {
  await browser.open(`http://localhost:${port}/${query}`);
  if (query.includes('shot=')) await browser.waitFor('window.__shotReady', 120000);
  await sleep(waitMs);
  const snap = await browser.eval('window.__ppp ? JSON.stringify(window.__ppp.snapshot()) : null').catch((e) => String(e));
  console.log('snapshot', snap);
  if (query.includes('shot=')) console.log('shot', JSON.stringify(await browser.eval('window.__shotReady')));
  const bytes = await browser.screenshot(outFile);
  console.log(`screenshot ${outFile} ${bytes} bytes`);
  console.log(browser.errors.length ? `ERRORS:\n${browser.errors.join('\n')}` : 'no console errors');
} finally {
  await browser.close();
  server.kill();
}
