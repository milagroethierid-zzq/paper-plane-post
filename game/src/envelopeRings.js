// The envelope rings: glowing hoops with a spinning envelope at their heart. Fly through
// them in order; each one scores, puffs you upwards and tops up your breeze.

import { createMeshBuilder } from './meshBuilder.js';
import { m4, v3, yawTowards } from './math3d.js';

function buildRingMesh(renderer) {
  const b = createMeshBuilder();
  b.torus(1, 0.085, 28, 6, [1.0, 0.78, 0.3], [1.0, 0.9, 0.55]);
  return b.build(renderer);
}

function buildEnvelopeMesh(renderer) {
  const b = createMeshBuilder();
  const w = 0.32;
  const h = 0.21;
  const paper = [0.99, 0.96, 0.9];
  const flap = [0.92, 0.86, 0.76];
  // Front and back faces of the envelope.
  b.quad([-w, -h, 0.01], [w, -h, 0.01], [w, h, 0.01], [-w, h, 0.01], paper);
  b.quad([w, -h, -0.01], [-w, -h, -0.01], [-w, h, -0.01], [w, h, -0.01], paper);
  // The flap's V on both sides and a red wax seal.
  b.triangle([-w, h, 0.02], [0, -0.02, 0.02], [w, h, 0.02], flap);
  b.triangle([w, h, -0.02], [0, -0.02, -0.02], [-w, h, -0.02], flap);
  b.blob([0, 0.0, 0.03], [0.06, 0.06, 0.02], [0.82, 0.16, 0.14]);
  b.blob([0, 0.0, -0.03], [0.06, 0.06, 0.02], [0.82, 0.16, 0.14]);
  return b.build(renderer);
}

export function createRingCourse(renderer, mission, launchPos) {
  const ringMesh = buildRingMesh(renderer);
  const envelopeMesh = buildEnvelopeMesh(renderer);
  const rings = mission.rings.map((r, i) => {
    const prev = i === 0 ? launchPos : [mission.rings[i - 1].x, mission.rings[i - 1].y, mission.rings[i - 1].z];
    const center = [r.x, r.y, r.z];
    const yaw = yawTowards(prev, center);
    return {
      index: i,
      center,
      radius: r.r,
      yaw,
      normal: [Math.sin(yaw), 0, -Math.cos(yaw)],
      passed: false,
      missed: false,
      fade: 0,
    };
  });

  return {
    rings,
    nextIndex: 0,

    get next() {
      return this.nextIndex < rings.length ? rings[this.nextIndex] : null;
    },

    get passedCount() {
      return rings.filter((r) => r.passed).length;
    },

    /**
     * Checks the step from prev to pos against every ring still open. Returns events:
     * { type: 'ring', ring, accuracy } or { type: 'miss', ring }.
     */
    update(prev, pos, dt) {
      const events = [];
      for (const ring of rings) {
        if (ring.passed || ring.missed) {
          ring.fade = Math.min(1, ring.fade + dt * 1.5);
          continue;
        }
        const a = v3.dot(v3.sub(prev, ring.center), ring.normal);
        const b = v3.dot(v3.sub(pos, ring.center), ring.normal);
        if (a < 0 && b >= 0) {
          const t = a / (a - b);
          const hit = v3.lerp(prev, pos, t);
          const off = v3.dist(hit, ring.center);
          if (off <= ring.radius) {
            ring.passed = true;
            events.push({ type: 'ring', ring, accuracy: 1 - off / ring.radius });
          } else if (ring.index === this.nextIndex && off < ring.radius * 4) {
            ring.missed = true;
            events.push({ type: 'miss', ring });
          }
        }
      }
      while (this.nextIndex < rings.length && (rings[this.nextIndex].passed || rings[this.nextIndex].missed)) this.nextIndex++;
      return events;
    },

    draw(r, scene, time) {
      rings.forEach((ring, i) => {
        if (ring.fade >= 1) return;
        const isNext = i === this.nextIndex;
        const pulse = isNext ? 1 + Math.sin(time * 5) * 0.04 : 1;
        const grow = ring.passed ? 1 + ring.fade * 0.8 : 1;
        const alpha = ring.passed || ring.missed ? 1 - ring.fade : 1;
        const model = m4.fromYaw(ring.center, ring.yaw, ring.radius * pulse * grow);
        const tint = ring.missed ? [0.6, 0.6, 0.65] : isNext ? [1.15, 1.05, 0.95] : [0.85, 0.8, 0.75];
        r.drawMesh(ringMesh, model, scene, { emissive: isNext ? 0.85 : 0.45, alpha, tint });
        if (!ring.passed && !ring.missed) {
          const spin = m4.fromYawPitchRoll(ring.center, ring.yaw + time * 1.4, 0, 0, ring.radius * 0.9);
          r.drawMesh(envelopeMesh, spin, scene, { emissive: 0.4 });
        }
      });
    },
  };
}
