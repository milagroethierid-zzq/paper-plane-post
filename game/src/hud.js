// The heads-up display, drawn on a 2D canvas over the 3D view: a mission checklist, airspeed,
// altitude (with the glide budget to the pier) and wind panels, a lit instrument panel, the
// heading tape, framed target labels, the "hands off" glide line, the landing approach panel,
// an advice strip, warnings and the controls card.

import { DEG, clamp, headingDegrees, yawTowards } from './math3d.js';
import { LANDING_LIMITS } from './landing.js';
import { FLIGHT } from './paperPlane.js';
import { causeChain } from './debrief.js';
import { replayTitle } from './crashReplay.js';

const FONT = '"Segoe UI", "Trebuchet MS", system-ui, sans-serif';
const AMBER = '#ffcf6e';
const CREAM = '#fff4dc';
const FACE = 'rgba(22, 28, 44, 0.86)';
const BRASS = '#c9a66b';
const GREEN = '#7fe08a';
const RED = '#ff6b5a';

function text(ctx, str, x, y, size, color, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const CYAN = '#86e1ee';
const LABEL = 'rgba(255,244,220,0.62)';

function panel(ctx, x, y, w, h, border = 'rgba(255, 230, 180, 0.35)') {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(16, 20, 34, 0.62)';
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Every panel opens the same way: a small amber title, an optional right note, a thin rule. */
function header(ctx, x, y, w, s, title, note, noteColor = LABEL) {
  text(ctx, title, x + 12 * s, y + 14 * s, 11 * s, AMBER, 'left', 800);
  if (note) text(ctx, note, x + w - 12 * s, y + 14 * s, 11 * s, noteColor, 'right', 800);
  ctx.fillStyle = 'rgba(255, 207, 110, 0.35)';
  ctx.fillRect(x + 12 * s, y + 24 * s, w - 24 * s, 1);
}

/** A small grey label over a bigger white value. */
function cell(ctx, x, y, s, label, value, color = CREAM, size = 15) {
  text(ctx, label, x, y, 9.5 * s, LABEL, 'left', 800);
  text(ctx, value, x, y + 15 * s, size * s, color, 'left', 800);
}

/** A big number with its unit and a coloured state word beside it. */
function bigReadout(ctx, x, y, s, value, unit, state, stateColor) {
  ctx.font = `800 ${34 * s}px ${FONT}`;
  const w = ctx.measureText(value).width;
  text(ctx, value, x, y, 34 * s, CREAM, 'left', 800);
  text(ctx, unit, x + w + 5 * s, y + 7 * s, 12 * s, LABEL, 'left', 700);
  if (state) {
    ctx.font = `800 ${12 * s}px ${FONT}`;
    const tw = ctx.measureText(state).width + 14 * s;
    const bx = x + w + 5 * s;
    roundRect(ctx, bx, y - 19 * s, tw, 17 * s, 4 * s);
    ctx.fillStyle = stateColor;
    ctx.fill();
    text(ctx, state, bx + tw / 2, y - 10.5 * s, 11 * s, '#151a28', 'center', 800);
  }
}

/** Mission checklist: what this delivery asks, ticked off as you fly it. */
function missionPanel(ctx, x, y, s, session) {
  const { mission, rings, plane } = session;
  const w = 300 * s;
  const delivered = session.state === 'rollout' || session.state === 'delivered';
  const items = [
    [`Thread the envelope rings`, `${rings.passedCount} / ${rings.rings.length}`, rings.passedCount === rings.rings.length],
    ['Land on the pier, gently', delivered ? 'DONE' : rings.next ? 'LATER' : 'NOW', delivered],
    [`Beat par ${mission.parTime} s`, session.time > mission.parTime ? 'OVER' : `${Math.ceil(mission.parTime - session.time)} s left`, delivered && session.time <= mission.parTime],
    ['Keep the paper crisp', `${Math.round(plane.paper * 100)}%`, plane.paper >= 0.5],
  ];
  const h = (34 + items.length * 19 + 6) * s;
  panel(ctx, x, y, w, h);
  header(ctx, x, y, w, s, `MISSION ${mission.number} \u00b7 ${mission.name.toUpperCase()}`, mission.timeOfDay);
  items.forEach(([label, value, done], i) => {
    const ly = y + 42 * s + i * 19 * s;
    const bx = x + 12 * s;
    ctx.strokeStyle = done ? GREEN : 'rgba(255,244,220,0.55)';
    ctx.lineWidth = 1.5 * s;
    ctx.strokeRect(bx, ly - 6 * s, 12 * s, 12 * s);
    if (done) {
      ctx.beginPath();
      ctx.moveTo(bx + 2.5 * s, ly);
      ctx.lineTo(bx + 5.5 * s, ly + 3.5 * s);
      ctx.lineTo(bx + 10 * s, ly - 4 * s);
      ctx.stroke();
    }
    text(ctx, label, bx + 20 * s, ly, 13 * s, done ? GREEN : CREAM, 'left', 700);
    const late = value === 'OVER' || (label.startsWith('Keep') && plane.paper < 0.5);
    text(ctx, value, x + w - 12 * s, ly, 12 * s, done ? GREEN : late ? RED : AMBER, 'right', 800);
  });
  return h;
}

/** What the speed means right now, as a word and a colour. */
function speedState(plane) {
  if (plane.stalled) return ['STALL', RED];
  if (plane.boosting) return ['BOOST', '#8fd3ff'];
  if (plane.braking) return ['BRAKE', AMBER];
  if (plane.speed < FLIGHT.stallSpeed + 2) return ['SLOW', AMBER];
  if (plane.speed > 27) return ['FAST', AMBER];
  if (plane.speed <= LANDING_LIMITS.speed) return ['LANDING SPEED', GREEN];
  return ['GLIDING', GREEN];
}

/** Airspeed panel: big number, state word, a band with the stall and landing zones, and the turn. */
function airspeedPanel(ctx, x, y, s, plane) {
  const w = 300 * s;
  const h = 128 * s;
  const [state, color] = speedState(plane);
  panel(ctx, x, y, w, h, color === RED ? 'rgba(255,107,90,0.8)' : undefined);
  header(ctx, x, y, w, s, 'AIRSPEED', `TRIM ${FLIGHT.trimSpeed}  \u00b7  STALL ${FLIGHT.stallSpeed}`);
  bigReadout(ctx, x + 12 * s, y + 52 * s, s, plane.speed.toFixed(1), 'm/s', state, color);
  // Speed band: stall, slow, landing, gliding and fast zones with a needle.
  const bx = x + 12 * s;
  const bw = w - 24 * s;
  const by = y + 74 * s;
  const max = 36;
  const zones = [[0, FLIGHT.stallSpeed, RED], [FLIGHT.stallSpeed, FLIGHT.stallSpeed + 2, AMBER], [FLIGHT.stallSpeed + 2, LANDING_LIMITS.speed, GREEN], [LANDING_LIMITS.speed, 27, CYAN], [27, max, AMBER]];
  for (const [a, b, c] of zones) {
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(bx + (a / max) * bw, by, ((b - a) / max) * bw, 6 * s);
  }
  ctx.globalAlpha = 1;
  const nx = bx + clamp(plane.speed / max, 0, 1) * bw;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(nx, by - 2 * s);
  ctx.lineTo(nx - 5 * s, by - 9 * s);
  ctx.lineTo(nx + 5 * s, by - 9 * s);
  ctx.fill();
  ctx.fillRect(nx - 1, by - 2 * s, 2, 10 * s);
  const bank = Math.round(Math.abs(plane.roll) / DEG);
  const load = 1 / Math.max(Math.cos(plane.roll), 0.2);
  const turn = (9.8 * Math.tan(plane.roll)) / Math.max(plane.speed, 7) * 0.85 / DEG;
  cell(ctx, x + 12 * s, y + 96 * s, s, 'BANK', `${bank}\u00b0 ${plane.roll > 0.03 ? 'R' : plane.roll < -0.03 ? 'L' : ''}`, bank > 50 ? AMBER : CREAM);
  cell(ctx, x + 84 * s, y + 96 * s, s, 'TURN', `${Math.abs(turn).toFixed(0)}\u00b0/s`);
  cell(ctx, x + 156 * s, y + 96 * s, s, 'LOAD', `${load.toFixed(1)} G`, load > 1.8 ? AMBER : CREAM);
  cell(ctx, x + 228 * s, y + 96 * s, s, 'PITCH', `${(plane.pitch / DEG).toFixed(0)}\u00b0`);
  return h;
}

/** Altitude panel: height, climb, ground clearance and the glide budget to the pier. */
function altitudePanel(ctx, x, y, s, session, agl) {
  const { plane, pier } = session;
  const w = 250 * s;
  const h = 140 * s;
  const climbing = plane.vy > 0.3;
  const state = agl < 6 ? ['LOW', RED] : climbing ? ['CLIMB', GREEN] : plane.vy < -LANDING_LIMITS.descent ? ['STEEP', AMBER] : ['SINK', CYAN];
  panel(ctx, x, y, w, h);
  header(ctx, x, y, w, s, 'ALTITUDE', `${plane.vy >= 0 ? '+' : ''}${plane.vy.toFixed(1)} m/s`, climbing ? GREEN : LABEL);
  bigReadout(ctx, x + 12 * s, y + 52 * s, s, `${Math.max(0, Math.round(plane.pos[1]))}`, 'm', state[0], state[1]);
  // Still-air glide budget: how far this height carries the plane at trim, against the pier.
  const sink = FLIGHT.baseSink * (1 + (1 - plane.paper) * 0.9);
  const ratio = FLIGHT.trimSpeed / sink;
  const range = Math.max(0, plane.pos[1] - pier.deck) * ratio;
  const toPier = Math.hypot(pier.touchdown[0] - plane.pos[0], pier.touchdown[2] - plane.pos[2]);
  const spare = range - toPier;
  cell(ctx, x + 12 * s, y + 76 * s, s, 'ABOVE GROUND', `${Math.max(0, Math.round(agl))} m`, agl < 6 ? RED : CREAM);
  cell(ctx, x + 132 * s, y + 76 * s, s, 'GLIDE RATIO', `${ratio.toFixed(0)} : 1`);
  cell(ctx, x + 12 * s, y + 110 * s, s, 'GLIDE RANGE', range > 1000 ? `${(range / 1000).toFixed(1)} km` : `${Math.round(range)} m`);
  cell(ctx, x + 132 * s, y + 110 * s, s, 'TO PIER', `${spare >= 0 ? '+' : '\u2212'}${Math.round(Math.abs(spare))} m`, spare >= 0 ? GREEN : spare > -200 ? AMBER : RED);
  return h;
}

/** Wind panel: an arrow showing where the breeze blows relative to the nose, and what it does. */
function windPanel(ctx, x, y, s, session) {
  const { plane } = session;
  const w = 250 * s;
  const h = 86 * s;
  const [wx, , wz] = session.wind;
  const speed = Math.hypot(wx, wz);
  panel(ctx, x, y, w, h);
  const gust = session.mission.wind.gust;
  header(ctx, x, y, w, s, 'WIND', gust > 0 ? `GUSTS \u00b1${gust.toFixed(1)}` : 'STEADY');
  // Wind direction in the plane's frame: forward is up on the dial.
  const fx = Math.sin(plane.yaw);
  const fz = -Math.cos(plane.yaw);
  const along = wx * fx + wz * fz;
  const across = wx * -fz + wz * fx;
  const cx = x + 40 * s;
  const cy = y + 56 * s;
  const r = 22 * s;
  ctx.strokeStyle = 'rgba(255,244,220,0.45)';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r - 3 * s);
  ctx.lineTo(cx - 4 * s, cy - r + 4 * s);
  ctx.lineTo(cx + 4 * s, cy - r + 4 * s);
  ctx.fill();
  if (speed > 0.2) {
    const ang = Math.atan2(across, along); // 0 = blowing along the nose (tailwind)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.strokeStyle = CYAN;
    ctx.fillStyle = CYAN;
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.75);
    ctx.lineTo(0, -r * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.8);
    ctx.lineTo(-6 * s, -r * 0.35);
    ctx.lineTo(6 * s, -r * 0.35);
    ctx.fill();
    ctx.restore();
  }
  const kind = speed < 0.8 ? 'CALM' : Math.abs(along) > Math.abs(across) ? (along > 0 ? 'TAILWIND' : 'HEADWIND') : `CROSSWIND ${across > 0 ? 'FROM L' : 'FROM R'}`;
  text(ctx, `${speed.toFixed(1)} m/s`, x + 76 * s, y + 46 * s, 18 * s, CREAM, 'left', 800);
  text(ctx, kind, x + 76 * s, y + 68 * s, 12 * s, kind === 'TAILWIND' || kind === 'CALM' ? GREEN : AMBER, 'left', 800);
  if (session.lift > 0.3) text(ctx, `LIFT +${session.lift.toFixed(1)}`, x + w - 12 * s, y + 68 * s, 12 * s, GREEN, 'right', 800);
  return { h, across, along, speed };
}

