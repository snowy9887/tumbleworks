// Tumbleworks main: the game loop, the toolbar wiring, the HUD and the
// screenshot scenes (?shot=cover|collapse|vehicle|goal) that stage the four
// views the bounty asks the screenshots to show.

import { createWorld, buildStarterScene, clearWorld, updateWorld, presetTower, presetCollapse, presetBridge, presetPlayground, addBeam, addCar, addBall, addBox, unlockAudio, GROUND_Y } from './world.js';
import { render } from './render.js';
import { attachInput, TOOLS } from './input.js';

// Surface any runtime error into the DOM so a headless check can see it.
window.addEventListener('error', (e) => {
  const d = document.createElement('div');
  d.id = 'jserr';
  d.textContent = String(e.message);
  document.body.appendChild(d);
});

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const world = createWorld();
const ui = { mouse: null, ghost: null, beamLine: null, ballGhost: null, aim: null, grabLine: null };
const state = { tool: 'grab', onToolChange: () => {} };

const $ = (id) => document.getElementById(id);
const scoreEl = $('score');
const bodiesEl = $('bodies');
const windEl = $('windLabel');
const gravEl = $('gravLabel');
const pauseBtn = $('pauseBtn');

const lastHud = { score: '', bodies: '', challenges: '', pause: '' };
function refreshHud() {
  // The loop calls this every frame; only touch the DOM when a value moved.
  const score = `Score ${world.score}`;
  if (score !== lastHud.score) { scoreEl.textContent = score; lastHud.score = score; }
  const bodies = `${world.bodies.length} parts · ${world.points.length} points`;
  if (bodies !== lastHud.bodies) { bodiesEl.textContent = bodies; lastHud.bodies = bodies; }
  const marks = [
    world.towerDone ? '★ Tower' : '○ Tower',
    world.bucketDone ? '★ Bucket' : '○ Bucket',
    world.bridgeDone ? '★ Bridge' : '○ Bridge',
  ];
  const challenges = marks.join('   ');
  if (challenges !== lastHud.challenges) { $('challenges').textContent = challenges; lastHud.challenges = challenges; }
  const pause = world.paused ? '▶ Resume' : '⏸ Pause';
  if (pause !== lastHud.pause) { pauseBtn.textContent = pause; lastHud.pause = pause; }
}

const actions = {
  unlockAudio,
  togglePause() { world.paused = !world.paused; refreshHud(); },
  reset() { clearWorld(world, true); refreshHud(); },
  clear() { clearWorld(world, false); refreshHud(); },
  cycleGravity() {
    world.gravityScale = world.gravityScale === 1 ? 0.35 : world.gravityScale === 0.35 ? 1.8 : 1;
    gravEl.textContent = world.gravityScale === 1 ? 'Earth ×1' : world.gravityScale === 0.35 ? 'Moon ×0.35' : 'Jupiter ×1.8';
  },
  toggleWind() {
    world.wind = world.wind === 0 ? 0.6 : world.wind === 0.6 ? -0.6 : 0;
    windEl.textContent = world.wind === 0 ? 'Wind off' : world.wind > 0 ? 'Wind →' : 'Wind ←';
  },
};

const { setTool } = attachInput(canvas, world, ui, state, actions);

