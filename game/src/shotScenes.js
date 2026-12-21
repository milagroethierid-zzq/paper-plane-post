// Screenshot scenes: each flies the autopilot from launch until a chosen moment of a
// mission, so every screenshot is a real frame of the game at a real point of a flight.

import { DEG, v3 } from './math3d.js';

export const SHOT_SCENES = {
  // Mid-flight in Morning Mail, the next envelope ring close ahead and the islands below.
  cover: {
    mission: 1,
    until: (s) => s.rings.nextIndex >= 2 && v3.dist(s.plane.pos, s.rings.next.center) < 70,
  },
  // Final approach into Crosswind Cove, crabbing into the breeze, cleared to land.
  approach: {
    mission: 2,
    until: (s) => !s.rings.next && s.approach && s.approach.distance < 150 && s.approach.alignedOk
      && s.approach.speedOk && s.approach.descentOk && Math.abs(s.plane.roll) < 10 * DEG,
    keepMessages: false,
  },
  // Lining up a narrow ring in the Crosswind Cove breeze.
  ring: {
    mission: 2,
    until: (s) => s.rings.nextIndex >= 3 && v3.dist(s.plane.pos, s.rings.next.center) < 36,
    keepMessages: false,
  },
  // Final approach to the Gullrock pier, lined up and cleared to land.
  landing: {
    mission: 1,
    until: (s) => !s.rings.next && s.approach && s.approach.distance < 120 && s.approach.alignedOk
      && s.approach.speedOk && s.approach.descentOk && Math.abs(s.plane.roll) < 8 * DEG,
    keepMessages: false,
  },
  // Over Spine Ridge at sunset with the gulls.
  ridge: {
    mission: 3,
    until: (s) => s.rings.nextIndex >= 3 && v3.dist(s.plane.pos, s.rings.next.center) < 90,
  },
  // A deliberate crash in Thermal Ridge Express: pull up into a stall, then spiral down;
  // the frame is taken from the slow-motion replay that follows.
  replay: {
    mission: 3,
    until: (s) => s.rings.nextIndex >= 2 && s.time > 1,
    script: (() => {
      let start = null;
      return (s) => {
        start ??= s.time;
        const t = s.time - start;
        return t < 2.8 ? { turn: 0, pitch: 1, boost: false, brake: true } : { turn: 0.55, pitch: -1, boost: false, brake: false };
      };
    })(),
    replayAt: 0.8,
  },
  // The delivery receipt after a full Thermal Ridge Express flight.
  receipt: {
    mission: 3,
    until: (s) => !!s.result,
    report: true,
  },
};
