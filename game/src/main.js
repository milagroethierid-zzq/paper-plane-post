// Paper Plane Post: boots the renderer, loads missions, runs the fixed-step game loop and
// switches between the title demo, play, pause and the delivery report. A ?shot= scene
// flies the autopilot to a set moment for the screenshots.

// The flight first: the session and its recorder, the HUD, the receipt and the menus; then the
// world and the renderer; then sound and the tools. (The dossier lists sources in this order.)
import { createFlightSession } from './flightSession.js';
import { predictGlide } from './glidePredictor.js';
import { createHud } from './hud.js';
import { missionByNumber, MISSIONS } from './missions.js';
import { recordResult, scoreDelivery } from './scoring.js';
import { createCrashReplay } from './crashReplay.js';
import { createMenus } from './menus.js';
import { logFlight } from './logbook.js';
import { createControls } from './controls.js';
import { createRouteBeacons } from './routeBeacons.js';
import { createChaseCamera } from './chaseCamera.js';
import { createRingCourse } from './envelopeRings.js';
import { createGullFlocks } from './gulls.js';
import { createEffects } from './effects.js';
import { buildPaperPlaneMesh } from './paperPlane.js';
import { createHeightField, buildTerrain } from './terrain.js';
import { buildWorld } from './world.js';
import { createRenderer } from './renderer.js';
import { createPaperCrane } from './paperCrane.js';
import { m4 } from './math3d.js';
import { createSoundboard } from './soundboard.js';
import { createAutopilot } from './autopilot.js';
import { applyPaperGrain } from './paperGrain.js';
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
const route = createRouteBeacons();
const crane = createPaperCrane(renderer);
const params = new URLSearchParams(location.search);

const staticCache = new Map();
let level = null;
let session = null;
let mode = 'title'; // title, play, paused, replay, report
let reportTimer = 0;
let replay = null;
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
  replay = null;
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
    if (mode === 'title' && menus.page !== 'title') {
      // Codex and logbook pages over the title demo.
      if (key === 'Escape' || key === 'Backspace') menus.title();
      else if (key === 'ArrowRight' || key === 'KeyD') menus.codexStep(1);
      else if (key === 'ArrowLeft' || key === 'KeyA') menus.codexStep(-1);
      else if (key === 'KeyC') menus.codex();
      else if (key === 'KeyL') menus.logbook();
    } else if (mode === 'title') {
      const n = { Digit1: 1, Digit2: 2, Digit3: 3, Numpad1: 1, Numpad2: 2, Numpad3: 3, Enter: 1 }[key];
      if (n) startMission(n);
      else if (key === 'KeyC') menus.codex();
      else if (key === 'KeyL') menus.logbook();
    } else if (mode === 'play') {
      if ((key === 'Space' || key === 'MouseLeft') && session.state === 'ready') session.launch();
      else if (key === 'KeyP' || key === 'Escape') pause();
      else if (key === 'KeyR') startMission(level.mission.number);
    } else if (mode === 'paused') {
      if (key === 'KeyP') resume();
      else if (key === 'KeyR') startMission(level.mission.number);
      else if (key === 'Escape') toTitle();
    } else if (mode === 'replay') {
      if (key === 'Space' || key === 'Enter' || key === 'MouseLeft') replay.finish();
      else if (key === 'KeyR') startMission(level.mission.number);
      else if (key === 'Escape') toTitle();
    } else if (mode === 'report') {
      if (key === 'KeyR') startMission(level.mission.number);
      else if (key === 'Enter' && session.result?.delivered && level.mission.number < MISSIONS.length) startMission(level.mission.number + 1);
      else if (key === 'Escape') toTitle();
    }
  }
}

