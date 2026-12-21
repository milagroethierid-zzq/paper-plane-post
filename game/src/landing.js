// The landing pier: its geometry, the glide path that leads to it, the live approach
// readout the HUD shows, and the verdict on a touchdown (with the reason when it fails).

import { DEG, clamp, wrapAngle } from './math3d.js';

export const LANDING_LIMITS = {
  speed: 17.5, // units per second at touchdown
  descent: 4.6, // sink rate at touchdown
  heading: 32 * DEG, // how far off the pier's direction the nose may point
};

export const GLIDE_SLOPE = 7 * DEG;

export function createPier(def) {
  const fwd = [Math.sin(def.yaw), 0, -Math.cos(def.yaw)];
  const right = [Math.cos(def.yaw), 0, Math.sin(def.yaw)];
  const start = [def.x, def.deck, def.z];
  const touchdown = [start[0] + fwd[0] * 16, def.deck, start[2] + fwd[2] * 16];
  const end = [start[0] + fwd[0] * def.length, def.deck, start[2] + fwd[2] * def.length];

  function local(p) {
    const dx = p[0] - start[0];
    const dz = p[2] - start[2];
    return {
      along: dx * fwd[0] + dz * fwd[2],
      across: dx * right[0] + dz * right[2],
      height: p[1] - def.deck,
    };
  }

  /** A point on the ideal glide path `dist` units before the touchdown mark. */
  function glidePoint(dist) {
    return [touchdown[0] - fwd[0] * dist, def.deck + Math.tan(GLIDE_SLOPE) * dist, touchdown[2] - fwd[2] * dist];
  }

  return {
    ...def,
    fwd,
    right,
    start,
    touchdown,
    end,
    local,
    glidePoint,
    /** True when p is above the deck's footprint (with a small forgiving margin). */
    overDeck(p) {
      const l = local(p);
      return l.along > -3 && l.along < def.length + 2 && Math.abs(l.across) < def.width / 2 + 1.5;
    },
  };
}

/** Live readout for the approach panel: how far, how high against the glide path, and which gates are green. */
export function approachInfo(plane, pier) {
  const l = pier.local(plane.pos);
  const distance = Math.hypot(plane.pos[0] - pier.touchdown[0], plane.pos[2] - pier.touchdown[2]);
  const before = 16 - l.along; // distance before the touchdown mark along the pier line
  const idealHeight = Math.max(0, before) * Math.tan(GLIDE_SLOPE);
  const headingError = wrapAngle(plane.yaw - pier.yaw);
  const descent = Math.max(0, -plane.vy);
  return {
    distance,
    active: distance < 520 && l.along < pier.length,
    glideError: l.height - idealHeight,
    lateral: l.across,
    headingError,
    speedOk: plane.speed <= LANDING_LIMITS.speed,
    descentOk: descent <= LANDING_LIMITS.descent,
    alignedOk: Math.abs(headingError) <= LANDING_LIMITS.heading && Math.abs(l.across) < pier.width / 2 + 6,
    descent,
  };
}

/**
 * Judges a touchdown on the deck. Returns { ok, reason, quality } where quality 0..1 grades a good one.
 * The first failed limit is the reason, so the player knows exactly what to fix next time.
 */
export function judgeTouchdown(plane, pier) {
  const l = pier.local(plane.pos);
  const descent = Math.max(0, -plane.vy);
  const headingError = Math.abs(wrapAngle(plane.yaw - pier.yaw));
  // What the debrief reports about the touchdown, landed or not.
  const facts = { speed: plane.speed, descent, heading: headingError / DEG, bank: Math.abs(plane.roll) / DEG, across: l.across, along: l.along };
  if (plane.speed > LANDING_LIMITS.speed) {
    return { ok: false, facts, limit: 'speed', reason: `Too fast: ${plane.speed.toFixed(1)} m/s (max ${LANDING_LIMITS.speed}). Use Space to air-brake.` };
  }
  if (descent > LANDING_LIMITS.descent) {
    return { ok: false, facts, limit: 'descent', reason: `Too steep: sinking ${descent.toFixed(1)} m/s (max ${LANDING_LIMITS.descent}). Flare with W.` };
  }
  if (headingError > LANDING_LIMITS.heading) {
    return { ok: false, facts, limit: 'heading', reason: `Crooked approach: ${Math.round(headingError / DEG)} degrees off the pier line.` };
  }
  const centre = 1 - clamp(Math.abs(l.across) / (pier.width / 2), 0, 1);
  const soft = 1 - descent / LANDING_LIMITS.descent;
  const slow = 1 - clamp((plane.speed - 9) / (LANDING_LIMITS.speed - 9), 0, 1);
  const spot = 1 - clamp(Math.abs(l.along - 22) / 60, 0, 1);
  const level = 1 - clamp(Math.abs(plane.roll) / (30 * DEG), 0, 1);
  const quality = clamp(0.25 * soft + 0.2 * slow + 0.2 * centre + 0.15 * spot + 0.2 * level, 0, 1);
  return { ok: true, facts, reason: quality > 0.8 ? 'Feather-soft landing!' : quality > 0.55 ? 'Smooth landing.' : 'Firm, but delivered.', quality };
}

/** Why a crash happened somewhere other than the deck. */
export function crashReason(plane, pier, groundHeight) {
  const l = pier.local(plane.pos);
  const nearPier = Math.abs(l.across) < 60 && l.along > -120 && l.along < pier.length + 40;
  if (groundHeight < 0.5) {
    return nearPier ? 'Missed the pier and splashed into the sea.' : 'Splashed into the sea: paper planes do not swim.';
  }
  return nearPier ? 'Missed the pier: landed on the rocks.' : 'Crashed into the hillside.';
}
