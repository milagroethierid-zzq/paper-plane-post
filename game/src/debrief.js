// The delivery receipt shown after every flight: the verdict with a postmark, three stamps,
// the landing graded with its touchdown numbers, a flying-discipline letter grade, the flight
// profile (altitude and airspeed over time, with every ring, strike and the ending marked),
// the chain of events that ended a failed flight, and the score.

import { LANDING_LIMITS } from './landing.js';
import { FLIGHT } from './paperPlane.js';
import { DEG } from './math3d.js';

const INK = '#2b2a35';
const RED = '#c2392c';
const NAVY = '#2f4f86';
const TEAL = '#1d8a99';
const GREEN = '#2e7d4f';
const AMBER = '#d38a1a';
const FAINT = '#8a8296';

const CRASH_TITLES = {
  sea: ['SPLASHED', 'The mail is at the bottom of the bay.'],
  land: ['CRASHED', 'Hillsides do not have letterboxes.'],
  pier: ['HARD ARRIVAL', 'The pier is still there. The plane is not.'],
  paper: ['SOAKED THROUGH', 'Paper and sea spray do not mix.'],
};

/** Touchdown grade: a word, a colour and the numbers behind it. */
export function gradeLanding(session) {
  const l = session.landing;
  if (!l) return { word: 'NO LANDING', color: FAINT, facts: null };
  if (!l.ok) return { word: 'CRASH', color: RED, facts: l.facts, limit: l.limit };
  const q = l.quality;
  const [word, color] = q > 0.8 ? ['GREASED', GREEN] : q > 0.55 ? ['SMOOTH', GREEN] : q > 0.3 ? ['FIRM', AMBER] : ['HARD', AMBER];
  return { word, color, facts: l.facts, quality: q };
}

/** Flying discipline from A to E: time in the glide band, ring accuracy, and the mistakes. */
export function gradeDiscipline(session) {
  const t = session.recorder.totals;
  const band = t.flightSeconds > 0 ? t.bandSeconds / t.flightSeconds : 0;
  const acc = t.ringAccuracy.length ? t.ringAccuracy.reduce((a, b) => a + b, 0) / t.ringAccuracy.length : 0;
  const penalty = Math.min(1, t.stallSeconds * 0.06 + t.sprayRounds * 0.15 + t.gullStrikes * 0.2 + t.ringsMissed * 0.15);
  const score = 0.4 * band + 0.3 * acc + 0.3 * (1 - penalty);
  let letter = score >= 0.85 ? 'A' : score >= 0.7 ? 'B' : score >= 0.55 ? 'C' : score >= 0.4 ? 'D' : 'E';
  // Whatever came before, a flight that ends in a crash is graded D at best.
  const capped = !!session.crash && letter < 'D';
  if (capped) letter = 'D';
  return { letter, score, band, acc, capped };
}

