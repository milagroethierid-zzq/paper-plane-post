// Plays every mission in headless Edge with real key presses (and one mouse drag), the way a
// person would: launch with Space, steer with W/A/S/D, boost with Shift, brake with Space,
// pause with P, restart with R, and checks each outcome and that the console stays clean.
// node tools/playtest.mjs [missionNumber]

import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, sleep } from './edgeDriver.mjs';
import { MISSIONS } from '../game/src/missions.js';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = 8124;
const SLOW = 'timescale=0.3'; // slow motion, so a software renderer gives the key pilot enough frames
const only = Number(process.argv[2]) || null;
const DEG = Math.PI / 180;
const results = [];
const check = (ok, what) => {
  results.push({ ok, what });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
};

const wrap = (d) => ((d + 540) % 360) - 180;

/** Decides which keys to hold from the flight snapshot: a pilot that only uses the keyboard. */
function keyPilot(snap, mission, memory) {
  const pos = snap.pos;
  const keys = new Set();
  let target;
  let landing = false;
  const p = snap.pier;
  const fwd = [Math.sin(p.yaw), 0, -Math.cos(p.yaw)];
  const right = [Math.cos(p.yaw), 0, Math.sin(p.yaw)];
  const start = [p.touchdown[0] - fwd[0] * 16, p.deck, p.touchdown[2] - fwd[2] * 16];
  const along = (pos[0] - start[0]) * fwd[0] + (pos[2] - start[2]) * fwd[2];
  const across = (pos[0] - start[0]) * right[0] + (pos[2] - start[2]) * right[2];
  if (snap.nextTarget) target = snap.nextTarget;
  else {
    landing = true;
    const before = 16 - along;
    if (before > 45) {
      const d = before - 45;
      target = [p.touchdown[0] - fwd[0] * d, p.deck + Math.tan(7 * DEG) * d, p.touchdown[2] - fwd[2] * d];
    } else {
      const a = Math.min(along + 40, p.length);
      target = [start[0] + fwd[0] * a, p.deck - 2, start[2] + fwd[2] * a];
    }
  }
  const horiz = Math.hypot(target[0] - pos[0], target[2] - pos[2]);
  if (!landing && !memory.circling && target[1] - pos[1] - horiz * 0.06 > 18) {
    const t = mission.thermals.find((th) => th.top > target[1] && Math.hypot(th.x - pos[0], th.z - pos[2]) < 420);
    if (t) memory.circling = t;
  }
  if (memory.circling && (landing || pos[1] > Math.min(target[1] + 14, memory.circling.top - 30))) memory.circling = null;
  let aim = target;
  if (memory.circling) {
    const t = memory.circling;
    const a = Math.atan2(pos[2] - t.z, pos[0] - t.x) + 0.55;
    aim = [t.x + Math.cos(a) * t.r * 0.45, pos[1] + 10, t.z + Math.sin(a) * t.r * 0.45];
  }
  const want = Math.atan2(aim[0] - pos[0], -(aim[2] - pos[2])) / DEG;
  const yawErr = wrap(want - snap.heading);
  if (yawErr > 3) keys.add('KeyD');
  else if (yawErr < -3) keys.add('KeyA');
  const dist = Math.max(Math.hypot(aim[0] - pos[0], aim[2] - pos[2]), 1);
  const gammaWant = Math.max(-24, Math.min(14, Math.atan2(aim[1] - pos[1], dist) / DEG));
  const gamma = Math.atan2(snap.vy, Math.max(snap.speed, 1)) / DEG;
  if (gammaWant - gamma > 1.5) keys.add('KeyW');
  else if (gammaWant - gamma < -1.5) keys.add('KeyS');
  if (!landing && !memory.circling && (aim[1] - pos[1] > 4 || snap.speed < 9) && snap.boost > 0.05) keys.add('ShiftLeft');
  if (landing) {
    if (snap.speed > 15) keys.add('Space');
    if (pos[1] - p.deck < 6 && snap.vy < -2.2) {
      keys.delete('KeyS');
      keys.add('KeyW');
    }
    if (Math.abs(across) > 2) {
      keys.delete(across > 0 ? 'KeyD' : 'KeyA');
      if (Math.abs(yawErr) < 10) keys.add(across > 0 ? 'KeyA' : 'KeyD');
    }
  }
  return keys;
}

async function holdKeys(browser, held, wanted) {
  for (const k of [...held]) if (!wanted.has(k)) { await browser.keyUp(k); held.delete(k); }
  for (const k of wanted) if (!held.has(k)) { await browser.keyDown(k); held.add(k); }
}

const snap = (browser) => browser.eval('window.__ppp.snapshot()');