// Toolbar buttons
state.onToolChange = (name) => {
  for (const b of document.querySelectorAll('[data-tool]')) {
    b.classList.toggle('active', b.dataset.tool === name);
  }
  $('toolHint').textContent = TOOL_HINTS[name];
};
const TOOL_HINTS = {
  grab: 'Grab: drag any part around. Keys 1-9 switch tools, Space pauses.',
  block: 'Block: drag a rectangle to place a wooden block.',
  beam: 'Beam: drag from one point to another to lay a plank.',
  ball: 'Ball: drag to set the size, release to drop it.',
  wheel: 'Wheel: click to drop a rolling wheel.',
  car: 'Car: click to spawn the little motor car.',
  cannon: 'Cannon: pull back and release to fire a wrecking ball.',
  pin: 'Pin: click a part to nail it down (click again to free it).',
  erase: 'Erase: click a part to remove it.',
};
for (const b of document.querySelectorAll('[data-tool]')) {
  b.addEventListener('click', () => setTool(b.dataset.tool));
}
pauseBtn.addEventListener('click', actions.togglePause);
$('resetBtn').addEventListener('click', actions.reset);
$('clearBtn').addEventListener('click', actions.clear);
$('gravBtn').addEventListener('click', actions.cycleGravity);
$('windBtn').addEventListener('click', actions.toggleWind);
$('windRange').addEventListener('input', (e) => {
  world.wind = Number(e.target.value);
  windEl.textContent = world.wind === 0 ? 'Wind off' : world.wind > 0 ? `Wind → ${world.wind.toFixed(1)}` : `Wind ← ${Math.abs(world.wind).toFixed(1)}`;
});
for (const b of document.querySelectorAll('[data-demo]')) {
  b.addEventListener('click', () => {
    const demo = b.dataset.demo;
    if (demo === 'tower') presetTower(world);
    else if (demo === 'collapse') presetCollapse(world);
    else if (demo === 'bridge') presetBridge(world);
    else if (demo === 'playground') presetPlayground(world);
    refreshHud();
  });
}
setTool('grab');

// ---- screenshot scenes: stage a view, fast-forward the sim, then play on ----

function fastForward(steps) {
  for (let i = 0; i < steps; i++) updateWorld(world, 1 / 60);
}

function stageShot(name) {
  if (name === 'cover') {
    presetPlayground(world);
    fastForward(90); // balls rolling, car driving, tower standing
  } else if (name === 'collapse') {
    presetCollapse(world);
    fastForward(150); // wrecking ball has hit; the tower is coming down
  } else if (name === 'vehicle') {
    clearWorld(world, false);
    // a launch ramp, the car flying off it over the gap. The ramp is pinned
    // down: an unpinned beam gets flung away by the car's landing. The car
    // is staged just past the lip, already airborne and intact — dropping
    // it onto the ramp at speed tore its wheels off in the shot.
    const ramp = addBeam(world, 560, GROUND_Y - 8, 800, GROUND_Y - 150);
    const lip = addBeam(world, 800, GROUND_Y - 150, 860, GROUND_Y - 150);
    for (const b of [ramp, lip]) for (const p of b.points) p.pinned = true;
    addBox(world, 520, GROUND_Y - 30, 70, 60, 0, 'stone');
    const car = addCar(world, 930, GROUND_Y - 168);
    for (const p of car.points) { p.ox = p.x - 5; p.oy = p.y; }
    addBall(world, 300, GROUND_Y - 18, 15);
    fastForward(10); // car mid-air above the gap
  } else if (name === 'goal') {
    presetBridge(world);
    // finish the bridge across the gap at ground level, send the car over, park balls.
    // The span is pinned: an unpinned plank gets shoved into the gap by
    // the car's arrival, and the car follows it in.
    const span = addBeam(world, 780, GROUND_Y - 6, 1040, GROUND_Y - 6);
    for (const p of span.points) p.pinned = true;
    addBall(world, 1115, GROUND_Y - 35, 13);
    addBall(world, 1150, GROUND_Y - 35, 13);
    const car = world.bodies.find((b) => b.kind === 'car');
    for (const p of car.points) { p.ox = p.x - 2.5; p.oy = p.y; }
    fastForward(250); // car just across (score 150), balls settled in the bucket
  }
}

buildStarterScene(world);
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
  // freeze the staged moment: the live loop would otherwise keep the
  // world running for an unpredictable number of frames before the shot
  // is taken, so the car would drift past the gap or into the bucket.
  // (A separate `frozen` flag, not `paused`, so the toolbar still reads
  // "Pause" in the screenshot. The toast stays up while frozen: it is
  // keyed to world.time, which stops advancing.)
  world.frozen = true;
}
refreshHud();

// ---- fixed-step loop ----

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!world.paused && !world.frozen) {
    acc += dt;
    while (acc >= 1 / 60) {
      updateWorld(world, 1 / 60);
      acc -= 1 / 60;
    }
  }
  render(ctx, world, ui);
  if (ui.ballGhost) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ui.ballGhost.x, ui.ballGhost.y, ui.ballGhost.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  refreshHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
