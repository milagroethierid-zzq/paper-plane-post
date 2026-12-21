// One delivery flight from launch to verdict: steps the plane through wind and thermals,
// threads rings, meets gulls and sea spray, and decides landing, crash or soggy paper.

import { DEG, clamp, smoothstep, v3 } from './math3d.js';
import { createPlaneState, stepFlight } from './paperPlane.js';
import { approachInfo, crashReason, judgeTouchdown } from './landing.js';
import { POINTS, scoreDelivery } from './scoring.js';
import { createFlightRecorder } from './flightRecorder.js';

/** What the air and the birds do to a paper plane (also listed in the codex). */
export const HAZARD = {
  gullPaper: 0.22, // paper lost to one gull strike
  gullSlow: 3, // m/s lost to one gull strike
  sprayHeight: 3, // m above the waves where spray starts
  sprayPaper: 0.16, // paper lost per second in the spray
  ringPuff: 7, // m/s of upward puff from a ring
  ringSpeed: 1.5, // m/s of speed from a ring
  ringBreeze: 0.3, // breeze (boost) refilled by a ring
  thermalBreeze: 0.05, // breeze refilled per second in a thermal
};

/** A short name for the touchdown limit that was broken. */
function limitWord(landing) {
  return { speed: 'too fast', descent: 'too steep', heading: 'crooked' }[landing?.limit] ?? 'hard';
}