const server = spawn(process.execPath, [join(repo, 'serve.ts'), '--port', String(port)], { stdio: 'ignore' });
await sleep(600);
const browser = await launchBrowser({ width: 640, height: 360 });
try {
  // Title screen: a key press starts mission 1.
  await browser.open(`http://localhost:${port}/?${SLOW}`);
  await sleep(1500);
  let s = await snap(browser);
  check(s.mode === 'title' && s.menuOpen, 'title screen shows the mission menu');
  await browser.press('Digit1');
  await sleep(400);
  s = await snap(browser);
  check(s.mode === 'play' && s.state === 'ready' && s.mission === 1, 'pressing 1 starts mission 1 on the launch tower');

  for (const mission of MISSIONS) {
    if (only && mission.number !== only) continue;
    await browser.open(`http://localhost:${port}/?mission=${mission.number}&${SLOW}`);
    await sleep(800);
    s = await snap(browser);
    check(s.state === 'ready', `mission ${mission.number}: waits on the tower`);
    await browser.press('Space');
    await sleep(300);
    s = await snap(browser);
    check(s.state === 'flying' && s.speed > 5, `mission ${mission.number}: Space launches the plane (speed ${s.speed})`);

    // Pause and resume with P.
    await browser.press('KeyP');
    await sleep(300);
    const paused = await snap(browser);
    await sleep(500);
    const stillPaused = await snap(browser);
    check(paused.mode === 'paused' && paused.menuOpen && paused.time === stillPaused.time, `mission ${mission.number}: P pauses (clock frozen at ${paused.time}s)`);
    await browser.press('KeyP');
    await sleep(300);
    s = await snap(browser);
    check(s.mode === 'play' && !s.menuOpen, `mission ${mission.number}: P resumes`);

    const held = new Set();
    const memory = {};
    const t0 = Date.now();
    while (Date.now() - t0 < 900000) {
      s = await snap(browser);
      if (s.result || s.state !== 'flying') break;
      await holdKeys(browser, held, keyPilot(s, mission, memory));
      await sleep(40);
    }
    await holdKeys(browser, held, new Set());
    await browser.waitFor("window.__ppp.snapshot().mode === 'report'", 60000).catch(() => null);
    s = await snap(browser);
    check(s.ringsPassed >= 5, `mission ${mission.number}: keyboard flight threads rings (${s.ringsPassed}/${mission.rings.length})`);
    check(s.state === 'delivered', `mission ${mission.number}: lands on the pier and delivers (${s.state}${s.crash ? `: ${s.crash}` : ''}${s.landing ? `, ${s.landing.reason}` : ''}, ${s.time}s)`);
    check(s.mode === 'report' && s.menuOpen, `mission ${mission.number}: delivery report is shown (score ${s.result?.total}, stars ${s.result?.stars})`);

    // Restart with R from the report.
    await browser.press('KeyR');
    await sleep(500);
    s = await snap(browser);
    check(s.state === 'ready' && s.mode === 'play' && s.ringsPassed === 0, `mission ${mission.number}: R restarts the mission`);
  }

  if (!only || only === 1) {
    // A deliberate failure: dive straight into the sea, and the report names why.
    await browser.open(`http://localhost:${port}/?mission=1&${SLOW}`);
    await sleep(800);
    await browser.press('Space');
    await browser.keyDown('KeyS');
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      s = await snap(browser);
      if (s.state === 'crashed') break;
      await sleep(100);
    }
    await browser.keyUp('KeyS');
    check(s.state === 'crashed' && !!s.crash, `diving into the sea crashes with a reason: "${s.crash}"`);
    await browser.waitFor("window.__ppp.snapshot().mode === 'replay'", 60000).catch(() => null);
    s = await snap(browser);
    check(s.mode === 'replay', 'a crash plays the slow-motion replay of the last seconds');
    await sleep(2000);
    const playhead = (await snap(browser)).replay;
    check(playhead > s.replay, `the replay runs (playhead ${s.replay} -> ${playhead} s)`);
    await browser.press('Space');
    await browser.waitFor("window.__ppp.snapshot().mode === 'report'", 20000).catch(() => null);
    s = await snap(browser);
    check(s.mode === 'report' && s.result && s.result.stars === 0, 'Space skips the replay to the receipt, with no stamps');
    const receipt = await browser.eval("document.querySelector('.debrief .verdict')?.textContent + ' | ' + document.querySelectorAll('.debrief .chip').length + ' chips'");
    check(/RETURN TO SENDER \| [1-9]/.test(receipt), `the receipt says what happened (${receipt})`);

    // Mouse: launch with a click, then drag right to bank right.
    await browser.open(`http://localhost:${port}/?mission=1&${SLOW}`);
    await sleep(800);
    await browser.mouse('mousePressed', 320, 180);
    await browser.mouse('mouseReleased', 320, 180);
    await sleep(300);
    s = await snap(browser);
    check(s.state === 'flying', 'a mouse click launches the plane');
    const before = s.heading;
    await browser.mouse('mousePressed', 320, 180);
    for (let i = 1; i <= 10; i++) {
      await browser.mouse('mouseMoved', 320 + i * 12, 180);
      await sleep(30);
    }
    await sleep(7000);
    s = await snap(browser);
    await browser.mouse('mouseReleased', 440, 180);
    check(wrap(s.heading - before) > 15, `dragging the mouse right turns right (heading ${before} -> ${s.heading})`);
  }

  check(browser.errors.length === 0, `no console errors${browser.errors.length ? `:\n  ${browser.errors.join('\n  ')}` : ''}`);
} finally {
  await browser.close();
  server.kill();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
