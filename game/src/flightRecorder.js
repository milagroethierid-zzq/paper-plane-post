// The flight recorder: keeps every pose of the last seconds for the crash replay, a sample of
// altitude and speed every quarter second for the debrief's flight profile, the running totals
// the debrief reports, and a dated log of what happened (rings, stalls, gull strikes, spray).

const REPLAY_SECONDS = 9;
const PROFILE_EVERY = 0.25;

export function createFlightRecorder() {
  const poses = [];
  const profile = [];
  const log = [];
  let nextSample = 0;
  let wasStalled = false;
  let wasSpraying = false;
  const totals = {
    distance: 0,
    maxAltitude: 0,
    topSpeed: 0,
    gullStrikes: 0,
    ringsMissed: 0,
    stallSeconds: 0,
    sprayRounds: 0,
    flightSeconds: 0,
    bandSeconds: 0,
    ringAccuracy: [],
    ringResults: [], // by ring index: { ok, off (m from centre), bullseye }
  };

  return {
    poses,
    profile,
    log,
    totals,

    note(t, kind, text) {
      log.push({ t, kind, text });
    },

    /** Called once per simulation step while flying. */
    record(t, dt, plane, groundBelow, session) {
      totals.flightSeconds += dt;
      // In the glide band: neither slow nor stalled, nor diving flat out.
      if (!plane.stalled && plane.speed > 9.5 && plane.speed < 27) totals.bandSeconds += dt;
      const last = poses[poses.length - 1];
      if (last) totals.distance += Math.hypot(plane.pos[0] - last.pos[0], plane.pos[2] - last.pos[2]);
      poses.push({ t, pos: [...plane.pos], yaw: plane.yaw, pitch: plane.pitch, roll: plane.roll, speed: plane.speed, vy: plane.vy, paper: plane.paper });
      while (poses.length > 1 && t - poses[0].t > REPLAY_SECONDS) poses.shift();
      totals.maxAltitude = Math.max(totals.maxAltitude, plane.pos[1]);
      totals.topSpeed = Math.max(totals.topSpeed, plane.speed);
      if (plane.stalled) totals.stallSeconds += dt;
      if (plane.stalled && !wasStalled) this.note(t, 'stall', `stalled at ${plane.speed.toFixed(1)} m/s`);
      wasStalled = plane.stalled;
      if (session.sprayWarning && !wasSpraying) {
        totals.sprayRounds++;
        this.note(t, 'spray', `skimmed the waves at ${Math.max(0, plane.pos[1] - Math.max(groundBelow, 0)).toFixed(1)} m`);
      }
      wasSpraying = session.sprayWarning;
      if (t >= nextSample) {
        nextSample = t + PROFILE_EVERY;
        profile.push({ t, alt: plane.pos[1], agl: plane.pos[1] - Math.max(groundBelow, 0), speed: plane.speed });
      }
    },

    /** The poses of the last `seconds` before the end of the recording. */
    lastSeconds(seconds) {
      if (poses.length === 0) return [];
      const end = poses[poses.length - 1].t;
      return poses.filter((p) => p.t >= end - seconds);
    },
  };
}
