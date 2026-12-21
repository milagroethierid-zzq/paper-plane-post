// The postal route drawn into the world: a line of small glowing dots from the next envelope
// ring through every ring still to fly and down the pier's glide path, with a pulse that runs
// along it towards the mailbox, so the way ahead reads at a glance.

const SPACING = 9;
const MAX_DOTS = 900;

export function createRouteBeacons() {
  const data = new Float32Array(MAX_DOTS * 8);

  function routeOf(session) {
    const pts = [];
    const rings = session.rings.rings;
    for (let i = session.rings.nextIndex; i < rings.length; i++) pts.push(rings[i].center);
    const pier = session.pier;
    for (const d of [220, 140, 70, 0]) pts.push(pier.glidePoint(d));
    return pts;
  }

  return {
    draw(renderer, scene, session, clock) {
      if (session.state !== 'flying' && session.state !== 'ready') return;
      const pts = routeOf(session);
      let count = 0;
      let along = 0;
      for (let i = 0; i + 1 < pts.length && count < MAX_DOTS; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const n = Math.max(1, Math.floor(len / SPACING));
        // The ends are left out: the rings and the pier's lanterns mark them.
        for (let k = 1; k < n && count < MAX_DOTS; k++) {
          const f = k / n;
          along += len / n;
          const pulse = 0.5 + 0.5 * Math.cos((along * 0.05) - clock * 3.2);
          const o = count * 8;
          data[o] = a[0] + (b[0] - a[0]) * f;
          data[o + 1] = a[1] + (b[1] - a[1]) * f;
          data[o + 2] = a[2] + (b[2] - a[2]) * f;
          data[o + 3] = 1;
          data[o + 4] = 0.72 + pulse * 0.16;
          data[o + 5] = 0.3 + pulse * 0.25;
          data[o + 6] = 0.55 + pulse * 0.4;
          data[o + 7] = 1.3 + pulse * 0.9;
          count++;
        }
      }
      renderer.drawEffects(data, count, 'points', scene, false);
    },
  };
}
