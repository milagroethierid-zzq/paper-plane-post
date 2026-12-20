// A simple pilot that flies a mission on its own: rings in order, circling thermals when
// it needs height, then down the glide path with a flare. It flies the title-screen demo
// and the screenshot scenes, using exactly the same controls a player has.

import { DEG, clamp, wrapAngle, yawTowards } from './math3d.js';

export function createAutopilot() {
  let circling = null;

  return {
    reset() {
      circling = null;
    },

    /** Returns { pitch, turn, boost, brake } for the session's current situation. */
    decide(session, heightAt) {
      const { plane, rings, pier, mission } = session;
      const pos = plane.pos;
      const next = rings.next;
      let target;
      let landing = false;
      if (next) {
        target = next.center;
      } else {
        landing = true;
        const l = pier.local(pos);
        const before = 16 - l.along;
        // Chase a point 45 m further down the glide path; over the deck, aim just below it.
        if (before > 45) target = pier.glidePoint(before - 45);
        else {
          const along = Math.min(l.along + 40, pier.length);
          target = [pier.start[0] + pier.fwd[0] * along, pier.deck - 2, pier.start[2] + pier.fwd[2] * along];
        }
      }

      // Need height? Circle the nearest useful thermal until there is enough.
      const horiz = Math.hypot(target[0] - pos[0], target[2] - pos[2]);
      const needed = target[1] - pos[1] - horiz * 0.06;
      if (!landing && !circling && needed > 18) {
        let best = null;
        for (const t of mission.thermals) {
          const d = Math.hypot(t.x - pos[0], t.z - pos[2]);
          if (t.top > target[1] && d < 420 && (!best || d < best.d)) best = { t, d };
        }
        if (best) circling = best.t;
      }
      if (circling && (pos[1] > Math.min(target[1] + 14, circling.top - 30) || landing)) circling = null;

      let aim = target;
      if (circling) {
        const t = circling;
        const a = Math.atan2(pos[2] - t.z, pos[0] - t.x) + 0.55;
        aim = [t.x + Math.cos(a) * t.r * 0.45, pos[1] + 10, t.z + Math.sin(a) * t.r * 0.45];
      }

      const yawErr = wrapAngle(yawTowards(pos, aim) - plane.yaw);
      let turn = clamp(yawErr * 2.4, -1, 1);

      const dist = Math.max(Math.hypot(aim[0] - pos[0], aim[2] - pos[2]), 1);
      let gammaWant = Math.atan2(aim[1] - pos[1], dist);
      gammaWant = clamp(gammaWant, -24 * DEG, 14 * DEG);
      const groundSpeed = Math.max(Math.hypot(plane.velocity[0], plane.velocity[2]), 1);
      const gamma = Math.atan2(plane.vy, groundSpeed);
      let pitch = clamp((gammaWant - gamma) * 5, -1, 1);
      let boost = !landing && (aim[1] - pos[1] > 4 || plane.speed < 9) && plane.boost > 0.05 && !circling;
      let brake = false;

      // Look ahead for hills.
      const ahead = [pos[0] + Math.sin(plane.yaw) * 70, pos[2] - Math.cos(plane.yaw) * 70];
      const terrainAhead = Math.max(heightAt(ahead[0], ahead[1]), heightAt(pos[0], pos[2]));
      const onFinal = landing && (() => {
        const l = pier.local(pos);
        return Math.abs(l.across) < 25 && l.along > -260 && l.along < pier.length;
      })();
      if (terrainAhead + 14 > pos[1] && !onFinal) {
        pitch = 1;
        boost = plane.boost > 0;
      }

      if (landing) {
        if (plane.speed > 15) brake = true;
        const l = pier.local(pos);
        // Flare: in the last few metres, hold the sink rate down.
        if (l.height < 6 && plane.vy < -2.2) pitch = 1;
        if (Math.abs(l.across) > 2) turn = clamp(turn + clamp(-l.across * 0.02, -0.3, 0.3), -1, 1);
      }
      if (plane.stalled) pitch = Math.min(pitch, -0.3);
      return { pitch, turn, boost, brake };
    },
  };
}