/** The "hands off" glide: a dashed amber line to where the plane will be if you let go. */
function handsOffLine(ctx, s, camera, W, H, prediction) {
  if (!prediction || prediction.points.length < 2) return;
  const pts = prediction.points.map((p) => camera.project(p, W, H));
  if (pts.some((p) => !p || p.behind)) return;
  const bad = prediction.impact && prediction.impact.kind !== 'pier';
  const color = bad ? RED : prediction.impact ? GREEN : AMBER;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5 * s;
  ctx.setLineDash([9 * s, 7 * s]);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 3;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);
  const end = pts[pts.length - 1];
  ctx.beginPath();
  ctx.arc(end.x, end.y, 5 * s, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  const label = !prediction.impact
    ? `HANDS OFF \u00b7 ${prediction.seconds} s`
    : prediction.impact.kind === 'pier'
      ? `TOUCHDOWN IN ${prediction.impact.t.toFixed(1)} s`
      : `${prediction.impact.kind === 'sea' ? 'SPLASH' : 'HILLSIDE'} IN ${prediction.impact.t.toFixed(1)} s`;
  ctx.shadowBlur = 0;
  tag(ctx, label, end.x + 10 * s, end.y, s, color, 'left');
  ctx.restore();
}

/** A framed floating label. */
function tag(ctx, label, x, y, s, color, align = 'center') {
  ctx.font = `800 ${12 * s}px ${FONT}`;
  const w = ctx.measureText(label).width + 14 * s;
  const left = align === 'center' ? x - w / 2 : x;
  roundRect(ctx, left, y - 10 * s, w, 20 * s, 4 * s);
  ctx.fillStyle = 'rgba(16,20,34,0.72)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  text(ctx, label, left + w / 2, y, 12 * s, color === AMBER ? CREAM : color, 'center', 800);
}

