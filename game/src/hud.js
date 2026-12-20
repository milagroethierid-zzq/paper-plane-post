// The heads-up display, drawn on a 2D canvas over the 3D view: a lit instrument panel
// (airspeed, altimeter, vertical speed, compass, breeze and paper gauges), the heading
// tape, the target marker, the landing approach panel, warnings and the controls card.

import { DEG, clamp, headingDegrees, yawTowards } from './math3d.js';
import { LANDING_LIMITS } from './landing.js';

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

function panel(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(16, 20, 34, 0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 230, 180, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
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
    text(ctx, label, p.x, p.y - r - 12 * s, 14 * s, CREAM, 'center', 700);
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
    text(ctx, label, 0, 24 * s, 13 * s, CREAM, 'center', 700);
  }
  ctx.restore();
}

function approachPanel(ctx, x, y, s, a, plane) {
  const w = 230 * s;
  const h = 176 * s;
  panel(ctx, x, y, w, h);
  const allOk = a.speedOk && a.descentOk && a.alignedOk;
  text(ctx, 'LANDING APPROACH', x + 14 * s, y + 18 * s, 13 * s, CREAM, 'left', 800);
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

  return {
    draw(session, camera, controls, options = {}) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (options.hidden) return;
      const s = clamp(Math.min(H / 720, W / 1180), 0.7, 1.6);
      const { plane, mission, rings } = session;

      // Target: next ring, then the pier's touchdown mark.
      const next = rings.next;
      const targetPoint = next ? next.center : session.pier.touchdown;
      const targetDist = Math.hypot(targetPoint[0] - plane.pos[0], targetPoint[1] - plane.pos[1], targetPoint[2] - plane.pos[2]);
      const bug = headingDegrees(yawTowards(plane.pos, targetPoint));
      const heading = headingDegrees(plane.yaw);

      if (session.state === 'flying' || session.state === 'ready') {
        targetMarker(ctx, s, camera, W, H, targetPoint, next ? `RING ${next.index + 1}  ${Math.round(targetDist)} m` : `PIER  ${Math.round(targetDist)} m`);
      }

      headingTape(ctx, W / 2, 14 * s, 420 * s, s, heading, bug);

      // Mission card, top left.
      panel(ctx, 16 * s, 14 * s, 300 * s, 78 * s);
      text(ctx, `MISSION ${mission.number}  \u00b7  ${mission.name.toUpperCase()}`, 30 * s, 33 * s, 14 * s, AMBER, 'left', 800);
      const objective = next ? `Envelope rings ${rings.passedCount} / ${rings.rings.length}` : session.state === 'rollout' || session.state === 'delivered' ? 'Delivered to the mailbox!' : 'Land on the pier';
      text(ctx, objective, 30 * s, 56 * s, 16 * s, CREAM, 'left', 700);
      text(ctx, mission.goal, 30 * s, 77 * s, 12 * s, 'rgba(255,244,220,0.7)', 'left', 600);

      // Score and clock, top right.
      panel(ctx, W - 206 * s, 14 * s, 190 * s, 78 * s);
      text(ctx, 'SCORE', W - 192 * s, 33 * s, 12 * s, 'rgba(255,244,220,0.75)', 'left', 700);
      text(ctx, String(session.ringPoints), W - 30 * s, 33 * s, 18 * s, AMBER, 'right', 800);
      text(ctx, 'TIME', W - 192 * s, 60 * s, 12 * s, 'rgba(255,244,220,0.75)', 'left', 700);
      const late = session.time > mission.parTime;
      text(ctx, `${session.time.toFixed(1)} s`, W - 30 * s, 60 * s, 18 * s, late ? RED : CREAM, 'right', 800);
      text(ctx, `par ${mission.parTime} s`, W - 30 * s, 80 * s, 11 * s, 'rgba(255,244,220,0.6)', 'right', 600);

      // Instrument panel, bottom centre.
      const pw = 640 * s;
      const ph = 150 * s;
      const px = W / 2 - pw / 2;
      const py = H - ph - 12 * s;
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

      // Landing approach panel.
      if (session.approach?.active && !next && session.state === 'flying') approachPanel(ctx, W - 250 * s, H * 0.3, s, session.approach, plane);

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
        text(ctx, w, W / 2, py - 24 * s - i * 26 * s, 20 * s, c, 'center', 800);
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
  };
}
