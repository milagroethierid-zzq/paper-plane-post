// Paper Plane Post: boots the renderer, loads missions, runs the fixed-step game loop and
// switches between the title demo, play, pause and the delivery report. A ?shot= scene
// flies the autopilot to a set moment for the screenshots.

import { createRenderer } from './renderer.js';
import { createHeightField, buildTerrain } from './terrain.js';
import { buildWorld } from './world.js';
import { buildPaperPlaneMesh } from './paperPlane.js';
import { createRingCourse } from './envelopeRings.js';
import { createGullFlocks } from './gulls.js';
import { createEffects } from './effects.js';
import { createChaseCamera } from './chaseCamera.js';
import { createControls } from './controls.js';
import { createHud } from './hud.js';
import { createSoundboard } from './soundboard.js';
import { createMenus } from './menus.js';
import { createFlightSession } from './flightSession.js';
import { createAutopilot } from './autopilot.js';
import { missionByNumber, MISSIONS } from './missions.js';
import { recordResult } from './scoring.js';
import { applyPaperGrain } from './paperGrain.js';
import { m4 } from './math3d.js';
import { SHOT_SCENES } from './shotScenes.js';

const STEP = 1 / 60;
const IDENTITY = m4.identity();

const stage = document.getElementById('stage');
const worldCanvas = document.getElementById('world');
const hudCanvas = document.getElementById('hud');
applyPaperGrain(document.getElementById('paper-grain'));

let renderer;
try {
  renderer = createRenderer(worldCanvas);
} catch (err) {
  const box = document.getElementById('error');
  box.hidden = false;
  box.textContent = err.message;
  throw err;
}

const ocean = renderer.createOceanGrid(96, 42);
const planeMesh = buildPaperPlaneMesh(renderer);
const controls = createControls(stage);
const hud = createHud(hudCanvas);
const sound = createSoundboard();
const camera = createChaseCamera();
const autopilot = createAutopilot();
const params = new URLSearchParams(location.search);

const staticCache = new Map();
let level = null;
let session = null;
let mode = 'title'; // title, play, paused, report
let reportTimer = 0;
let clock = 0;

/** Builds (once per mission) the terrain and props, and fresh rings, gulls and effects. */
function loadLevel(number) {
  const mission = missionByNumber(number);
  let statics = staticCache.get(mission.id);
  if (!statics) {
    const heightAt = createHeightField(mission);
    const terrain = buildTerrain(renderer, mission, heightAt);
    const world = buildWorld(renderer, mission, heightAt);
    statics = { heightAt, terrain, world };
    staticCache.set(mission.id, statics);
  }
  level = {
    mission,
    heightAt: statics.heightAt,
    terrain: statics.terrain,
    world: statics.world,
    pier: statics.world.pier,
    launchPos: statics.world.launchPos,
    rings: createRingCourse(renderer, mission, statics.world.launchPos),
    gulls: createGullFlocks(renderer, mission),
    effects: createEffects(mission),
  };
  session = createFlightSession(mission, level);
  autopilot.reset();
  camera.snap(session.plane, level.heightAt);
  return session;
}

const menus = createMenus(document.getElementById('menus'), {
  start: (n) => startMission(n),
  resume: () => resume(),
  restart: () => startMission(level.mission.number),
  next: () => startMission(level.mission.number + 1),
  menu: () => toTitle(),
});

function startMission(n) {
  sound.play('click');
  loadLevel(n);
  controls.clear();
  menus.hide();
  mode = 'play';
  reportTimer = 0;
}

function toTitle() {
  loadLevel(1);
  session.launch();
  mode = 'title';
  menus.title();
}

function pause() {
  if (mode !== 'play') return;
  mode = 'paused';
  menus.pause(level.mission);
}

function resume() {
  if (mode !== 'paused') return;
  mode = 'play';
  menus.hide();
  controls.clear();
}

function handlePresses() {
  for (const key of controls.takePresses()) {
    sound.unlock();
    if (key === 'KeyM') sound.toggleMute();
    if (key === 'KeyI') controls.toggleInvert();
    if (mode === 'title') {
      const n = { Digit1: 1, Digit2: 2, Digit3: 3, Numpad1: 1, Numpad2: 2, Numpad3: 3, Enter: 1 }[key];
      if (n) startMission(n);
    } else if (mode === 'play') {
      if ((key === 'Space' || key === 'MouseLeft') && session.state === 'ready') session.launch();
      else if (key === 'KeyP' || key === 'Escape') pause();
      else if (key === 'KeyR') startMission(level.mission.number);
    } else if (mode === 'paused') {
      if (key === 'KeyP') resume();
      else if (key === 'KeyR') startMission(level.mission.number);
      else if (key === 'Escape') toTitle();
    } else if (mode === 'report') {
      if (key === 'KeyR') startMission(level.mission.number);
      else if (key === 'Enter' && session.result?.delivered && level.mission.number < MISSIONS.length) startMission(level.mission.number + 1);
      else if (key === 'Escape') toTitle();
    }
  }
}

