// "Hands off": flies a copy of the plane forward with the controls released, through the same
// wind and thermals, to show where the paper dart will be in a few seconds and whether that
// glide ends in the sea, on a hillside or on the pier.

import { stepFlight } from './paperPlane.js';

const NEUTRAL = { turn: 0, pitch: 0, boost: false, brake: false };
const DT = 1 / 15;

/**
 * @returns {{ points: number[][], seconds: number, impact: null | { t: number, kind: 'sea' | 'land' | 'pier', pos: number[] } }}
 */
export function predictGlide(session, heightAt, seconds = 6) {
  const src = session.plane;
  const ghost = { ...src, pos: [...src.pos], velocity: [...src.velocity] };
  const points = [[...ghost.pos]];
  let t = 0;
  let impact = null;
  while (t < seconds) {
    const env = { wind: session.windAt(session.time + t), lift: session.thermalLift(ghost.pos) };
    stepFlight(ghost, NEUTRAL, env, DT);
    t += DT;
    const ground = heightAt(ghost.pos[0], ghost.pos[2]);
    if (session.pier.overDeck(ghost.pos) && ghost.pos[1] <= session.pier.deck + 0.4) {
      impact = { t, kind: 'pier', pos: [ghost.pos[0], session.pier.deck, ghost.pos[2]] };
    } else if (ghost.pos[1] <= Math.max(ground, 0)) {
      impact = { t, kind: ground > 0.5 ? 'land' : 'sea', pos: [ghost.pos[0], Math.max(ground, 0), ghost.pos[2]] };
    }
    if (impact) {
      points.push(impact.pos);
      break;
    }
    if (Math.round(t / DT) % 3 === 0) points.push([...ghost.pos]);
  }
  return { points, seconds, impact };
}
