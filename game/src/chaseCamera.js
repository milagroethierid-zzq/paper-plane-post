// The chase camera: hangs behind and a little above the plane, leans gently into turns,
// never dips under the waves or the hills, and frames the plane large in the lower third.

import { DEG, damp, forwardFromAngles, lerp, m4, v3 } from './math3d.js';

export function createChaseCamera() {
  const cam = {
    position: [0, 50, 20],
    target: [0, 50, 0],
    up: [0, 1, 0],
    fov: 62 * DEG,
    distance: 8.5,
    height: 2.6,
    invViewProj: m4.identity(),
    lean: 0,

    /** Jumps straight to the chase spot, used on restarts and screenshots. */
    snap(plane, groundAt) {
      this.update(plane, 1, groundAt, true);
    },

    update(plane, dt, groundAt, instant = false) {
      // Follow the flight path's heading, but only part of its pitch, so climbs and dives read clearly.
      const dir = forwardFromAngles(plane.yaw, plane.pitch * 0.45);
      const speedPull = Math.max(0, plane.speed - 13) * 0.12;
      const want = [
        plane.pos[0] - dir[0] * (this.distance + speedPull),
        plane.pos[1] - dir[1] * (this.distance + speedPull) + this.height,
        plane.pos[2] - dir[2] * (this.distance + speedPull),
      ];
      const floor = Math.max(groundAt(want[0], want[2]), 0) + 1.6;
      if (want[1] < floor) want[1] = floor;
      const k = instant ? 1 : damp(6, dt);
      this.position = v3.lerp(this.position, want, k);
      const look = v3.addScaled(plane.pos, forwardFromAngles(plane.yaw, plane.pitch), 7);
      look[1] += 0.8;
      this.target = v3.lerp(this.target, look, instant ? 1 : damp(10, dt));
      this.lean = lerp(this.lean, plane.roll * 0.28, instant ? 1 : damp(4, dt));
      const fwd = v3.norm(v3.sub(this.target, this.position));
      const right = v3.norm(v3.cross(fwd, [0, 1, 0]));
      this.up = v3.norm(v3.add([0, Math.cos(this.lean), 0], v3.scale(right, Math.sin(this.lean))));
      this.fov = lerp(this.fov, (60 + Math.max(0, plane.speed - 13) * 0.45) * DEG, instant ? 1 : damp(2, dt));
    },

    viewProj(aspect) {
      const proj = m4.perspective(this.fov, aspect, 0.3, 4200);
      const view = m4.lookAt(this.position, this.target, this.up);
      const vp = m4.multiply(proj, view);
      this.invViewProj = m4.invert(vp);
      this.lastViewProj = vp;
      return vp;
    },

    /** Projects a world point to CSS pixels; returns null when it is behind the camera. */
    project(p, width, height) {
      if (!this.lastViewProj) return null;
      const c = m4.transformPoint(this.lastViewProj, p);
      if (c[3] <= 0.01) return { x: 0, y: 0, behind: true, ndc: [c[0], c[1]] };
      return { x: (c[0] * 0.5 + 0.5) * width, y: (1 - (c[1] * 0.5 + 0.5)) * height, behind: false, ndc: [c[0], c[1]] };
    },
  };
  return cam;
}