/** One fixed simulation step of the whole game. */
function stepGame(dt, useAutopilot) {
  const input = useAutopilot ? autopilot.decide(session, level.heightAt) : controls.read();
  session.step(dt, input);
  for (const e of session.events.splice(0)) sound.play(e);
  level.effects.update(dt);
  if (session.state === 'flying') level.effects.recordWingtips(session.plane);
  camera.update(session.plane, dt, level.heightAt);
  clock += dt;
}

// ?perf=1 times each layer (finishing the GPU work after each) and keeps averages in __ppp.perf.
const perf = params.has('perf') ? {} : null;
function timed(name, fn) {
  if (!perf) return fn();
  const t = performance.now();
  fn();
  renderer.gl.finish();
  perf[name] = (perf[name] ?? 0) * 0.9 + (performance.now() - t) * 0.1;
}

function render(hudOptions = {}) {
  const scene = level.mission.sky;
  const plane = session.plane;
  timed('begin+sky', () => {
    renderer.begin(camera, scene);
    renderer.drawSky(scene);
  });
  renderer.setCulling(false);
  timed('terrain', () => renderer.drawMesh(level.terrain.mesh, IDENTITY, scene));
  timed('props', () => {
    renderer.drawMesh(level.world.propsMesh, IDENTITY, scene);
    renderer.drawMesh(level.world.glowMesh, IDENTITY, scene, { emissive: 1 });
  });
  timed('ocean', () => renderer.drawOcean(ocean, level.terrain.depth, scene, clock));
  timed('clouds', () => renderer.drawMesh(level.world.cloudMesh, IDENTITY, scene, { emissive: 0.5 }));
  timed('actors', () => {
    level.gulls.draw(renderer, scene);
    renderer.drawMesh(planeMesh, m4.fromYawPitchRoll(plane.pos, plane.yaw, plane.pitch, plane.roll, 1.5), scene, { emissive: 0.32 });
    level.rings.draw(renderer, scene, clock);
  });
  timed('effects', () => level.effects.draw(renderer, scene, plane, session.state === 'flying'));
  timed('hud', () => hud.draw(session, camera, controls, hudOptions));
}

// ?timescale=0.3 runs the game in slow motion (for automated play on very slow software renderers).
const timeScale = Math.min(1, Math.max(0.05, Number(params.get('timescale')) || 1));
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, ((now - last) / 1000) * timeScale);
  last = now;
  handlePresses();
  if (mode === 'play' || mode === 'title' || mode === 'report') {
    acc += dt;
    while (acc >= STEP) {
      stepGame(STEP, mode === 'title');
      acc -= STEP;
    }
  } else {
    acc = 0;
  }
  if (mode === 'title' && session.result) {
    loadLevel(1 + (Math.floor(clock / 60) % MISSIONS.length));
    session.launch();
  }
  if (mode === 'play' && session.result) {
    reportTimer += dt;
    if (reportTimer > 1.0) {
      mode = 'report';
      menus.report(level.mission, session, recordResult(level.mission.id, session.result));
    }
  }
  sound.update(dt, session.plane.speed, session.state === 'flying');
  render({ demo: mode === 'title', hidden: mode === 'title' });
  requestAnimationFrame(frame);
}

// Test and screenshot hooks: a read-only snapshot of the flight, and mission start.
window.__ppp = {
  snapshot() {
    const p = session.plane;
    return {
      mode,
      state: session.state,
      mission: level.mission.number,
      pos: p.pos.map((v) => +v.toFixed(2)),
      heading: +((p.yaw * 180) / Math.PI).toFixed(1),
      pitch: +((p.pitch * 180) / Math.PI).toFixed(1),
      speed: +p.speed.toFixed(2),
      vy: +p.vy.toFixed(2),
      boost: +p.boost.toFixed(2),
      paper: +p.paper.toFixed(2),
      nextRing: session.rings.nextIndex,
      ringsPassed: session.rings.passedCount,
      time: +session.time.toFixed(2),
      approach: session.approach,
      pier: { touchdown: session.pier.touchdown, yaw: session.pier.yaw, deck: session.pier.deck, length: session.pier.length },
      nextTarget: session.rings.next ? session.rings.next.center : null,
      crash: session.crash?.reason ?? null,
      landing: session.landing,
      result: session.result,
      menuOpen: menus.open,
    };
  },
  start: (n) => startMission(n),
  perf: () => perf,
};

const shot = params.get('shot');
if (shot && SHOT_SCENES[shot]) {
  document.body.classList.add('shot');
  const scene = SHOT_SCENES[shot];
  loadLevel(scene.mission);
  mode = 'shot';
  session.launch();
  session.messages.length = 0;
  let steps = 0;
  while (steps < 60 * 240 && !scene.until(session, level)) {
    stepGame(STEP, true);
    steps++;
  }
  for (let i = 0; i < (scene.extraSteps ?? 0); i++) stepGame(STEP, true);
  if (scene.keepMessages === false) session.messages.length = 0;
  camera.snap(session.plane, level.heightAt);
  for (let i = 0; i < 30; i++) camera.update(session.plane, STEP, level.heightAt);
  render({ demo: !!scene.demoHud });
  window.__shotReady = { steps, state: session.state };
} else {
  const start = Number(params.get('mission'));
  if (start >= 1 && start <= MISSIONS.length) startMission(start);
  else toTitle();
  requestAnimationFrame(frame);
}