/** One fixed simulation step of the whole game; `script` overrides the pilot (screenshot scenes). */
function stepGame(dt, useAutopilot, script = null) {
  const input = script ?? (useAutopilot ? autopilot.decide(session, level.heightAt) : controls.read());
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

/** A soft dark copy of the plane flattened onto the ground or sea under it: height at a glance. */
function drawPlaneShadow(scene, plane) {
  const ground = Math.max(level.heightAt(plane.pos[0], plane.pos[2]), 0.25);
  const onDeck = level.pier.overDeck(plane.pos);
  const floor = onDeck ? Math.max(ground, level.pier.deck) : ground;
  const height = plane.pos[1] - floor;
  if (height > 70 || height < -0.5) return;
  const m = m4.fromYawPitchRoll([plane.pos[0], floor + 0.12, plane.pos[2]], plane.yaw, 0, plane.roll * 0.5, 1.5);
  m[4] *= 0.02;
  m[5] *= 0.02;
  m[6] *= 0.02;
  const alpha = 0.45 * (1 - height / 70);
  renderer.drawMesh(planeMesh, m, scene, { tint: [0, 0, 0], alpha });
}

function render(hudOptions = {}) {
  const scene = level.mission.sky;
  const inReplay = replay && (mode === 'replay' || mode === 'shot');
  if (inReplay) replay.aimCamera(camera);
  const plane = inReplay ? replay.pose() : session.plane;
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
  timed('clouds', () => {
    renderer.drawMesh(level.world.cloudMesh, IDENTITY, scene, { emissive: 0.5 });
    crane.draw(scene, level.mission, clock);
  });
  timed('actors', () => {
    drawPlaneShadow(scene, plane);
    level.gulls.draw(renderer, scene);
    renderer.drawMesh(planeMesh, m4.fromYawPitchRoll(plane.pos, plane.yaw, plane.pitch, plane.roll, 1.5), scene, { emissive: 0.32 });
    level.rings.draw(renderer, scene, clock);
    route.draw(renderer, scene, session, clock);
  });
  timed('effects', () => level.effects.draw(renderer, scene, plane, session.state === 'flying'));
  timed('hud', () => {
    const agl = plane.pos[1] - Math.max(level.heightAt(plane.pos[0], plane.pos[2]), 0);
    const prediction = session.state === 'flying' && !hudOptions.hidden ? predictGlide(session, level.heightAt) : null;
    if (inReplay) hud.drawReplay(session, replay, camera);
    else hud.draw(session, camera, controls, { ...hudOptions, agl, prediction });
  });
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
  if (mode === 'play' && session.state === 'crashed') {
    reportTimer += dt;
    if (reportTimer > 1.0) startReplay();
  } else if (mode === 'play' && session.result) {
    reportTimer += dt;
    if (reportTimer > 1.0) showReport();
  }
  if (mode === 'replay') {
    replay.update(dt);
    clock += dt;
    level.effects.update(dt);
    if (replay.takeImpact()) {
      level.effects.burst(session.crash.at, [[1, 1, 1], [0.75, 0.9, 1]], 40);
      sound.play('crash');
    }
    if (replay.done) showReport();
  }
  sound.update(dt, session.plane.speed, session.state === 'flying');
  render({ demo: mode === 'title', hidden: mode === 'title' });
  requestAnimationFrame(frame);
}

/** After a crash: replay the last seconds of the flight before the receipt. */
function startReplay() {
  session.result ??= scoreDelivery(session);
  replay = createCrashReplay(session, level.heightAt);
  mode = 'replay';
}

function showReport() {
  session.result ??= scoreDelivery(session);
  mode = 'report';
  if (!session.logged) logFlight(level.mission, session);
  session.logged = true;
  menus.report(level.mission, session, recordResult(level.mission.id, session.result));
}

// Test and screenshot hooks: a read-only snapshot of the flight, and mission start.
window.__ppp = {
  snapshot() {
    const p = session.plane;
    return {
      mode,
      state: session.state,
      replay: replay ? +replay.playhead.toFixed(2) : null,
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
  if (scene.script) {
    while (steps < 60 * 300 && session.state === 'flying') {
      stepGame(STEP, false, scene.script(session));
      steps++;
    }
  }
  for (let i = 0; i < (scene.extraSteps ?? 0); i++) stepGame(STEP, true);
  if (scene.keepMessages === false) session.messages.length = 0;
  camera.snap(session.plane, level.heightAt);
  for (let i = 0; i < 30; i++) camera.update(session.plane, STEP, level.heightAt);
  if (scene.replayAt != null) {
    replay = createCrashReplay(session, level.heightAt);
    while (replay.playhead < replay.window * scene.replayAt) replay.update(STEP);
  }
  render({ demo: !!scene.demoHud });
  if (scene.report) {
    document.body.classList.remove('shot');
    showReport();
    mode = 'shot';
  }
  window.__shotReady = { steps, state: session.state };
} else {
  const start = Number(params.get('mission'));
  if (start >= 1 && start <= MISSIONS.length) startMission(start);
  else toTitle();
  requestAnimationFrame(frame);
}