export function createFlightSession(mission, level) {
  const { heightAt, pier, launchPos, rings, gulls, effects } = level;
  const plane = createPlaneState(launchPos, mission.launch.yaw, 0);

  const session = {
    mission,
    plane,
    rings,
    pier,
    state: 'ready', // ready, flying, rollout, delivered, crashed
    time: 0,
    clock: 0,
    ringPoints: 0,
    landing: null,
    crash: null,
    result: null,
    messages: [],
    events: [],
    wind: [0, 0, 0],
    lift: 0,
    inThermal: false,
    sprayWarning: false,
    approach: null,
    endTimer: 0,
    recorder: createFlightRecorder(),

    say(text, tone = 'info', ttl = 2.2) {
      this.messages.push({ text, tone, ttl, age: 0 });
      if (this.messages.length > 4) this.messages.shift();
    },

    launch() {
      if (this.state !== 'ready') return;
      this.state = 'flying';
      plane.speed = mission.launch.speed;
      plane.pitch = -4 * DEG;
      this.events.push('launch');
      this.say('Off you go! Follow the glowing envelopes.', 'good', 3);
    },

    windAt(t) {
      const w = mission.wind;
      return [w.x + Math.sin(t * 0.9) * w.gust, 0, w.z + Math.cos(t * 0.63) * w.gust * 0.8];
    },

    thermalLift(p) {
      let lift = 0;
      for (const t of mission.thermals) {
        const d = Math.hypot(p[0] - t.x, p[2] - t.z);
        if (d < t.r && p[1] < t.top) lift += t.lift * (1 - (d / t.r) ** 2) * (1 - smoothstep(t.top - 45, t.top, p[1]));
      }
      return lift;
    },

    finish(kind) {
      this.state = kind;
      this.result = scoreDelivery(this);
    },

    /** kind: 'sea', 'land', 'pier' (a touchdown outside the limits) or 'paper' (soaked through). */
    crashWith(reason, kind) {
      this.state = 'crashed';
      this.crash = {
        reason,
        kind,
        t: this.time,
        at: [...plane.pos],
        impact: { speed: plane.speed, sink: Math.max(0, -plane.vy), pitch: plane.pitch, roll: plane.roll, paper: plane.paper },
      };
      const what = { sea: 'hit the sea', land: 'hit the hillside', pier: `${limitWord(this.landing)} onto the pier`, paper: 'paper soaked through' }[kind];
      this.recorder.note(this.time, 'crash', kind === 'paper' ? what : `${what} at ${plane.speed.toFixed(1)} m/s`);
      this.endTimer = 0;
      this.events.push('crash');
      effects.burst(plane.pos, [[1, 1, 1], [0.92, 0.9, 0.85]], 50);
      this.say(reason, 'bad', 4);
    },

    step(dt, input) {
      this.clock += dt;
      for (const m of this.messages) m.age += dt;
      this.messages = this.messages.filter((m) => m.age < m.ttl);
      const gullHit = gulls.update(dt, this.state === 'flying' ? plane.pos : [1e9, 0, 0]);

      if (this.state === 'ready') {
        plane.pos = [launchPos[0], launchPos[1] + Math.sin(this.clock * 2) * 0.08, launchPos[2]];
        return;
      }
      if (this.state === 'rollout') return this.stepRollout(dt);
      if (this.state === 'crashed') {
        this.endTimer += dt;
        plane.roll += dt * 4;
        if (plane.pos[1] > Math.max(heightAt(plane.pos[0], plane.pos[2]), -0.5)) plane.pos[1] -= dt * 4;
        if (this.endTimer > 2.2 && !this.result) this.result = scoreDelivery(this);
        return;
      }
      if (this.state !== 'flying') return;

      this.time += dt;
      this.wind = this.windAt(this.time);
      this.lift = this.thermalLift(plane.pos);
      this.inThermal = this.lift > 0.5;
      if (this.inThermal) plane.boost = Math.min(1, plane.boost + HAZARD.thermalBreeze * dt);
      const prev = [...plane.pos];
      stepFlight(plane, input, { wind: this.wind, lift: this.lift }, dt);

      for (const e of rings.update(prev, plane.pos, dt)) {
        if (e.type === 'ring') {
          const pts = POINTS.ring + Math.round(POINTS.ringCentre * e.accuracy);
          this.ringPoints += pts;
          plane.liftPuff += HAZARD.ringPuff;
          plane.speed = Math.min(plane.speed + HAZARD.ringSpeed, 30);
          plane.boost = Math.min(1, plane.boost + HAZARD.ringBreeze);
          effects.burst(e.ring.center);
          this.events.push('ring');
          this.say(e.accuracy > 0.75 ? `Bullseye! +${pts}` : `Ring ${e.ring.index + 1} +${pts}`, 'good');
          this.recorder.totals.ringAccuracy.push(e.accuracy);
          this.recorder.totals.ringResults[e.ring.index] = { ok: true, off: (1 - e.accuracy) * e.ring.radius, bullseye: e.accuracy > 0.75 };
          this.recorder.note(this.time, 'ring', `ring ${e.ring.index + 1}${e.accuracy > 0.75 ? ' bullseye' : ''}`);
        } else {
          this.events.push('miss');
          this.say(`Missed ring ${e.ring.index + 1}`, 'warn');
          this.recorder.note(this.time, 'miss', `missed ring ${e.ring.index + 1}`);
          this.recorder.totals.ringsMissed++;
          this.recorder.totals.ringResults[e.ring.index] = { ok: false };
        }
      }

      if (gullHit) {
        plane.paper = Math.max(0, plane.paper - HAZARD.gullPaper);
        plane.speed = Math.max(6, plane.speed - HAZARD.gullSlow);
        this.events.push('gull');
        this.say('Gull strike! The paper is creased.', 'bad');
        this.recorder.note(this.time, 'gull', `gull strike, paper ${Math.round(plane.paper * 100)}%`);
        this.recorder.totals.gullStrikes++;
      }

      const ground = heightAt(plane.pos[0], plane.pos[2]);
      const overDeck = pier.overDeck(plane.pos);
      this.approach = approachInfo(plane, pier);

      // Skimming the waves soaks the paper.
      const clearance = plane.pos[1] - Math.max(ground, 0);
      const pl = pier.local(plane.pos);
      const onShortFinal = Math.abs(pl.across) < pier.width && pl.along > -60 && pl.along < pier.length;
      this.sprayWarning = ground < 0.5 && clearance < HAZARD.sprayHeight && !overDeck && !onShortFinal;
      if (this.sprayWarning) {
        plane.paper = Math.max(0, plane.paper - HAZARD.sprayPaper * dt);
        if (Math.random() < 0.5) effects.spray(plane.pos);
      }
      this.recorder.record(this.time, dt, plane, ground, this);

      if (overDeck && plane.pos[1] - pier.deck < 0.5) {
        const verdict = judgeTouchdown(plane, pier);
        if (verdict.ok) {
          this.landing = verdict;
          this.state = 'rollout';
          plane.pos[1] = pier.deck + 0.35;
          this.events.push('touchdown');
          this.recorder.note(this.time, 'touchdown', verdict.reason);
          this.say(verdict.reason, 'good', 3.5);
        } else {
          this.landing = verdict;
          this.crashWith(verdict.reason, 'pier');
        }
        return;
      }
      if (ground > 0.5 && plane.pos[1] < ground + 0.5) return this.crashWith(crashReason(plane, pier, ground), 'land');
      if (ground <= 0.5 && plane.pos[1] < 0.3 && !overDeck) return this.crashWith(crashReason(plane, pier, ground), 'sea');
      if (plane.paper <= 0) return this.crashWith('The paper got soaked through and folded up.', 'paper');
    },

    stepRollout(dt) {
      plane.speed = Math.max(0, plane.speed - 9 * dt);
      plane.pitch += (0 - plane.pitch) * clamp(dt * 6, 0, 1);
      plane.roll += (0 - plane.roll) * clamp(dt * 6, 0, 1);
      plane.yaw += (pier.yaw - plane.yaw) * clamp(dt * 3, 0, 1);
      plane.pos = v3.addScaled(plane.pos, pier.fwd, plane.speed * dt);
      plane.pos[1] = pier.deck + 0.35;
      plane.vy = 0;
      const l = pier.local(plane.pos);
      if (plane.speed <= 0.05 || l.along > pier.length - 7) {
        plane.speed = 0;
        this.events.push('delivered');
        this.finish('delivered');
      }
    },
  };
  return session;
}
