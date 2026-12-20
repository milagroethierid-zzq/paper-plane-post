// Island terrain: a height field made of soft island bumps with fractal detail, its
// faceted mesh coloured by height and slope, and the sea-floor map the water reads.

import { fbm } from './random.js';
import { clamp, smoothstep } from './math3d.js';

const SEA_FLOOR = -40;

/** Height of the ground (or sea floor, below 0) at x, z for a mission's islands. */
export function createHeightField(mission) {
  const islands = mission.islands.map((isl) => ({
    ...isl,
    cos: Math.cos(isl.rot),
    sin: Math.sin(isl.rot),
  }));
  const seed = mission.seed;

  function islandShape(isl, x, z) {
    const dx = x - isl.x;
    const dz = z - isl.z;
    const lx = (dx * isl.cos + dz * isl.sin) / isl.stretch;
    const lz = -dx * isl.sin + dz * isl.cos;
    const t = Math.hypot(lx, lz) / isl.r;
    if (t >= 1.25) return 0;
    const s = Math.max(0, 1 - (t / 1.25) * (t / 1.25));
    return s * s;
  }

  return function heightAt(x, z) {
    let mass = 0;
    let top = 0;
    for (const isl of islands) {
      const s = islandShape(isl, x, z);
      if (s > mass) {
        mass = s;
        top = isl.h;
      }
    }
    const detail = fbm(x * 0.012, z * 0.012, seed, 4) - 0.5;
    const ridges = Math.abs(fbm(x * 0.006 + 40, z * 0.006, seed + 7, 3) - 0.5) * 2;
    let h = SEA_FLOOR + (top - SEA_FLOOR + 14) * mass + detail * 34 * smoothstep(0.05, 0.5, mass) - ridges * 10 * mass;
    // Flatten a band around sea level into beaches.
    if (h > -3 && h < 5) h = -3 + (h + 3) * 0.45;
    return h;
  };
}

function groundColor(h, slope, n) {
  if (h < -1.2) return [0.86 - n * 0.05, 0.78, 0.6];
  if (h < 2.2) return [0.97, 0.88, 0.68 + n * 0.04];
  if (slope > 0.9 || h > 120) {
    const rock = [0.66 + n * 0.08, 0.58 + n * 0.06, 0.55 + n * 0.05];
    return h > 140 ? [0.95, 0.93, 0.9] : rock;
  }
  if (n > 0.62) return [0.36, 0.55, 0.32];
  if (h > 70) return [0.6, 0.64, 0.42];
  return [0.52 + n * 0.12, 0.7 - n * 0.05, 0.38 + n * 0.05];
}

/**
 * Builds the terrain mesh over the mission bounds and the sea-floor texture.
 * Returns { mesh, depth: { texture, bounds } }.
 */
export function buildTerrain(renderer, mission, heightAt) {
  const [minX, minZ, maxX, maxZ] = mission.bounds;
  const cell = 13;
  const nx = Math.ceil((maxX - minX) / cell);
  const nz = Math.ceil((maxZ - minZ) / cell);
  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) heights[iz * (nx + 1) + ix] = heightAt(minX + ix * cell, minZ + iz * cell);
  }
  const positions = [];
  const colors = [];
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const h = heights[iz * (nx + 1) + ix];
      const hx = heights[iz * (nx + 1) + Math.min(nx, ix + 1)] - h;
      const hz = heights[Math.min(nz, iz + 1) * (nx + 1) + ix] - h;
      const slope = Math.hypot(hx, hz) / cell;
      const x = minX + ix * cell;
      const z = minZ + iz * cell;
      const n = fbm(x * 0.03, z * 0.03, mission.seed + 99, 2);
      positions.push(x, h, z);
      colors.push(...groundColor(h, slope, n));
    }
  }
  const indices = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (Math.max(heights[a], heights[b], heights[c], heights[d]) < -14) continue;
      // Alternate the diagonal so the folds do not all run the same way.
      if ((ix + iz) % 2 === 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, c, d, a, d, b);
    }
  }
  const mesh = renderer.createMesh(positions, colors, indices);

  // Sea-floor map for the water: 256 x 256 over the bounds, 0..255 for -40..+20.
  const size = 256;
  const bytes = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = minX + ((i + 0.5) / size) * (maxX - minX);
      const z = minZ + ((j + 0.5) / size) * (maxZ - minZ);
      bytes[j * size + i] = clamp(Math.round(((heightAt(x, z) + 40) / 60) * 255), 0, 255);
    }
  }
  const texture = renderer.createDepthTexture(bytes, size);
  return { mesh, depth: { texture, bounds: [minX, minZ, maxX, maxZ] } };
}