/** A round, backlit dial: value mapped over a 270 degree sweep, with an optional green arc. */
function dial(ctx, cx, cy, r, s, { label, unit, value, min, max, ticks, green, readout }) {
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  glow.addColorStop(0, 'rgba(60, 64, 80, 0.95)');
  glow.addColorStop(1, FACE);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = BRASS;
  ctx.stroke();
  const a0 = 135 * DEG;
  const sweep = 270 * DEG;
  const angleOf = (v) => a0 + ((clamp(v, min, max) - min) / (max - min)) * sweep;
  if (green) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, angleOf(green[0]), angleOf(green[1]));
    ctx.strokeStyle = 'rgba(127, 224, 138, 0.85)';
    ctx.lineWidth = 5 * s;
    ctx.stroke();
  }
  ctx.strokeStyle = CREAM;
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (i / ticks) * sweep;
    const major = i % 2 === 0;
    ctx.lineWidth = major ? 2 * s : 1 * s;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.68 : 0.74), cy + Math.sin(a) * r * (major ? 0.68 : 0.74));
    ctx.lineTo(cx + Math.cos(a) * r * 0.86, cy + Math.sin(a) * r * 0.86);
    ctx.stroke();
  }
  const a = angleOf(value);
  ctx.strokeStyle = AMBER;
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 8 * s;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.15, cy - Math.sin(a) * r * 0.15);
  ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(cx, cy, 4 * s, 0, Math.PI * 2);
  ctx.fillStyle = BRASS;
  ctx.fill();
  text(ctx, label, cx, cy - r * 0.38, 10 * s, 'rgba(255,244,220,0.75)', 'center', 700);
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 6 * s;
  text(ctx, readout, cx, cy + r * 0.42, 17 * s, AMBER, 'center', 700);
  ctx.shadowBlur = 0;
  text(ctx, unit, cx, cy + r * 0.68, 9 * s, 'rgba(255,244,220,0.6)', 'center', 600);
  ctx.restore();
}

