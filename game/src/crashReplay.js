// "What happened": after a crash, the last seconds of the flight play again in slow motion
// from a cinematic camera that swings around the paper plane, with its flight path drawn as
// a ribbon behind it, before the delivery receipt. Space skips it.

import { DEG, clamp, forwardFromAngles, lerp, v3, wrapAngle } from './math3d.js';

const WINDOW = 6; // seconds of flight replayed
const SLOW = 0.55; // replay speed
const HOLD = 1.6; // seconds held on the impact before the receipt

export const REPLAY_TITLES = {
  sea: ['YOU FLEW INTO THE SEA', 'THE MAIL DID NOT ARRIVE'],
  land: ['YOU FLEW INTO THE HILLSIDE', 'THE MAIL DID NOT ARRIVE'],
  paper: ['THE PAPER SOAKED THROUGH', 'THE LETTER IS PULP'],
  speed: ['TOO FAST ONTO THE PIER', 'THE MAILBOX STAYED EMPTY'],
  descent: ['TOO STEEP ONTO THE PIER', 'THE MAILBOX STAYED EMPTY'],
  heading: ['CROOKED ONTO THE PIER', 'THE MAILBOX STAYED EMPTY'],
};

export function replayTitle(session) {
  const kind = session.crash?.kind === 'pier' ? session.landing?.limit : session.crash?.kind;
  return REPLAY_TITLES[kind] ?? ['THE FLIGHT ENDED', 'THE MAIL DID NOT ARRIVE'];
}

function lerpAngle(a, b, f) {
  return a + wrapAngle(b - a) * f;
}

export function createCrashReplay(session, heightAt) {
  const poses = session.recorder.lastSeconds(WINDOW);
  const t0 = poses[0].t;
  const t1 = poses[poses.length - 1].t;
  const length = Math.max(0.5, t1 - t0);
  const last = poses[poses.length - 1];
  // Start beside the final flight path, on the side away from the hill or open water.
  const side = Math.sign(wrapAngle(last.yaw - poses[0].yaw)) || 1;
  const baseAngle = last.yaw + side * 100 * DEG;
  let clock = 0;
  let impactShown = false;

  const replay = {
    window: length,
    slow: SLOW,
    get playhead() {
      return Math.min(clock, length);
    },
    get done() {
      return clock >= length + HOLD;
    },
    /** True once, on the frame the replay reaches the impact. */
    takeImpact() {
      if (impactShown || clock < length) return false;
      impactShown = true;
      return true;
    },

    update(dt) {
      clock += dt * (clock < length ? SLOW : 1);
    },

    finish() {
      clock = length + HOLD;
    },

    /** The recorded pose at the playhead, interpolated between steps. */
    pose() {
      const t = t0 + this.playhead;
      let i = 1;
      while (i < poses.length - 1 && poses[i].t < t) i++;
      const a = poses[i - 1];
      const b = poses[i] ?? a;
      const f = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 1;
      return {
        t,
        pos: v3.lerp(a.pos, b.pos, f),
        yaw: lerpAngle(a.yaw, b.yaw, f),
        pitch: lerp(a.pitch, b.pitch, f),
        roll: lerp(a.roll, b.roll, f),
        speed: lerp(a.speed, b.speed, f),
        vy: lerp(a.vy, b.vy, f),
        paper: lerp(a.paper, b.paper, f),
      };
    },

    /** The flown path up to the playhead, oldest first, each point with its age in seconds. */
    trail() {
      const t = t0 + this.playhead;
      const out = [];
      for (let i = 0; i < poses.length; i += 2) {
        if (poses[i].t > t) break;
        out.push({ pos: poses[i].pos, age: t - poses[i].t });
      }
      out.push({ pos: this.pose().pos, age: 0 });
      return out;
    },

    /** A slow swing from beside the plane round towards its tail, always above the ground. */
    aimCamera(camera) {
      const p = this.pose();
      const f = this.playhead / length;
      const ang = baseAngle - side * f * 70 * DEG;
      const dist = 22 + f * 6;
      const eye = [p.pos[0] + Math.sin(ang) * dist, p.pos[1] + 2 + (1 - f) * 4, p.pos[2] - Math.cos(ang) * dist];
      eye[1] = Math.max(eye[1], Math.max(heightAt(eye[0], eye[2]), 0) + 2.5);
      const ahead = v3.addScaled(p.pos, forwardFromAngles(p.yaw, p.pitch), 3);
      camera.position = eye;
      camera.target = ahead;
      camera.up = [0, 1, 0];
      camera.fov = 52 * DEG;
    },
  };
  return replay;
}
