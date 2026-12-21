// The codex: the paper plane's numbers, every route, the hazards and the helpers, and how a
// delivery is scored. Every figure is read from the constants the game flies by.

import { FLIGHT } from './paperPlane.js';
import { LANDING_LIMITS, GLIDE_SLOPE } from './landing.js';
import { HAZARD } from './flightSession.js';
import { POINTS } from './scoring.js';
import { MISSIONS } from './missions.js';
import { DEG } from './math3d.js';

const deg = (r) => `${Math.round(r / DEG)}\u00b0`;
const mps = (v) => `${v} m/s`;

function plane() {
  const glide = FLIGHT.trimSpeed / FLIGHT.baseSink;
  return [{
    name: 'Post Dart No. 1',
    sub: 'A4 letter paper, folded nine times, one stamp',
    text: 'Never stops sinking. Dive for speed, climb to spend it, and keep it above the stall.',
    stats: [
      ['TRIM SPEED', mps(FLIGHT.trimSpeed)], ['STALL', mps(FLIGHT.stallSpeed)], ['TOP SPEED', mps(FLIGHT.maxSpeed)],
      ['SINK AT TRIM', mps(FLIGHT.baseSink)], ['GLIDE RATIO', `${glide.toFixed(0)} : 1`], ['MAX BANK', deg(FLIGHT.maxBank)],
      ['PITCH RATE', `${deg(FLIGHT.pitchRate)}/s`], ['CLIMB LIMIT', deg(FLIGHT.maxPitchUp)], ['DIVE LIMIT', deg(-FLIGHT.maxPitchDown)],
    ],
    mods: [
      ['BOOST', `+${FLIGHT.boostAccel} m/s\u00b2, +${FLIGHT.boostClimb} m/s climb`, `${(1 / FLIGHT.boostDrain).toFixed(1)} s of breeze`],
      ['AIR BRAKE', `\u2212${FLIGHT.brakeDecel} m/s\u00b2`, 'free'],
      ['LANDING', `\u2264 ${LANDING_LIMITS.speed} m/s, sink \u2264 ${LANDING_LIMITS.descent} m/s`, `within ${deg(LANDING_LIMITS.heading)}, glide path ${deg(GLIDE_SLOPE)}`],
    ],
  }];
}

function instruments() {
  return [{
    name: 'The instrument panel',
    sub: 'six lit gauges and four panels',
    text: 'Green arcs and green words mean you are inside the limits; amber is a warning, red is trouble.',
    stats: [
      ['AIRSPEED', '0\u201340 m/s'], ['ALTIMETER', 'm above sea'], ['VERT SPEED', '\u00b110 m/s'],
      ['COMPASS', 'target bug'], ['BREEZE', 'boost left'], ['PAPER', 'crispness'],
    ],
    mods: [
      ['HANDS OFF', 'where you will be in 6 s', 'red if it ends in the sea'],
      ['GLIDE RANGE', 'height \u00d7 glide ratio', 'spare metres to the pier'],
      ['APPROACH', 'speed, sink, line-up, path', 'CLEAR TO LAND when all green'],
    ],
  }];
}

function routes() {
  return MISSIONS.map((m) => ({
    name: `${m.number}. ${m.name}`,
    sub: `${m.timeOfDay} \u00b7 ${m.goal}`,
    text: m.brief,
    stats: [
      ['RINGS', `${m.rings.length} \u00d7 ${m.rings[0].r * 2} m`], ['PAR', `${m.parTime} s`], ['WIND', mps(Math.hypot(m.wind.x, m.wind.z).toFixed(1))],
      ['GUSTS', `\u00b1${m.wind.gust}`], ['THERMALS', m.thermals.length], ['GULLS', m.flocks.reduce((n, f) => n + f.count, 0)],
      ['ISLANDS', m.islands.length], ['PIER', `${m.pier.length} \u00d7 ${m.pier.width} m`], ['LAUNCH', `${m.launch.height} m, ${m.launch.speed} m/s`],
    ],
  }));
}

