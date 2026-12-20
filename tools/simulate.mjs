// Flies every mission with the autopilot in Node, at a fixed 60 Hz step and without a browser,
// to check the course can be flown: rings passed, landing verdict, time and the lowest margin.
// node tools/simulate.mjs [missionNumber] [--trace]

import { MISSIONS } from '../game/src/missions.js';
import { createHeightField } from '../game/src/terrain.js';
import { buildWorld } from '../game/src/world.js';
import { createRingCourse } from '../game/src/envelopeRings.js';
import { createGullFlocks } from '../game/src/gulls.js';
import { createEffects } from '../game/src/effects.js';
import { createFlightSession } from '../game/src/flightSession.js';
import { createAutopilot } from '../game/src/autopilot.js';

globalThis.performance ??= { now: () => 0 };
const stubRenderer = { createMesh: () => ({}) };
const only = Number(process.argv[2]) || null;
const trace = process.argv.includes('--trace');

for (const mission of MISSIONS) {
  if (only && mission.number !== only) continue;
  const heightAt = createHeightField(mission);
  const world = buildWorld(stubRenderer, mission, heightAt);
  const level = {
    heightAt,
    pier: world.pier,
    launchPos: world.launchPos,
    rings: createRingCourse(stubRenderer, mission, world.launchPos),
    gulls: createGullFlocks(stubRenderer, mission),
    effects: createEffects(mission),
  };
  const session = createFlightSession(mission, level);
  const pilot = createAutopilot();
  session.launch();
  let steps = 0;
  let minClear = Infinity;
  while (!session.result && steps < 60 * 300) {
    session.step(1 / 60, pilot.decide(session, heightAt));
    level.effects.update(1 / 60);
    steps++;
    const p = session.plane;
    if (session.state === 'flying') minClear = Math.min(minClear, p.pos[1] - Math.max(heightAt(p.pos[0], p.pos[2]), 0));
    if (trace && steps % 120 === 0) {
      console.log(`  t=${session.time.toFixed(0)} pos=${p.pos.map((v) => v.toFixed(0)).join(',')} spd=${p.speed.toFixed(1)} vy=${p.vy.toFixed(1)} boost=${p.boost.toFixed(2)} next=${session.rings.nextIndex}`);
    }
    for (const m of session.messages) if (m.age === 0) console.log(`  [${session.time.toFixed(1)}s] ${m.text}`);
  }
  console.log(`Mission ${mission.number} ${mission.name}: ${session.state}, rings ${session.rings.passedCount}/${session.rings.rings.length}, time ${session.time.toFixed(1)}s, paper ${session.plane.paper.toFixed(2)}, min clearance ${minClear.toFixed(1)}`);
  if (session.crash) console.log(`  crash: ${session.crash.reason}`);
  if (session.result) console.log(`  score ${session.result.total}, stars ${session.result.stars}`);
}