/** Altitude (filled, navy) and airspeed (teal) against time, with the flight's events marked. */
export function drawFlightProfile(canvas, session) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || 560;
  const H = canvas.clientHeight || 170;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rec = session.recorder;
  const samples = [...rec.profile];
  const lastPose = rec.poses[rec.poses.length - 1];
  if (lastPose && (!samples.length || lastPose.t > samples[samples.length - 1].t)) {
    samples.push({ t: lastPose.t, alt: lastPose.pos[1], speed: lastPose.speed });
  }
  const pad = { l: 34, r: 34, t: 18, b: 22 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const tEnd = Math.max(session.mission.parTime, samples.length ? samples[samples.length - 1].t : 1);
  const altMax = Math.max(40, ...samples.map((p) => p.alt)) * 1.12;
  const spdMax = 40;
  const X = (t) => pad.l + (t / tEnd) * pw;
  const YA = (a) => pad.t + ph - (Math.max(0, a) / altMax) * ph;
  const YS = (v) => pad.t + ph - (v / spdMax) * ph;
  ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  // Grid and axes.
  ctx.strokeStyle = 'rgba(43,42,53,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (ph * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + pw, y);
    ctx.stroke();
    ctx.fillStyle = NAVY;
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(altMax * (1 - i / 4))}`, pad.l - 5, y);
    ctx.fillStyle = TEAL;
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(spdMax * (1 - i / 4))}`, pad.l + pw + 5, y);
  }
  ctx.fillStyle = FAINT;
  ctx.textAlign = 'center';
  for (let t = 0; t <= tEnd; t += 15) ctx.fillText(`${t}s`, X(t), H - 8);

  // The stall line and the landing speed limit on the speed axis.
  for (const [v, c, label] of [[FLIGHT.stallSpeed, RED, 'stall'], [LANDING_LIMITS.speed, GREEN, 'landing max']]) {
    ctx.strokeStyle = c;
    ctx.globalAlpha = 0.45;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.l, YS(v));
    ctx.lineTo(pad.l + pw, YS(v));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = c;
    ctx.textAlign = 'right';
    ctx.fillText(label, pad.l + pw - 4, YS(v) - 7);
    ctx.globalAlpha = 1;
  }
  // Par time.
  ctx.strokeStyle = AMBER;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(X(session.mission.parTime), pad.t);
  ctx.lineTo(X(session.mission.parTime), pad.t + ph);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = AMBER;
  ctx.textAlign = 'center';
  ctx.fillText('PAR', X(session.mission.parTime), pad.t - 8);

  if (samples.length > 1) {
    // Altitude, filled.
    ctx.beginPath();
    ctx.moveTo(X(samples[0].t), YA(0));
    for (const p of samples) ctx.lineTo(X(p.t), YA(p.alt));
    ctx.lineTo(X(samples[samples.length - 1].t), YA(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(47,79,134,0.18)';
    ctx.fill();
    ctx.beginPath();
    samples.forEach((p, i) => (i ? ctx.lineTo(X(p.t), YA(p.alt)) : ctx.moveTo(X(p.t), YA(p.alt))));
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Airspeed.
    ctx.beginPath();
    samples.forEach((p, i) => (i ? ctx.lineTo(X(p.t), YS(p.speed)) : ctx.moveTo(X(p.t), YS(p.speed))));
    ctx.strokeStyle = TEAL;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // Events along the top: rings, strikes and stalls, and the end of the flight.
  for (const e of rec.log) {
    const x = X(e.t);
    if (e.kind === 'ring' || e.kind === 'miss') {
      ctx.fillStyle = e.kind === 'ring' ? AMBER : FAINT;
      ctx.beginPath();
      ctx.arc(x, pad.t + 4, e.kind === 'ring' ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'gull' || e.kind === 'stall' || e.kind === 'spray') {
      ctx.fillStyle = e.kind === 'gull' ? RED : e.kind === 'stall' ? AMBER : TEAL;
      ctx.fillRect(x - 3, pad.t + ph - 8, 6, 6);
    } else if (e.kind === 'crash' || e.kind === 'touchdown') {
      const c = e.kind === 'crash' ? RED : GREEN;
      ctx.strokeStyle = c;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + ph);
      ctx.stroke();
      ctx.fillStyle = c;
      ctx.textAlign = x > pad.l + pw * 0.8 ? 'right' : 'left';
      ctx.fillText(`${e.kind === 'crash' ? 'CRASH' : 'TOUCHDOWN'} ${e.t.toFixed(1)}s`, x + (ctx.textAlign === 'right' ? -5 : 5), pad.t + 12);
    }
  }
}

/** The events that led to the end of a failed flight, oldest first, ending with the crash. */
export function causeChain(session) {
  const log = session.recorder.log;
  const end = log.length ? log[log.length - 1].t : session.time;
  const chain = log.filter((e) => e.kind !== 'ring' && e.t >= end - 20).slice(-4);
  return chain.length ? chain : [{ t: session.time, kind: 'crash', text: session.crash?.reason ?? 'lost' }];
}

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function stat(label, value, color) {
  return `<div class="stat"><span>${label}</span><b${color ? ` style="color:${color}"` : ''}>${value}</b></div>`;
}

function bar(label, frac, color) {
  const pct = Math.round(frac * 100);
  return `<div class="bar-row"><span>${label}</span><i><em style="width:${pct}%;background:${color}"></em></i><b>${pct}%</b></div>`;
}

/** Builds the receipt; the caller adds the buttons. */
export function createDebriefCard(mission, session, saved) {
  const result = session.result;
  const t = session.recorder.totals;
  const landing = gradeLanding(session);
  const discipline = gradeDiscipline(session);
  const card = el('div', 'menu debrief');

  // Verdict and postmark.
  const [crashTitle, crashLine] = CRASH_TITLES[session.crash?.kind] ?? ['NOT DELIVERED', 'The letter did not arrive.'];
  const head = el('div', 'debrief-head');
  head.innerHTML = `
    <div class="receipt-line">DELIVERY RECEIPT \u00b7 MISSION ${mission.number} \u00b7 ${mission.name.toUpperCase()} \u00b7 ${mission.timeOfDay}</div>
    <div class="verdict ${result.delivered ? 'good' : 'bad'}">${result.delivered ? 'DELIVERED' : 'RETURN TO SENDER'}</div>
    <div class="verdict-sub">${result.delivered
      ? `<b style="color:${landing.color}">${landing.word}</b> ${session.landing.reason}`
      : `<b>${crashTitle}</b> ${session.crash?.reason ?? ''} <i>${crashLine}</i>`}</div>`;
  const stamps = el('div', 'stamps');
  const stampDefs = [
    ['DELIVERED', 'land it on the pier', result.stars >= 1],
    ['ALL RINGS', `thread all ${session.rings.rings.length}`, result.stars >= 2],
    ['PAR & SOFT', `under ${mission.parTime} s, 50% smooth`, result.stars >= 3],
  ];
  for (const [name, how, got] of stampDefs) stamps.appendChild(el('div', `stamp ${got ? 'got' : ''}`, `<b>${name}</b><span>${how}</span>`));
  head.appendChild(stamps);
  head.appendChild(el('div', `postmark ${result.delivered ? '' : 'bad'}`, `<span>${result.delivered ? 'PAID' : 'RTS'}</span><b>${result.total}</b><span>POINTS</span>`));
  card.appendChild(head);

  const body = el('div', 'debrief-body');
  // Left: flight profile and the log.
  const left = el('div', 'debrief-col wide');
  left.appendChild(el('h3', null, `FLIGHT PROFILE <small><i class="key navy"></i>altitude m <i class="key teal"></i>airspeed m/s <i class="key amber"></i>rings</small>`));
  const chart = el('canvas', 'profile');
  left.appendChild(chart);
  if (!result.delivered) {
    left.appendChild(el('h3', null, 'WHAT HAPPENED'));
    const chain = el('div', 'chain');
    causeChain(session).forEach((e, i) => chain.appendChild(el('span', `chip ${e.kind === 'crash' ? 'bad' : ''}`, `<b>${i + 1}</b> ${e.text} <small>${e.t.toFixed(1)}s</small>`)));
    left.appendChild(chain);
  }
  const ringsRow = el('div', 'ring-results');
  session.rings.rings.forEach((ring, i) => {
    const r = t.ringResults[i];
    const state = !r ? 'skip' : r.ok ? (r.bullseye ? 'bull' : 'ok') : 'miss';
    const detail = !r ? 'not reached' : r.ok ? `${r.off.toFixed(1)} m off` : 'missed';
    ringsRow.appendChild(el('div', `ring-cell ${state}`, `<b>${i + 1}</b><span>${state === 'bull' ? 'BULLSEYE' : state === 'ok' ? 'THROUGH' : state === 'miss' ? 'MISSED' : '\u2014'}</span><small>${detail}</small>`));
  });
  const bulls = t.ringResults.filter((r) => r?.bullseye).length;
  left.appendChild(el('h3', null, `ENVELOPE RINGS <small>${session.rings.passedCount} of ${session.rings.rings.length} \u00b7 ${bulls} bullseye</small>`));
  left.appendChild(ringsRow);
  const shown = Math.min(6, session.recorder.log.length);
  left.appendChild(el('h3', null, `FLIGHT LOG <small>${shown < session.recorder.log.length ? `latest ${shown} of ${session.recorder.log.length}` : `${shown} entries`}</small>`));
  const log = el('div', 'log');
  for (const e of session.recorder.log.slice(-6)) log.appendChild(el('div', `log-row ${e.kind}`, `<small>${e.t.toFixed(1)}s</small> ${e.text}`));
  left.appendChild(log);
  body.appendChild(left);

  // Right: landing, discipline, score.
  const right = el('div', 'debrief-col');
  const f = landing.facts;
  const over = (v, lim) => (v > lim ? RED : null);
  right.appendChild(el('h3', null, `TOUCHDOWN <b class="grade-word" style="color:${landing.color}">${landing.word}</b>`));
  right.appendChild(el('div', 'stats', f
    ? stat('SPEED', `${f.speed.toFixed(1)} m/s`, over(f.speed, LANDING_LIMITS.speed))
      + stat('SINK', `${f.descent.toFixed(1)} m/s`, over(f.descent, LANDING_LIMITS.descent))
      + stat('LINE-UP', `${f.heading.toFixed(0)}\u00b0 off`, over(f.heading, LANDING_LIMITS.heading / DEG))
      + stat('BANK', `${f.bank.toFixed(0)}\u00b0`, f.bank > 15 ? AMBER : null)
      + stat('OFF CENTRE', `${Math.abs(f.across).toFixed(1)} m`)
      + stat('FROM MARK', `${(f.along - 22).toFixed(0)} m`)
    : stat('SPEED', '\u2014') + stat('SINK', '\u2014') + stat('LINE-UP', '\u2014') + stat('BANK', '\u2014') + stat('OFF CENTRE', '\u2014') + stat('FROM MARK', '\u2014')));
  right.appendChild(el('h3', null, `DISCIPLINE ${discipline.capped ? '<small>capped by the crash</small>' : ''}<b class="grade-letter">${discipline.letter}</b>`));
  right.appendChild(el('div', 'bars', bar('In the glide band', discipline.band, NAVY) + bar('Ring accuracy', discipline.acc, AMBER)));
  right.appendChild(el('div', 'stats', stat('STALLS', `${t.stallSeconds.toFixed(1)} s`, t.stallSeconds > 0 ? AMBER : null)
    + stat('SPRAY', `${t.sprayRounds}\u00d7`, t.sprayRounds ? AMBER : null)
    + stat('GULLS', `${t.gullStrikes}\u00d7`, t.gullStrikes ? RED : null)
    + stat('TOP SPEED', `${t.topSpeed.toFixed(1)}`)
    + stat('MAX ALT', `${Math.round(t.maxAltitude)} m`)
    + stat('FLOWN', `${(t.distance / 1000).toFixed(2)} km`)));
  const table = el('table', 'score-table');
  for (const [name, detail, pts] of result.rows) table.appendChild(el('tr', null, `<td>${name}</td><td>${detail}</td><td>${pts}</td>`));
  table.appendChild(el('tr', 'total', `<td>Total</td><td>${saved.isNew ? 'new best!' : !result.delivered ? 'not a delivery: no best' : `best ${saved.best?.total ?? '\u2014'}`}</td><td>${result.total}</td>`));
  right.appendChild(table);
  body.appendChild(right);
  card.appendChild(body);

  // The chart needs its laid-out size, so it is drawn once the card is in the page.
  requestAnimationFrame(() => drawFlightProfile(chart, session));
  return card;
}