function hazards() {
  const maxLift = Math.max(...MISSIONS.flatMap((m) => m.thermals.map((t) => t.lift)));
  const maxWind = Math.max(...MISSIONS.map((m) => Math.hypot(m.wind.x, m.wind.z)));
  return [
    { name: 'Gulls', sub: 'flocks circling low', text: 'A strike creases the paper and knocks off speed.', tone: 'bad', stats: [['PAPER', `\u2212${HAZARD.gullPaper * 100}%`], ['SPEED', `\u2212${HAZARD.gullSlow} m/s`]] },
    { name: 'Sea spray', sub: 'skimming the waves', text: 'Below the spray line the paper soaks; at zero it folds.', tone: 'bad', stats: [['BELOW', `${HAZARD.sprayHeight} m`], ['PAPER', `\u2212${HAZARD.sprayPaper * 100}%/s`]] },
    { name: 'Stall', sub: 'too slow to fly', text: 'Under stall speed the nose drops and the sink rate climbs.', tone: 'bad', stats: [['BELOW', mps(FLIGHT.stallSpeed)], ['FIX', 'nose down']] },
    { name: 'Soggy paper', sub: 'what spray leaves behind', text: 'A wet plane sinks faster: up to almost twice as fast when soaked.', tone: 'warn', stats: [['SINK', '\u00d71.9 max']] },
    { name: 'Crosswind', sub: 'Crosswind Cove', text: 'Aim into the wind to fly a straight line; the HUD says how many degrees.', tone: 'warn', stats: [['UP TO', mps(maxWind.toFixed(1))]] },
    { name: 'Envelope rings', sub: 'helpers', text: 'Each ring puffs you up, adds speed and refills the breeze.', tone: 'good', stats: [['PUFF', `+${HAZARD.ringPuff} m/s up`], ['SPEED', `+${HAZARD.ringSpeed} m/s`], ['BREEZE', `+${HAZARD.ringBreeze * 100}%`]] },
    { name: 'Thermals', sub: 'helpers', text: 'Rising air over warm ground: circle inside to climb.', tone: 'good', stats: [['LIFT', `up to ${maxLift} m/s`], ['BREEZE', `+${HAZARD.thermalBreeze * 100}%/s`]] },
  ];
}

function scoring() {
  return [{
    name: 'How a delivery scores',
    sub: 'and the three stamps',
    text: 'Stamps: delivered; all rings; under par with a landing at least 50% smooth.',
    stats: [
      ['RING', `${POINTS.ring}`], ['BULLSEYE', `+${POINTS.ringCentre}`], ['LANDING', `up to ${POINTS.landing + 200}`],
      ['UNDER PAR', `${POINTS.perSecondUnderPar} / s`], ['CRISP PAPER', `up to ${POINTS.paperLeft}`], ['STAMPS', `${MISSIONS.length * 3}`],
    ],
  }];
}

export const CODEX_TABS = [
  ['PAPER PLANE', plane],
  ['INSTRUMENTS', instruments],
  ['ROUTES', routes],
  ['HAZARDS & HELPERS', hazards],
  ['SCORING', scoring],
];

/** Fills `root` with the entries of one codex tab. */
export function renderCodexTab(root, index) {
  root.innerHTML = '';
  for (const e of CODEX_TABS[index][1]()) {
    const card = document.createElement('div');
    card.className = `codex-entry ${e.tone ?? ''}`;
    card.innerHTML = `<div class="codex-name">${e.name}</div><div class="codex-sub">${e.sub}</div><p>${e.text}</p>
      <div class="codex-stats">${e.stats.map(([k, v]) => `<span><small>${k}</small><b>${v}</b></span>`).join('')}</div>
      ${e.mods ? `<div class="codex-mods">${e.mods.map(([k, a, b]) => `<div><b>${k}</b><span>${a}</span><em>${b}</em></div>`).join('')}</div>` : ''}`;
    root.appendChild(card);
  }
}

export function codexCount(index) {
  return CODEX_TABS[index][1]().length;
}
