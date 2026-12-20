// The aircraft: a folded paper dart with a postage stamp on its wing, and the arcade glide
// model that flies it (bank to turn, dive for speed, climb to trade it away, stall when slow).

import { createMeshBuilder } from './meshBuilder.js';
import { DEG, clamp, damp, forwardFromAngles, wrapAngle } from './math3d.js';

const WHITE = [0.99, 0.97, 0.93];
const SHADE = [0.9, 0.88, 0.84];
const FOLD = [0.8, 0.78, 0.74];
const STAMP = [0.85, 0.22, 0.18];
const STAMP_EDGE = [0.98, 0.92, 0.7];
const INK = [0.2, 0.32, 0.55];

/** Builds the paper dart mesh. Model space: nose to -z, up +y, right wing +x, about 3.4 units long. */
export function buildPaperPlaneMesh(renderer) {
  const b = createMeshBuilder();
  const nose = [0, 0.05, -2.1];
  const root = [0, 0.05, 1.3];
  const leftTip = [-1.45, 0.16, 1.3];
  const rightTip = [1.45, 0.16, 1.3];
  const leftMid = [-0.6, 0.08, 0.1];
  const rightMid = [0.6, 0.08, 0.1];
  const keelL = [-0.05, -0.42, 1.1];
  const keelR = [0.05, -0.42, 1.1];
  // Wings: two folds each, so the light catches the crease.
  b.triangle(nose, root, leftMid, WHITE);
  b.triangle(leftMid, root, leftTip, SHADE);
  b.triangle(nose, rightMid, root, WHITE);
  b.triangle(rightMid, rightTip, root, SHADE);
  // Keel, folded down under the spine.
  b.triangle(nose, keelL, root, FOLD);
  b.triangle(nose, root, keelR, FOLD);
  // Winglets folded up at the tips.
  b.triangle(leftTip, [-1.5, 0.62, 1.3], [-1.35, 0.15, 0.75], SHADE);
  b.triangle(rightTip, [1.35, 0.15, 0.75], [1.5, 0.62, 1.3], SHADE);
  // A postage stamp on the right wing and a blue ink stripe on the left: it is mail, after all.
  const lift = 0.03;
  b.quad([0.55, 0.11 + lift, 0.55], [1.05, 0.14 + lift, 0.55], [1.05, 0.14 + lift, 1.1], [0.55, 0.11 + lift, 1.1], STAMP_EDGE);
  b.quad([0.62, 0.12 + lift * 1.5, 0.62], [0.98, 0.14 + lift * 1.5, 0.62], [0.98, 0.14 + lift * 1.5, 1.03], [0.62, 0.12 + lift * 1.5, 1.03], STAMP);
  b.quad([-1.05, 0.15 + lift, 0.95], [-0.45, 0.11 + lift, 0.95], [-0.45, 0.11 + lift, 1.12], [-1.05, 0.15 + lift, 1.12], INK);
  return b.build(renderer);
}

export const FLIGHT = {
  trimSpeed: 13,
  minSpeed: 4,
  maxSpeed: 42,
  stallSpeed: 7.5,
  maxBank: 58 * DEG,
  pitchRate: 52 * DEG,
  maxPitchUp: 38 * DEG,
  maxPitchDown: -62 * DEG,
  baseSink: 0.7,
  boostAccel: 7.5,
  boostClimb: 2.4,
  boostDrain: 0.13,
  brakeDecel: 5.5,
};

export function createPlaneState(pos, yaw, speed) {
  return {
    pos: [...pos],
    yaw,
    pitch: -2 * DEG,
    roll: 0,
    speed,
    vy: 0,
    velocity: [0, 0, 0],
    boost: 1,
    paper: 1,
    liftPuff: 0,
    stalled: false,
    boosting: false,
    braking: false,
  };
}

/**
 * Advances the glide model by dt. input: { pitch -1..1 (up is nose up), turn -1..1 (right),
 * boost, brake }. env: { wind [x, y, z], lift (vertical air speed at the plane) }.
 */
export function stepFlight(plane, input, env, dt) {
  // Bank towards the stick; the plane levels its wings when you let go.
  const bankTarget = clamp(input.turn, -1, 1) * FLIGHT.maxBank;
  plane.roll += (bankTarget - plane.roll) * damp(input.turn === 0 ? 2.6 : 3.6, dt);

  // Pitch: the stick sets a pitch rate; with no input the nose drifts to a shallow glide.
  if (input.pitch !== 0) plane.pitch += clamp(input.pitch, -1, 1) * FLIGHT.pitchRate * dt;
  else plane.pitch += (-3 * DEG - plane.pitch) * damp(0.6, dt);

  plane.stalled = plane.speed < FLIGHT.stallSpeed;
  if (plane.stalled) plane.pitch -= (FLIGHT.stallSpeed - plane.speed) * 0.32 * dt;
  plane.pitch = clamp(plane.pitch, FLIGHT.maxPitchDown, FLIGHT.maxPitchUp);

  // Coordinated turn: the steeper the bank and the slower the plane, the faster it turns.
  const turnRate = (9.8 * Math.tan(plane.roll)) / Math.max(plane.speed, 7) * 0.85;
  plane.yaw = wrapAngle(plane.yaw + turnRate * dt);

  // Energy: gravity along the flight path, drag back towards trim speed, boost and air brake.
  plane.boosting = input.boost && plane.boost > 0;
  plane.braking = !!input.brake;
  let accel = -9.8 * Math.sin(plane.pitch) * 0.85 - 0.22 * (plane.speed - FLIGHT.trimSpeed);
  accel -= Math.abs(Math.sin(plane.roll)) * plane.speed * 0.05;
  if (plane.boosting) {
    accel += FLIGHT.boostAccel;
    plane.boost = Math.max(0, plane.boost - FLIGHT.boostDrain * dt);
  }
  if (plane.braking) accel -= FLIGHT.brakeDecel;
  plane.speed = clamp(plane.speed + accel * dt, FLIGHT.minSpeed, FLIGHT.maxSpeed);

  // Paper never stops sinking: slower, banked or soggy planes sink faster.
  let sink = FLIGHT.baseSink + Math.max(0, FLIGHT.stallSpeed - plane.speed) * 0.9;
  sink /= Math.sqrt(Math.max(Math.cos(plane.roll), 0.35));
  sink *= 1 + (1 - plane.paper) * 0.9;
  if (plane.boosting) sink -= FLIGHT.boostClimb;
  plane.liftPuff *= Math.exp(-1.6 * dt);

  const fwd = forwardFromAngles(plane.yaw, plane.pitch);
  const vertical = -sink + env.lift + plane.liftPuff;
  plane.velocity = [
    fwd[0] * plane.speed + env.wind[0],
    fwd[1] * plane.speed + vertical + env.wind[1],
    fwd[2] * plane.speed + env.wind[2],
  ];
  plane.pos[0] += plane.velocity[0] * dt;
  plane.pos[1] += plane.velocity[1] * dt;
  plane.pos[2] += plane.velocity[2] * dt;
  plane.vy = plane.velocity[1];
}