/** Compass card that turns with the plane, with a gold bug on the target bearing. */
function compass(ctx, cx, cy, r, s, heading, bug) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = FACE;
  ctx.fill();
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = BRASS;
  ctx.stroke();
  ctx.translate(cx, cy);
  ctx.rotate(-heading * DEG);
  for (let d = 0; d < 360; d += 15) {
    const a = d * DEG - Math.PI / 2;
    const major = d % 45 === 0;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = major ? 2 * s : 1 * s;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * (major ? 0.7 : 0.78), Math.sin(a) * r * (major ? 0.7 : 0.78));
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  const labels = ['N', 'E', 'S', 'W'];
  labels.forEach((l, i) => {
    const a = i * 90 * DEG - Math.PI / 2;
    text(ctx, l, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, 13 * s, l === 'N' ? RED : CREAM, 'center', 800);
  });
  if (bug != null) {
    const a = bug * DEG - Math.PI / 2;
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
    ctx.lineTo(Math.cos(a - 0.12) * r * 0.72, Math.sin(a - 0.12) * r * 0.72);
    ctx.lineTo(Math.cos(a + 0.12) * r * 0.72, Math.sin(a + 0.12) * r * 0.72);
    ctx.fill();
  }
  ctx.restore();
  // Fixed lubber line and the paper plane silhouette in the middle.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.98);
  ctx.lineTo(cx - 6 * s, cy - r * 0.8);
  ctx.lineTo(cx + 6 * s, cy - r * 0.8);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 12 * s);
  ctx.lineTo(cx + 10 * s, cy + 9 * s);
  ctx.lineTo(cx, cy + 4 * s);
  ctx.lineTo(cx - 10 * s, cy + 9 * s);
  ctx.fill();
  ctx.shadowColor = AMBER;
  ctx.shadowBlur = 6 * s;
  text(ctx, `${String(Math.round(heading) % 360).padStart(3, '0')}\u00b0`, cx, cy + r * 0.42, 15 * s, AMBER, 'center', 700);
  ctx.shadowBlur = 0;
}

function barGauge(ctx, x, y, w, h, s, label, value, color, warnBelow) {
  roundRect(ctx, x, y, w, h, 6 * s);
  ctx.fillStyle = FACE;
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  const fill = clamp(value, 0, 1) * (h - 8 * s);
  const low = value < warnBelow;
  roundRect(ctx, x + 4 * s, y + h - 4 * s - fill, w - 8 * s, fill, 3 * s);
  ctx.fillStyle = low ? RED : color;
  ctx.shadowColor = low ? RED : color;
  ctx.shadowBlur = 8 * s;
  ctx.fill();
  ctx.shadowBlur = 0;
  text(ctx, label, x + w / 2, y + h + 11 * s, 10 * s, CREAM, 'center', 700);
  text(ctx, `${Math.round(value * 100)}%`, x + w / 2, y - 10 * s, 11 * s, low ? RED : CREAM, 'center', 700);
}

function headingTape(ctx, cx, y, w, s, heading, bug) {
  const h = 34 * s;
  panel(ctx, cx - w / 2, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 4, y, w - 8, h);
  ctx.clip();
  const pxPerDeg = w / 120;
  for (let d = Math.floor(heading - 70); d <= heading + 70; d++) {
    if (d % 5 !== 0) continue;
    const x = cx + (d - heading) * pxPerDeg;
    const norm = ((d % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + h - (major ? 10 : 5) * s);
    ctx.stroke();
    if (major) {
      const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] ?? String(norm / 10).padStart(2, '0');
      text(ctx, name, x, y + 12 * s, 13 * s, name === 'N' ? RED : CREAM, 'center', 700);
    }
  }
  if (bug != null) {
    let off = bug - heading;
    off = ((off + 540) % 360) - 180;
    const x = cx + clamp(off, -58, 58) * pxPerDeg;
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(x, y + h - 2);
    ctx.lineTo(x - 7 * s, y + h - 13 * s);
    ctx.lineTo(x + 7 * s, y + h - 13 * s);
    ctx.fill();
  }
  ctx.restore();
  roundRect(ctx, cx - 30 * s, y + h + 3 * s, 60 * s, 22 * s, 5 * s);
  ctx.fillStyle = FACE;
  ctx.fill();
  text(ctx, `HDG ${String(Math.round(heading) % 360).padStart(3, '0')}`, cx, y + h + 14 * s, 13 * s, AMBER, 'center', 700);
}

