// Seagull flocks that wheel over the water. A gull strike crumples the paper; the bird
// scatters upwards and comes back to its circle a little later.

import { createMeshBuilder } from './meshBuilder.js';
import { m4, v3 } from './math3d.js';
import { createRng } from './random.js';

function buildGullPose(renderer, wingLift) {
  const b = createMeshBuilder();
  const white = [0.97, 0.97, 0.95];
  const grey = [0.62, 0.66, 0.72];
  const tip = [0.18, 0.18, 0.2];
  b.blob([0, 0, 0], [0.32, 0.3, 1.0], white);
  b.cone([0, 0, -1.0], 0.12, 0.4, 4, [1.0, 0.72, 0.2]);
  for (const side of [-1, 1]) {
    const shoulder = [side * 0.25, 0.05, -0.15];
    const elbow = [side * 1.3, 0.05 + wingLift * 0.6, 0.0];
    const wingTip = [side * 2.4, 0.05 + wingLift * 1.3, 0.35];
    const back = [side * 0.25, 0.05, 0.45];
    b.triangle(shoulder, elbow, back, grey);
    b.triangle(elbow, wingTip, back, side < 0 ? tip : tip);
  }
  return b.build(renderer);
}

export function createGullFlocks(renderer, mission) {
  const poses = [buildGullPose(renderer, 0.9), buildGullPose(renderer, 0.1), buildGullPose(renderer, -0.7)];
  const rng = createRng(mission.seed * 31 + 7);
  const gulls = [];
  for (const flock of mission.flocks) {
    for (let i = 0; i < flock.count; i++) {
      gulls.push({
        flock,
        angle: rng.range(0, Math.PI * 2),
        radius: flock.r * rng.range(0.6, 1.1),
        height: flock.y + rng.range(-6, 6),
        speed: rng.range(9, 12) * (rng.next() < 0.5 ? 1 : -1),
        flap: rng.range(0, 6),
        scatter: 0,
        pos: [flock.x, flock.y, flock.z],
        yaw: 0,
      });
    }
  }

  return {
    gulls,

    /** Moves every gull; returns the gull the plane hit this step, if any. */
    update(dt, planePos) {
      let hit = null;
      for (const g of gulls) {
        g.angle += (g.speed / g.radius) * dt;
        g.flap += dt * (g.scatter > 0 ? 14 : 7);
        const x = g.flock.x + Math.cos(g.angle) * g.radius;
        const z = g.flock.z + Math.sin(g.angle) * g.radius;
        const lift = g.scatter > 0 ? (1 - g.scatter / 8) * 60 : 0;
        const next = [x, g.height + Math.sin(g.angle * 2) * 3 + lift, z];
        const d = v3.sub(next, g.pos);
        if (Math.hypot(d[0], d[2]) > 0.01) g.yaw = Math.atan2(d[0], -d[2]);
        g.pos = next;
        if (g.scatter > 0) g.scatter = Math.max(0, g.scatter - dt);
        else if (!hit && v3.dist(g.pos, planePos) < 3.4) {
          hit = g;
          g.scatter = 8;
        }
      }
      return hit;
    },

    draw(r, scene) {
      for (const g of gulls) {
        const phase = Math.sin(g.flap);
        const pose = phase > 0.4 ? poses[0] : phase < -0.4 ? poses[2] : poses[1];
        r.drawMesh(pose, m4.fromYawPitchRoll(g.pos, g.yaw, 0, g.speed > 0 ? 0.35 : -0.35, 1.3), scene);
      }
    },
  };
}
