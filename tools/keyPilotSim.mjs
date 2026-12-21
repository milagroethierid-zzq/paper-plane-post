// Flies the playtest's keyboard pilot in Node, deciding only every N simulation steps the way
// a slow browser does, to check it can finish every mission before a long browser run.
// node tools/keyPilotSim.mjs [--every 10] [--lag 6]   (lag: steps before a decision reaches the keys)

import { MISSIONS } from '../game/src/missions.js';
import { createHeightField } from '../game/src/terrain.js';
import { buildWorld } from '../game/src/world.js';
import { createRingCourse } from '../game/src/envelopeRings.js';
import { createGullFlocks } from '../game/src/gulls.js';
import { createEffects } from '../game/src/effects.js';
import { createFlightSession } from '../game/src/flightSession.js';
import { keyPilot } from './keyPilot.mjs';

globalThis.performance ??= { now: () => 0 };
const stubRenderer = { createMesh: () => ({}) };
const at = process.argv.indexOf('--every');
const everyList = at > 0 ? [Number(process.argv[at + 1])] : [1, 6, 12, 20];
const lagAt = process.argv.indexOf('--lag');
const lag = lagAt > 0 ? Number(process.argv[lagAt + 1]) : 0;

function snapshotOf(session) {
  const p = session.plane;
  return {
    pos: [...p.pos],
    heading: (p.yaw * 180) / Math.PI,
    speed: p.speed,
    vy: p.vy,
    boost: p.boost,
    nextTarget: session.rings.next ? session.rings.next.center : null,
    pier: { touchdown: session.pier.touchdown, yaw: session.pier.yaw, deck: session.pier.deck, length: session.pier.length },
  };
}

for (const every of everyList) {
  for (const mission of MISSIONS) {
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
    session.launch();
    const memory = {};
    let keys = new Set();
    const pending = [];
    let steps = 0;
    while (session.state === 'flying' || session.state === 'rollout') {
      if (steps % every === 0) pending.push({ at: steps + lag, keys: keyPilot(snapshotOf(session), mission, memory) });
      while (pending.length && pending[0].at <= steps) keys = pending.shift().keys;
      const input = {
        pitch: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
        turn: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
        boost: keys.has('ShiftLeft'),
        brake: keys.has('Space'),
      };
      session.step(1 / 60, input);
      level.effects.update(1 / 60);
      if (++steps > 60 * 300) break;
    }
    const why = session.crash ? ` (${session.crash.reason})` : session.landing ? ` (${session.landing.reason})` : '';
    console.log(`every ${String(every).padStart(2)} steps  mission ${mission.number}: ${session.state}, rings ${session.rings.passedCount}/6, ${session.time.toFixed(1)} s${why}`);
  }
}
