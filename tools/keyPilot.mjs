// The playtest's keyboard pilot: from a flight snapshot it decides which keys to hold, like a
// person with only W, A, S, D, Shift and Space. Shared by tools/playtest.mjs (real key presses
// in Edge) and tools/keyPilotSim.mjs (the same decisions flown in Node, to tune it quickly).

const DEG = Math.PI / 180;
export const wrap = (d) => ((d + 540) % 360) - 180;

/** Decides which keys to hold from the flight snapshot: a pilot that only uses the keyboard. */
export function keyPilot(snap, mission, memory) {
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
    // Close in, fly the pier's line by the ground track (heading minus the wind's drift), aiming a
    // little towards the centreline; never let the nose stray far past the touchdown limit.
    // The track over the last few metres flown (one frame apart is too noisy).
    const hist = memory.hist ?? [];
    let prev = null;
    for (let i = hist.length - 1; i >= 0; i--) {
      if (Math.hypot(pos[0] - hist[i][0], pos[2] - hist[i][2]) >= 5) {
        prev = hist[i];
        break;
      }
    }
    const moved = prev ? 5 : 0;
    if (along > -160 && moved > 0.4) {
      const track = Math.atan2(pos[0] - prev[0], -(pos[2] - prev[2])) / DEG;
      const wantTrack = p.yaw / DEG + Math.max(-12, Math.min(12, -across * 1.2));
      const trackErr = wrap(wantTrack - track);
      keys.delete('KeyA');
      keys.delete('KeyD');
      if (trackErr > 2) keys.add('KeyD');
      else if (trackErr < -2) keys.add('KeyA');
      const lineErr = wrap(snap.heading - p.yaw / DEG);
      if (Math.abs(lineErr) > 26) {
        keys.delete('KeyA');
        keys.delete('KeyD');
        keys.add(lineErr > 0 ? 'KeyA' : 'KeyD');
      }
    }
  }
  memory.hist = [...(memory.hist ?? []).slice(-60), [...pos]];
  return keys;
}

