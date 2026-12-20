// Builds everything that stands still in a mission: the post office and its launch tower,
// the village, trees, lighthouses, the pier with its mailbox and lanterns, the glide-path
// lanterns and the paper clouds. Lanterns go in a separate glowing mesh.

import { createMeshBuilder } from './meshBuilder.js';
import { createRng, fbm } from './random.js';
import { createPier } from './landing.js';

const PAPER = [0.97, 0.94, 0.88];
const ROOF_RED = [0.78, 0.25, 0.2];
const POST_RED = [0.86, 0.2, 0.16];
const WOOD = [0.58, 0.42, 0.28];
const WOOD_DARK = [0.42, 0.3, 0.2];
const LANTERN = [1.0, 0.78, 0.36];

function slopeAt(heightAt, x, z) {
  const h = heightAt(x, z);
  return Math.hypot(heightAt(x + 4, z) - h, heightAt(x, z + 4) - h) / 4;
}

function buildPostOffice(b, glow, heightAt, po, launchHeight) {
  const ground = heightAt(po.x, po.z);
  const back = [Math.sin(po.yaw + Math.PI), 0, -Math.cos(po.yaw + Math.PI)];
  // Main hall behind the tower.
  const hall = [po.x + back[0] * 14, ground - 1, po.z + back[2] * 14];
  b.box(hall, [18, 10, 13], po.yaw, PAPER);
  b.gableRoof([hall[0], hall[1] + 10, hall[2]], [18, 6, 13], po.yaw + Math.PI / 2, ROOF_RED);
  // A big red stamp-shaped sign above the door.
  b.box([hall[0] - back[0] * 6.7, hall[1] + 6, hall[2] - back[2] * 6.7], [6, 3, 0.6], po.yaw, POST_RED);
  // Launch tower: stacked wooden frame with a platform.
  const towerBase = [po.x, ground - 1, po.z];
  b.box(towerBase, [5, launchHeight - 1, 5], po.yaw, WOOD, WOOD_DARK);
  b.box([po.x, ground + launchHeight - 2, po.z], [8, 1, 8], po.yaw, WOOD_DARK, [0.72, 0.55, 0.36]);
  // Flag pole with a paper pennant, on the hall's roof ridge (clear of the chase camera at launch).
  const pole = [hall[0] + back[0] * 4, hall[1] + 16, hall[2] + back[2] * 4];
  b.cylinder(pole, 0.2, 9, 4, [0.85, 0.85, 0.85]);
  b.triangle([pole[0], pole[1] + 9, pole[2]], [pole[0], pole[1] + 6.5, pole[2]], [pole[0] + 4, pole[1] + 7.8, pole[2] + 1], POST_RED);
  // Warm windows.
  for (let i = -1; i <= 1; i++) {
    const side = [Math.cos(po.yaw), 0, Math.sin(po.yaw)];
    const w = [hall[0] + side[0] * i * 5 - back[0] * 6.6, hall[1] + 3, hall[2] + side[2] * i * 5 - back[2] * 6.6];
    glow.box(w, [2, 2.4, 0.4], po.yaw, LANTERN);
  }
  return [po.x, ground + launchHeight + 1.2, po.z];
}

function buildVillage(b, glow, heightAt, rng, po) {
  const colours = [[0.93, 0.86, 0.74], [0.82, 0.88, 0.92], [0.95, 0.8, 0.7], [0.86, 0.9, 0.78]];
  const roofs = [ROOF_RED, [0.3, 0.42, 0.6], [0.45, 0.32, 0.28], [0.85, 0.55, 0.25]];
  let placed = 0;
  for (let tries = 0; tries < 80 && placed < 9; tries++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(32, 95);
    const x = po.x + Math.cos(a) * d;
    const z = po.z + Math.sin(a) * d;
    const h = heightAt(x, z);
    if (h < 3 || slopeAt(heightAt, x, z) > 0.45) continue;
    const yaw = rng.range(0, Math.PI);
    const size = [rng.range(6, 9), rng.range(4.5, 6.5), rng.range(6, 9)];
    b.box([x, h - 1, z], size, yaw, rng.pick(colours));
    b.gableRoof([x, h - 1 + size[1], z], [size[0], 3.2, size[2]], yaw, rng.pick(roofs));
    glow.box([x + Math.cos(yaw) * (size[0] / 2 + 0.05), h + 1.6, z + Math.sin(yaw) * (size[0] / 2 + 0.05)], [0.3, 1.6, 1.4], yaw, LANTERN);
    placed++;
  }
}

function buildTrees(b, heightAt, rng, mission) {
  const [minX, minZ, maxX, maxZ] = mission.bounds;
  let count = 0;
  for (let tries = 0; tries < 5000 && count < 400; tries++) {
    const x = rng.range(minX, maxX);
    const z = rng.range(minZ, maxZ);
    const h = heightAt(x, z);
    if (h < 4.5 || h > 115) continue;
    if (fbm(x * 0.01, z * 0.01, mission.seed + 5, 2) < 0.47) continue;
    if (slopeAt(heightAt, x, z) > 0.8) continue;
    const s = rng.range(0.8, 1.5);
    const green = rng.pick([[0.24, 0.47, 0.3], [0.3, 0.55, 0.3], [0.2, 0.4, 0.28], [0.42, 0.58, 0.3]]);
    b.cylinder([x, h - 0.5, z], 0.5 * s, 2.5 * s, 4, WOOD);
    if (rng.next() < 0.7) {
      b.cone([x, h + 1.6 * s, z], 3.2 * s, 6 * s, 5, green, rng.range(0, 6));
      b.cone([x, h + 4.6 * s, z], 2.3 * s, 4.6 * s, 5, green.map((c) => c * 1.12), rng.range(0, 6));
    } else {
      b.blob([x, h + 4 * s, z], [3 * s, 2.6 * s, 3 * s], green);
    }
    count++;
  }
}

