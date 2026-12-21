// The pilot's logbook: every finished flight is written down on this computer (localStorage),
// and the logbook page totals them: deliveries, how each landing went, stamps per route and
// the latest entries. The game still runs when the browser refuses storage.

import { MISSIONS } from './missions.js';
import { bestFor } from './scoring.js';
import { gradeLanding } from './debrief.js';

const KEY = 'paper-plane-post/logbook/v1';
const KEEP = 200;
export const OUTCOMES = [
  ['GREASED', '#2e7d4f'],
  ['SMOOTH', '#4f9a63'],
  ['FIRM', '#d38a1a'],
  ['HARD', '#c26a1a'],
  ['CRASH', '#c2392c'],
];

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Writes one finished flight into the logbook. */
export function logFlight(mission, session) {
  const list = read();
  const landing = gradeLanding(session);
  list.push({
    mission: mission.number,
    delivered: !!session.result?.delivered,
    outcome: landing.word === 'NO LANDING' ? 'CRASH' : landing.word,
    why: session.crash?.kind ?? null,
    total: session.result?.total ?? 0,
    stars: session.result?.stars ?? 0,
    time: +session.time.toFixed(1),
  });
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-KEEP)));
  } catch {
    // Storage refused: this flight lives in the receipt only.
  }
}

/** The logbook page body. */
export function createLogbookBody() {
  const list = read();
  const body = document.createElement('div');
  body.className = 'logbook';
  const delivered = list.filter((e) => e.delivered).length;
  const stamps = MISSIONS.reduce((n, m) => n + (bestFor(m.id)?.stars ?? 0), 0);
  const flown = list.reduce((n, e) => n + e.time, 0);
  const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
  const counts = Object.fromEntries(OUTCOMES.map(([w]) => [w, list.filter((e) => e.outcome === w).length]));
  const maxCount = Math.max(1, ...Object.values(counts));

  body.innerHTML = `
    <div class="log-totals">
      <span><small>FLIGHTS</small><b>${list.length}</b></span>
      <span><small>DELIVERED</small><b>${delivered}</b></span>
      <span><small>DELIVERY RATE</small><b>${pct(delivered, list.length)}%</b></span>
      <span><small>STAMPS</small><b>${stamps} / ${MISSIONS.length * 3}</b></span>
      <span><small>TIME ALOFT</small><b>${Math.floor(flown / 60)}:${String(Math.round(flown % 60)).padStart(2, '0')}</b></span>
    </div>
    <div class="log-columns">
      <div>
        <h3>LANDINGS</h3>
        ${OUTCOMES.map(([w, c]) => `<div class="bar-row"><span style="color:${c}">${w}</span><i><em style="width:${pct(counts[w], maxCount)}%;background:${c}"></em></i><b>${counts[w]}</b></div>`).join('')}
        <h3>ROUTES</h3>
        ${MISSIONS.map((m) => {
          const best = bestFor(m.id);
          const runs = list.filter((e) => e.mission === m.number);
          return `<div class="bar-row"><span>${m.number}. ${m.name}</span><i><em style="width:${pct(best?.stars ?? 0, 3)}%;background:#c2392c"></em></i><b>${best?.stars ?? 0}/3</b></div>
            <div class="route-note">${runs.length} flights \u00b7 ${runs.filter((e) => e.delivered).length} delivered \u00b7 best ${best?.total ?? '\u2014'}</div>`;
        }).join('')}
      </div>
      <div>
        <h3>LATEST ENTRIES</h3>
        ${list.length === 0 ? '<p class="route-note">No flights yet. The first one is always the hardest.</p>' : ''}
        ${list.slice(-8).reverse().map((e) => `<div class="log-entry ${e.delivered ? '' : 'bad'}">
          <b>${e.mission}. ${MISSIONS[e.mission - 1]?.name ?? ''}</b><span>${e.time} s</span><span>${e.total} pts</span><em>${e.delivered ? e.outcome : `RETURNED${e.why ? ` \u00b7 ${e.why.toUpperCase()}` : ''}`}</em></div>`).join('')}
      </div>
    </div>`;
  return body;
}