function targetMarker(ctx, s, camera, W, H, point, label) {
  const p = camera.project(point, W, H);
  if (!p) return;
  const margin = 46 * s;
  const onScreen = !p.behind && p.x > margin && p.x < W - margin && p.y > margin && p.y < H - 190 * s;
  ctx.save();
  ctx.strokeStyle = AMBER;
  ctx.fillStyle = AMBER;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 4;
  if (onScreen) {
    const r = 18 * s;
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + r, p.y);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - r, p.y);
    ctx.closePath();
    ctx.stroke();
    tag(ctx, label, p.x, p.y - r - 16 * s, s, AMBER);
  } else {
    let dx = p.ndc[0];
    let dy = -p.ndc[1];
    if (p.behind) {
      dx = -dx;
      dy = -dy;
      if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) dy = 1;
    }
    const ang = Math.atan2(dy, dx);
    const ex = W / 2 + Math.cos(ang) * (W / 2 - margin);
    const ey = H * 0.42 + Math.sin(ang) * (H * 0.36);
    ctx.translate(ex, ey);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(18 * s, 0);
    ctx.lineTo(-8 * s, -11 * s);
    ctx.lineTo(-8 * s, 11 * s);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-ang);
    tag(ctx, label, 0, 28 * s, s, AMBER);
  }
  ctx.restore();
}

function approachPanel(ctx, x, y, s, a, plane) {
  const w = 300 * s;
  const h = 176 * s;
  const allOk = a.speedOk && a.descentOk && a.alignedOk;
  panel(ctx, x, y, w, h, allOk ? 'rgba(127,224,138,0.8)' : undefined);
  header(ctx, x, y, w, s, 'LANDING APPROACH', `${Math.round(a.distance)} m TO GO`);
  const row = (i, label, value, ok, frac) => {
    const ry = y + 44 * s + i * 30 * s;
    text(ctx, label, x + 14 * s, ry, 12 * s, 'rgba(255,244,220,0.8)', 'left', 700);
    text(ctx, value, x + w - 14 * s, ry, 14 * s, ok ? GREEN : AMBER, 'right', 800);
    if (frac != null) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 14 * s, ry + 10 * s, w - 28 * s, 4 * s);
      ctx.fillStyle = ok ? GREEN : AMBER;
      ctx.fillRect(x + 14 * s, ry + 10 * s, (w - 28 * s) * clamp(frac, 0, 1), 4 * s);
    }
  };
  row(0, 'SPEED', `${plane.speed.toFixed(1)} / ${LANDING_LIMITS.speed}`, a.speedOk, plane.speed / 30);
  row(1, 'SINK RATE', `${a.descent.toFixed(1)} / ${LANDING_LIMITS.descent}`, a.descentOk, a.descent / 9);
  const side = a.lateral > 1.5 ? 'right' : a.lateral < -1.5 ? 'left' : 'centred';
  row(2, 'LINE-UP', `${side} ${Math.round(Math.abs(a.headingError) / DEG)}\u00b0`, a.alignedOk, null);
  const glide = a.glideError > 6 ? 'HIGH' : a.glideError < -6 ? 'LOW' : 'ON PATH';
  row(3, 'GLIDE PATH', glide, glide === 'ON PATH', null);
  roundRect(ctx, x + 14 * s, y + h - 34 * s, w - 28 * s, 24 * s, 6 * s);
  ctx.fillStyle = allOk ? 'rgba(127,224,138,0.9)' : 'rgba(255,207,110,0.9)';
  ctx.fill();
  const verdict = allOk ? 'CLEAR TO LAND' : !a.speedOk ? 'TOO FAST - BRAKE' : !a.descentOk ? 'TOO STEEP - FLARE' : 'LINE UP WITH PIER';
  text(ctx, verdict, x + w / 2, y + h - 22 * s, 13 * s, '#1b2030', 'center', 800);
}