function buildLighthouse(b, glow, heightAt, spot) {
  const g = heightAt(spot.x, spot.z);
  for (let i = 0; i < 5; i++) {
    const r0 = 3.2 - i * 0.35;
    b.cylinder([spot.x, g - 1 + i * 4.4, spot.z], r0, 4.4, 8, i % 2 === 0 ? PAPER : POST_RED, r0 - 0.35);
  }
  glow.cylinder([spot.x, g + 21, spot.z], 1.6, 2.6, 8, LANTERN);
  b.cone([spot.x, g + 23.6, spot.z], 2.4, 2.8, 8, POST_RED);
}

function buildPier(b, glow, pier) {
  const plankA = [0.74, 0.58, 0.4];
  const plankB = [0.66, 0.5, 0.34];
  for (let s = 0; s < pier.length; s += 6) {
    const c = [pier.start[0] + pier.fwd[0] * (s + 3), pier.deck - 0.8, pier.start[2] + pier.fwd[2] * (s + 3)];
    b.box(c, [pier.width, 0.8, 6.05], pier.yaw, (s / 6) % 2 === 0 ? plankA : plankB);
  }
  for (let s = 0; s <= pier.length; s += 12) {
    for (const side of [-1, 1]) {
      const p = [
        pier.start[0] + pier.fwd[0] * s + pier.right[0] * side * (pier.width / 2 - 0.6),
        -6,
        pier.start[2] + pier.fwd[2] * s + pier.right[2] * side * (pier.width / 2 - 0.6),
      ];
      b.cylinder(p, 0.6, 6 + pier.deck - 0.8, 5, WOOD_DARK);
      // Lanterns on short posts along both edges light the way in.
      b.cylinder([p[0], pier.deck, p[2]], 0.15, 1.6, 4, WOOD_DARK);
      glow.box([p[0], pier.deck + 1.6, p[2]], [0.9, 0.9, 0.9], pier.yaw, LANTERN);
    }
  }
  // Touchdown stripes painted across the deck.
  for (let i = 0; i < 3; i++) {
    const s = 14 + i * 3;
    const c = [pier.start[0] + pier.fwd[0] * s, pier.deck + 0.02, pier.start[2] + pier.fwd[2] * s];
    b.box(c, [pier.width * 0.8, 0.05, 1], pier.yaw, PAPER);
  }
  // The mailbox at the shore end: the delivery target.
  const m = [pier.end[0] - pier.fwd[0] * 4, pier.deck, pier.end[2] - pier.fwd[2] * 4];
  b.cylinder(m, 0.35, 3.2, 5, WOOD_DARK);
  b.box([m[0], pier.deck + 3.2, m[2]], [2.6, 2.2, 3.6], pier.yaw, POST_RED, [0.7, 0.16, 0.14]);
  b.box([m[0] + pier.right[0] * 1.4, pier.deck + 4.4, m[2] + pier.right[2] * 1.4], [0.2, 1.6, 0.8], pier.yaw, [1, 0.85, 0.2]);
}

/** Two rows of floating lanterns either side of the glide path, like approach lights. */
function buildGlidePath(glow, pier) {
  for (let d = 40; d <= 360; d += 40) {
    const p = pier.glidePoint(d);
    for (const side of [-1, 1]) {
      const q = [p[0] + pier.right[0] * side * 11, p[1] - 1.5, p[2] + pier.right[2] * side * 11];
      glow.blob(q, [0.8, 1.2, 0.8], [1.0, 0.86, 0.5]);
    }
  }
}

function buildClouds(rng, mission) {
  const b = createMeshBuilder();
  const [minX, minZ, maxX, maxZ] = mission.bounds;
  for (let i = 0; i < 46; i++) {
    const cx = rng.range(minX - 600, maxX + 600);
    const cz = rng.range(minZ - 600, maxZ + 600);
    const cy = rng.range(150, 330);
    const puffs = rng.int(3, 6);
    const tone = rng.range(0.92, 1.0);
    for (let p = 0; p < puffs; p++) {
      const s = rng.range(16, 34);
      const seed = rng.next();
      b.blob(
        [cx + rng.range(-40, 40), cy + rng.range(-6, 8), cz + rng.range(-25, 25)],
        [s * 1.6, s * 0.7, s],
        [tone, tone * 0.97, tone * 0.95],
        (v) => 0.82 + 0.36 * Math.abs(Math.sin(v[0] * 7.1 + v[1] * 3.3 + v[2] * 5.7 + seed * 40)),
      );
    }
  }
  return b;
}

export function buildWorld(renderer, mission, heightAt) {
  const rng = createRng(mission.seed * 977);
  const props = createMeshBuilder();
  const glow = createMeshBuilder();
  const pier = createPier(mission.pier);
  const launchPos = buildPostOffice(props, glow, heightAt, mission.postOffice, mission.launch.height);
  buildVillage(props, glow, heightAt, rng, mission.postOffice);
  buildTrees(props, heightAt, rng, mission);
  for (const spot of mission.lighthouses) buildLighthouse(props, glow, heightAt, spot);
  buildPier(props, glow, pier);
  buildGlidePath(glow, pier);
  const clouds = buildClouds(rng, mission);
  return {
    pier,
    launchPos,
    propsMesh: props.build(renderer),
    glowMesh: glow.build(renderer),
    cloudMesh: clouds.build(renderer),
  };
}
