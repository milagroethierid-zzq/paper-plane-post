// Something else up there: a giant folded paper crane that circles high above the islands,
// slowly, in every mission. Nothing in the game mentions it.

import { createMeshBuilder } from './meshBuilder.js';
import { m4 } from './math3d.js';

const PAPER = [0.96, 0.9, 0.86];
const FOLD = [0.84, 0.72, 0.7];
const CREASE = [0.72, 0.56, 0.58];

function buildCraneMesh(renderer) {
  const b = createMeshBuilder();
  // Body: a folded diamond, nose at -z.
  const front = [0, 0.1, -0.9];
  const back = [0, 0.1, 0.9];
  const top = [0, 0.55, 0];
  const keel = [0, -0.45, 0];
  const left = [-0.22, 0.05, 0];
  const right = [0.22, 0.05, 0];
  b.triangle(front, top, left, PAPER);
  b.triangle(front, right, top, FOLD);
  b.triangle(back, left, top, FOLD);
  b.triangle(back, top, right, PAPER);
  b.triangle(front, left, keel, CREASE);
  b.triangle(front, keel, right, CREASE);
  b.triangle(back, keel, left, CREASE);
  b.triangle(back, right, keel, CREASE);
  // Wings: long, raised, each folded once along its length.
  b.triangle([-0.2, 0.3, -0.35], [-2.9, 1.25, 0.15], [-0.2, 0.3, 0.45], PAPER);
  b.triangle([-0.2, 0.3, 0.45], [-2.9, 1.25, 0.15], [-1.4, 0.75, 0.75], FOLD);
  b.triangle([0.2, 0.3, -0.35], [0.2, 0.3, 0.45], [2.9, 1.25, 0.15], FOLD);
  b.triangle([0.2, 0.3, 0.45], [1.4, 0.75, 0.75], [2.9, 1.25, 0.15], PAPER);
  // Neck rising forward to a folded-down head, and a tail rising behind.
  b.triangle(front, [0, 1.6, -1.9], [0.07, 0.25, -0.55], PAPER);
  b.triangle(front, [-0.07, 0.25, -0.55], [0, 1.6, -1.9], FOLD);
  b.triangle([0, 1.6, -1.9], [0.05, 1.35, -2.4], [0, 1.45, -1.85], CREASE);
  b.triangle(back, [0.07, 0.25, 0.55], [0, 1.5, 2.0], FOLD);
  b.triangle(back, [0, 1.5, 2.0], [-0.07, 0.25, 0.55], PAPER);
  return b.build(renderer);
}

export function createPaperCrane(renderer) {
  const mesh = buildCraneMesh(renderer);
  return {
    /** Circles wide and high over the middle of the mission's map. */
    draw(scene, mission, clock) {
      const [x0, z0, x1, z1] = mission.bounds;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const a = clock * 0.035 + mission.number;
      const r = 420;
      const pos = [cx + Math.sin(a) * r, 235 + Math.sin(clock * 0.4) * 6, cz - Math.cos(a) * r];
      // Flying tangent to the circle, banked a little into it.
      const yaw = a + Math.PI / 2;
      const model = m4.fromYawPitchRoll(pos, yaw, Math.sin(clock * 0.4) * 0.05, 0.18, 14);
      renderer.drawMesh(mesh, model, scene, { emissive: 0.25 });
    },
  };
}