function controlsCard(ctx, x, y, s, inverted) {
  const lines = [
    ['W / S', inverted ? 'dive / climb (inverted)' : 'climb / dive'],
    ['A / D', 'bank left / right'],
    ['Shift', 'boost (uses breeze)'],
    ['Space', 'air brake'],
    ['Mouse', 'drag to steer, right = boost'],
    ['P  R  M', 'pause  restart  mute'],
  ];
  const w = 228 * s;
  const h = (lines.length * 18 + 14) * s;
  panel(ctx, x, y, w, h);
  lines.forEach(([k, v], i) => {
    const ly = y + 16 * s + i * 18 * s;
    text(ctx, k, x + 12 * s, ly, 12 * s, AMBER, 'left', 800);
    text(ctx, v, x + 74 * s, ly, 12 * s, CREAM, 'left', 600);
  });
}

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');

  /** Sizes the canvas to the page, clears it and returns its size and the HUD scale. */
  function prepare() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    return { W, H, s: clamp(Math.min(H / 720, W / 1180), 0.7, 1.6) };
  }

  return {
    draw(session, camera, controls, options = {}) {
      const { W, H, s } = prepare();
      if (options.hidden) return;
      const { plane, mission, rings } = session;

      // Target: next ring, then the pier's touchdown mark.
      const next = rings.next;
      const targetPoint = next ? next.center : session.pier.touchdown;
      const targetDist = Math.hypot(targetPoint[0] - plane.pos[0], targetPoint[1] - plane.pos[1], targetPoint[2] - plane.pos[2]);
      const bug = headingDegrees(yawTowards(plane.pos, targetPoint));
      const heading = headingDegrees(plane.yaw);

      // Where the target sits on screen: a panel in front of it fades, and its label is drawn last.
      const showTarget = session.state === 'flying' || session.state === 'ready';
      const tp = showTarget ? camera.project(targetPoint, W, H) : null;
      const covers = (x, y, w, h) => !!tp && !tp.behind && tp.x > x - 24 * s && tp.x < x + w + 24 * s && tp.y > y - 24 * s && tp.y < y + h + 24 * s;
      const FADED = 0.28;

      headingTape(ctx, W / 2, 14 * s, 420 * s, s, heading, bug);

      // Left column: mission checklist, airspeed, and the landing approach on final.
      const lx = 16 * s;
      let ly = 14 * s;
      const onFinal = session.approach?.active && !next && session.state === 'flying';
      ctx.globalAlpha = covers(lx, ly, 300 * s, (onFinal ? 450 : 268) * s) ? FADED : 1;
      ly += missionPanel(ctx, lx, ly, s, session) + 10 * s;
      ly += airspeedPanel(ctx, lx, ly, s, plane) + 10 * s;
      if (session.approach?.active && !next && session.state === 'flying') approachPanel(ctx, lx, ly, s, session.approach, plane);

      // Right column: score and clock, altitude with the glide budget, wind.
      const rw = 250 * s;
      const rx = W - rw - 16 * s;
      let ry = 14 * s;
      ctx.globalAlpha = covers(rx, ry, rw, 330 * s) ? FADED : 1;
      panel(ctx, rx, ry, rw, 78 * s);
      const late = session.time > mission.parTime;
      header(ctx, rx, ry, rw, s, 'DELIVERY', `PAR ${mission.parTime} s`, late ? RED : LABEL);
      cell(ctx, rx + 12 * s, ry + 38 * s, s, 'SCORE', String(session.ringPoints), AMBER, 20);
      cell(ctx, rx + 96 * s, ry + 38 * s, s, 'TIME', `${session.time.toFixed(1)} s`, late ? RED : CREAM, 20);
      cell(ctx, rx + 180 * s, ry + 38 * s, s, 'RINGS', `${rings.passedCount}/${rings.rings.length}`, CREAM, 20);
      ry += 88 * s;
      ry += altitudePanel(ctx, rx, ry, s, session, options.agl ?? plane.pos[1]) + 10 * s;
      const wind = windPanel(ctx, rx, ry, s, session);
      ctx.globalAlpha = 1;

      handsOffLine(ctx, s, camera, W, H, session.state === 'flying' ? options.prediction : null);

      // Instrument panel, bottom centre.
      const pw = 640 * s;
      const ph = 150 * s;
      const px = W / 2 - pw / 2;
      const py = H - ph - 12 * s;
      ctx.globalAlpha = covers(px, py, pw, ph) ? FADED : 1;
      panel(ctx, px, py, pw, ph);
      const r = 56 * s;
      const gy = py + ph / 2 + 2 * s;
      dial(ctx, px + 78 * s, gy, r, s, {
        label: 'AIRSPEED', unit: 'm/s', value: plane.speed, min: 0, max: 40, ticks: 16, green: [8, LANDING_LIMITS.speed], readout: plane.speed.toFixed(1),
      });
      dial(ctx, px + 210 * s, gy, r, s, {
        label: 'ALTITUDE', unit: 'm above sea', value: plane.pos[1] % 100, min: 0, max: 100, ticks: 20, readout: `${Math.max(0, Math.round(plane.pos[1]))}`,
      });
      dial(ctx, px + 342 * s, gy, r, s, {
        label: 'VERT SPEED', unit: 'm/s', value: plane.vy, min: -10, max: 10, ticks: 10, green: [-LANDING_LIMITS.descent, 10], readout: `${plane.vy >= 0 ? '+' : ''}${plane.vy.toFixed(1)}`,
      });
      compass(ctx, px + 474 * s, gy, r, s, heading, bug);
      barGauge(ctx, px + 556 * s, py + 26 * s, 30 * s, ph - 58 * s, s, 'BREEZE', plane.boost, '#8fd3ff', 0.15);
      barGauge(ctx, px + 598 * s, py + 26 * s, 30 * s, ph - 58 * s, s, 'PAPER', plane.paper, '#f6efe0', 0.35);
      ctx.globalAlpha = 1;

      if (showTarget) targetMarker(ctx, s, camera, W, H, targetPoint, next ? `RING ${next.index + 1}  ${Math.round(targetDist)} m` : `PIER  ${Math.round(targetDist)} m`);

      // Advice strip over the panel: what the air is doing to you, and the correction for it.
      let advice = null;
      if (session.state === 'flying') {
        const cross = Math.abs(wind.across);
        if (plane.stalled) advice = 'Too slow to fly: lower the nose to gain speed';
        else if (cross > 1.5) advice = `Crosswind ${cross.toFixed(1)} m/s from the ${wind.across > 0 ? 'left' : 'right'}: aim ${Math.round(Math.asin(clamp(cross / Math.max(plane.speed, 1), 0, 1)) / DEG)}\u00b0 ${wind.across > 0 ? 'left' : 'right'} of the target`;
        else if (session.inThermal) advice = 'Rising air: circle inside the thermal to climb';
        else if (options.prediction?.impact && options.prediction.impact.kind !== 'pier') advice = 'Hands off, this glide ends short: climb, boost or find a thermal';
      }
      if (advice) {
        ctx.font = `700 ${13 * s}px ${FONT}`;
        const aw = ctx.measureText(advice).width + 28 * s;
        roundRect(ctx, W / 2 - aw / 2, py - 32 * s, aw, 24 * s, 6 * s);
        ctx.fillStyle = 'rgba(16,20,34,0.7)';
        ctx.fill();
        ctx.fillStyle = CYAN;
        ctx.fillRect(W / 2 - aw / 2, py - 32 * s, 4 * s, 24 * s);
        text(ctx, advice, W / 2, py - 20 * s, 13 * s, CYAN, 'center', 700);
      }
      const warnBase = py - (advice ? 52 : 24) * s;

      // Warnings.
      const warn = [];
      if (session.state === 'flying') {
        if (plane.stalled) warn.push(['STALL - NOSE DOWN', RED]);
        if (session.sprayWarning) warn.push(['SEA SPRAY - PULL UP', RED]);
        if (session.inThermal) warn.push(['THERMAL \u2191 RISING AIR', GREEN]);
        if (plane.boosting) warn.push(['BOOST', '#8fd3ff']);
        if (plane.paper < 0.35) warn.push(['PAPER SOGGY', AMBER]);
      }
      warn.forEach(([w, c], i) => {
        const blink = c === RED ? 0.55 + 0.45 * Math.sin(session.clock * 10) : 1;
        ctx.globalAlpha = blink;
        text(ctx, w, W / 2, warnBase - i * 26 * s, 20 * s, c, 'center', 800);
        ctx.globalAlpha = 1;
      });

      // Messages.
      session.messages.forEach((m, i) => {
        const alpha = clamp((m.ttl - m.age) / 0.5, 0, 1);
        ctx.globalAlpha = alpha;
        const color = m.tone === 'good' ? '#fff1b8' : m.tone === 'bad' ? '#ffb3a8' : m.tone === 'warn' ? AMBER : CREAM;
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 6;
        text(ctx, m.text, W / 2, H * 0.22 + i * 30 * s, 22 * s, color, 'center', 800);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      });

      if (session.state === 'ready' && !options.demo) {
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 8;
        text(ctx, 'Press SPACE or click to launch', W / 2, H * 0.4, 30 * s, CREAM, 'center', 800);
        text(ctx, mission.brief, W / 2, H * 0.4 + 38 * s, 16 * s, '#ffe9c4', 'center', 600);
        ctx.shadowBlur = 0;
      }

      if (!options.demo) controlsCard(ctx, 16 * s, H - 134 * s - 12 * s, s, controls.inverted);

      if (controls.stick.active) {
        ctx.strokeStyle = 'rgba(255,244,220,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(controls.stick.ox, controls.stick.oy, 110, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = AMBER;
        ctx.beginPath();
        const dx = clamp(controls.stick.x - controls.stick.ox, -110, 110);
        const dy = clamp(controls.stick.y - controls.stick.oy, -110, 110);
        ctx.arc(controls.stick.ox + dx, controls.stick.oy + dy, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    },

    /** The crash replay overlay: verdict, cause chain, black box, path ribbon and timeline. */
    drawReplay(session, replay, camera) {
      const { W, H, s } = prepare();
      const p = replay.pose();
      const final = replay.playhead >= replay.window;

      // The flown path as a cyan ribbon, wide near the camera and fading with age.
      const trail = replay.trail();
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const a = camera.project(trail[i - 1].pos, W, H);
        const b = camera.project(trail[i].pos, W, H);
        if (!a || !b || a.behind || b.behind) continue;
        const dist = Math.hypot(trail[i].pos[0] - camera.position[0], trail[i].pos[1] - camera.position[1], trail[i].pos[2] - camera.position[2]);
        ctx.globalAlpha = clamp(1 - trail[i].age / 6, 0.15, 0.9);
        ctx.strokeStyle = CYAN;
        ctx.lineWidth = clamp(200 / dist, 2, 10) * s;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();

      // Replay tag, top left.
      panel(ctx, 16 * s, 14 * s, 270 * s, 50 * s);
      ctx.fillStyle = RED;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(session.clock * 6 + replay.playhead * 8);
      ctx.beginPath();
      ctx.arc(34 * s, 39 * s, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      text(ctx, 'REPLAY', 48 * s, 32 * s, 15 * s, CREAM, 'left', 800);
      text(ctx, `LAST ${replay.window.toFixed(0)} s · ${replay.slow}× SPEED`, 48 * s, 50 * s, 11 * s, LABEL, 'left', 800);
      text(ctx, `MISSION ${session.mission.number}`, 272 * s, 32 * s, 11 * s, AMBER, 'right', 800);

      // Verdict, top centre: what happened in white, what it cost in red.
      const [what, cost] = replayTitle(session);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 10;
      text(ctx, what, W / 2, 46 * s, 36 * s, CREAM, 'center', 900);
      text(ctx, `— ${cost} —`, W / 2, 88 * s, 26 * s, RED, 'center', 900);
      ctx.restore();

      // The chain of events, as numbered chips.
      const chain = causeChain(session);
      const chipY = H - 124 * s;
      text(ctx, 'WHAT HAPPENED', W / 2, chipY - 26 * s, 12 * s, AMBER, 'center', 800);
      ctx.font = `800 ${13 * s}px ${FONT}`;
      const chips = chain.map((e, i) => `${i + 1}  ${e.text.toUpperCase()}  ${e.t.toFixed(1)}s`);
      const widths = chips.map((c) => ctx.measureText(c).width + 22 * s);
      const arrow = 22 * s;
      let cx = W / 2 - (widths.reduce((a, b) => a + b, 0) + arrow * (chips.length - 1)) / 2;
      chips.forEach((c, i) => {
        const bad = chain[i].kind === 'crash';
        roundRect(ctx, cx, chipY - 13 * s, widths[i], 26 * s, 13 * s);
        ctx.fillStyle = bad ? 'rgba(200,60,48,0.92)' : 'rgba(16,20,34,0.78)';
        ctx.fill();
        ctx.strokeStyle = bad ? RED : 'rgba(255,207,110,0.6)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        text(ctx, c, cx + widths[i] / 2, chipY, 13 * s, CREAM, 'center', 800);
        cx += widths[i];
        if (i < chips.length - 1) text(ctx, '→', cx + arrow / 2, chipY, 16 * s, AMBER, 'center', 800);
        cx += arrow;
      });

      // Black box, top right: the recorded numbers at the playhead, red past a limit.
      const bw = 230 * s;
      const bx = W - bw - 16 * s;
      const sink = Math.max(0, -p.vy);
      const nearPier = session.crash?.kind === 'pier';
      const rows = [
        ['AIRSPEED', `${p.speed.toFixed(1)} m/s`, (nearPier && p.speed > LANDING_LIMITS.speed) || p.speed < FLIGHT.stallSpeed],
        ['SINK RATE', `${sink.toFixed(1)} m/s`, sink > LANDING_LIMITS.descent],
        ['BANK', `${Math.round(Math.abs(p.roll) / DEG)}°`, Math.abs(p.roll) > 50 * DEG],
        ['PITCH', `${Math.round(p.pitch / DEG)}°`, p.pitch < -30 * DEG],
        ['HEIGHT', `${Math.max(0, p.pos[1]).toFixed(1)} m`, p.pos[1] < 3],
        ['PAPER', `${Math.round(p.paper * 100)}%`, p.paper < 0.35],
      ];
      const bh = (40 + rows.length * 26) * s;
      panel(ctx, bx, 14 * s, bw, bh, 'rgba(255,107,90,0.7)');
      header(ctx, bx, 14 * s, bw, s, 'BLACK BOX', `T ${(p.t).toFixed(1)} s`);
      rows.forEach(([label, value, bad], i) => {
        const y = 14 * s + 50 * s + i * 26 * s;
        text(ctx, label, bx + 12 * s, y, 11 * s, LABEL, 'left', 800);
        text(ctx, value, bx + bw - 12 * s, y, 17 * s, bad ? RED : CREAM, 'right', 800);
      });

      // Timeline, bottom: the replayed window with the logged events and the playhead.
      const tw = Math.min(760 * s, W - 80 * s);
      const tx = W / 2 - tw / 2;
      const ty = H - 64 * s;
      panel(ctx, tx - 16 * s, ty - 26 * s, tw + 32 * s, 66 * s);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(tx, ty, tw, 6 * s);
      const f = replay.playhead / replay.window;
      ctx.fillStyle = CYAN;
      ctx.fillRect(tx, ty, tw * f, 6 * s);
      const tStart = p.t - replay.playhead;
      for (const e of session.recorder.log) {
        if (e.t < tStart) continue;
        const ex = tx + ((e.t - tStart) / replay.window) * tw;
        ctx.fillStyle = e.kind === 'crash' ? RED : e.kind === 'ring' ? AMBER : e.kind === 'gull' ? RED : CREAM;
        ctx.fillRect(ex - 2 * s, ty - 6 * s, 4 * s, 18 * s);
      }
      ctx.fillStyle = CREAM;
      ctx.beginPath();
      ctx.arc(tx + tw * f, ty + 3 * s, 7 * s, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, `−${replay.window.toFixed(0)} s`, tx, ty - 13 * s, 11 * s, LABEL, 'left', 800);
      text(ctx, 'IMPACT', tx + tw, ty - 13 * s, 11 * s, RED, 'right', 800);
      text(ctx, `−${(replay.window - replay.playhead).toFixed(1)} s`, tx + tw * f, ty - 13 * s, 12 * s, CYAN, 'center', 800);
      text(ctx, final ? 'SPACE  delivery receipt     R  fly again' : 'SPACE  skip     R  fly again', W / 2, ty + 24 * s, 12 * s, CREAM, 'center', 700);
    },
  };
}
