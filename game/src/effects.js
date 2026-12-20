// Moving decoration: wingtip wind trails, speed streaks, confetti bursts when a ring is
// threaded, rising motes inside thermals and sea spray. All drawn as glowing lines and points.

import { createRng } from './random.js';
import { forwardFromAngles, m4 } from './math3d.js';

const MAX_VERTS = 6000;
const TRAIL_LEN = 26;

export function createEffects(mission) {
  const data = new Float32Array(MAX_VERTS * 8);
  const rng = createRng(mission.seed + 501);
  const trails = [[], []];
  const particles = [];
  const motes = [];
  for (const t of mission.thermals) {
    for (let i = 0; i < 70; i++) {
      motes.push({ thermal: t, angle: rng.range(0, 6.28), r: rng.range(0.1, 1) * t.r, y: rng.range(0, t.top), speed: rng.range(0.6, 1.4) });
    }
  }
  let count = 0;

  function put(p, c, a, size) {
    if (count >= MAX_VERTS) return;
    const o = count * 8;
    data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2];
    data[o + 3] = c[0]; data[o + 4] = c[1]; data[o + 5] = c[2]; data[o + 6] = a;
    data[o + 7] = size;
    count++;
  }

  return {
    /** Remembers where the wingtips are, for the two trails. */
    recordWingtips(plane) {
      const m = m4.fromYawPitchRoll(plane.pos, plane.yaw, plane.pitch, plane.roll, 1.5);
      const l = m4.transformPoint(m, [-1.45, 0.16, 1.3]);
      const r = m4.transformPoint(m, [1.45, 0.16, 1.3]);
      trails[0].push([l[0], l[1], l[2]]);
      trails[1].push([r[0], r[1], r[2]]);
      if (trails[0].length > TRAIL_LEN) {
        trails[0].shift();
        trails[1].shift();
      }
    },

    clearTrails() {
      trails[0].length = 0;
      trails[1].length = 0;
    },

    /** Confetti in envelope colours when a ring is threaded. */
    burst(center, colors = [[1, 0.85, 0.4], [1, 1, 1], [0.9, 0.3, 0.25], [0.5, 0.75, 1]], n = 70) {
      for (let i = 0; i < n; i++) {
        const dir = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)];
        const s = rng.range(6, 18);
        particles.push({ p: [...center], v: [dir[0] * s, dir[1] * s + 4, dir[2] * s], life: rng.range(0.8, 1.6), age: 0, c: rng.pick(colors), size: rng.range(1.4, 2.6) });
      }
    },

    /** White spray flicked up when the plane skims the waves. */
    spray(pos) {
      for (let i = 0; i < 4; i++) {
        particles.push({ p: [pos[0] + rng.range(-1, 1), 0.3, pos[2] + rng.range(-1, 1)], v: [rng.range(-3, 3), rng.range(3, 7), rng.range(-3, 3)], life: 0.7, age: 0, c: [1, 1, 1], size: 1.2 });
      }
    },

    update(dt) {
      for (const p of particles) {
        p.age += dt;
        p.v[1] -= 9 * dt;
        p.v[0] *= 0.98; p.v[2] *= 0.98;
        p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
      }
      for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1);
      for (const m of motes) {
        m.y += m.thermal.lift * 2.2 * m.speed * dt;
        m.angle += dt * 0.8 * m.speed;
        if (m.y > m.thermal.top) m.y -= m.thermal.top;
      }
    },

    draw(r, scene, plane, showTrails) {
      // Wingtip trails, fading towards their tails.
      if (showTrails) {
        for (const trail of trails) {
          count = 0;
          // Bright at the wingtip, gone by the tail end (which is nearest the camera).
          trail.forEach((p, i) => put(p, [1, 1, 1], (i / trail.length) ** 2 * 0.45, 1));
          r.drawEffects(data, count, 'strip', scene, true);
        }
        // Speed streaks: short lines sliding past the plane, more of them the faster it flies.
        count = 0;
        const fwd = forwardFromAngles(plane.yaw, plane.pitch);
        const n = Math.floor(Math.max(0, plane.speed - 10) * 1.2);
        for (let i = 0; i < n; i++) {
          const seed = Math.sin(i * 91.7) * 43758.5;
          const fx = (seed - Math.floor(seed) - 0.5) * 26;
          const fy = (Math.sin(i * 12.9) * 0.5) * 14;
          const phase = (performance.now() * 0.001 * plane.speed * 0.15 + i * 0.37) % 1;
          const along = 20 - phase * 40;
          const base = [plane.pos[0] + fwd[0] * along + Math.cos(plane.yaw) * fx, plane.pos[1] + fy, plane.pos[2] + fwd[2] * along + Math.sin(plane.yaw) * fx];
          put(base, [1, 1, 1], 0.25, 1);
          put([base[0] - fwd[0] * 3, base[1] - fwd[1] * 3, base[2] - fwd[2] * 3], [1, 1, 1], 0, 1);
        }
        r.drawEffects(data, count, 'lines', scene, true);
      }
      // Thermal motes and confetti as points.
      count = 0;
      for (const m of motes) {
        const t = m.thermal;
        const fade = Math.min(1, m.y / 20) * Math.min(1, (t.top - m.y) / 30);
        put([t.x + Math.cos(m.angle) * m.r, m.y, t.z + Math.sin(m.angle) * m.r], [1, 0.95, 0.75], 0.6 * fade, 0.7);
      }
      for (const p of particles) put(p.p, p.c, 1 - p.age / p.life, p.size * 0.45);
      r.drawEffects(data, count, 'points', scene, false);
    },
  };
}
