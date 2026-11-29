// Tumbleworks world: bodies, tools, demo presets and the three challenges.
// A body is a bag of verlet points and links plus a drawing recipe. The world
// owns the point/link lists the solver walks, the score, and the particles.

import { makePoint, makeLink, makeBoxPoints, makeWheelPoints, driveWheel, stepWorld } from './physics.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const GROUND_Y = 648;
export const FLAG_Y = 150;

let nextId = 1;

export function createWorld() {
  const world = {
    points: [],
    links: [],
    bodies: [],
    particles: [],
    gravity: 1500,
    gravityScale: 1,
    wind: 0,          // -1..1, from the toolbar slider
    windStrength: 520, // px/s^2 at full wind
    damping: 0.995,
    iterations: 7,
    groundY: GROUND_Y,
    pitY: 706, // the floor of the pit under the gap
    gapX0: 820,
    gapX1: 1000,
    wallL: 6,
    wallR: VIEW_W - 6,
    paused: false,
    score: 0,
    ballsInBucket: 0,
    towerDone: false,
    bridgeDone: false,
    bucketDone: false,
    toast: '',
    toastUntil: 0,
    time: 0,
    stats: { breaks: 0, shots: 0 },
    // solver callbacks, filled in below
    touch(_a, _b, _overlap) {},
    impact(p, speed) { spawnDust(world, p.x, world.groundY, Math.min(6, speed | 0)); },
    onBreak(l) {
      world.stats.breaks++;
      const mx = (l.a.x + l.b.x) / 2;
      const my = (l.a.y + l.b.y) / 2;
      spawnDebris(world, mx, my, l.a.body?.color ?? '#c98f4e');
      blip(180, 0.05);
    },
  };
  return world;
}

function registerBody(world, body) {
  body.id = nextId++;
  for (const p of body.points) {
    p.body = body;
    p.dead = false;
    p.id = nextId++;
    world.points.push(p);
  }
  for (const l of body.links) world.links.push(l);
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  for (const p of body.points) p.dead = true;
  for (const l of body.links) l.dead = true;
  world.points = world.points.filter((p) => !p.dead);
  world.links = world.links.filter((l) => !l.dead);
  world.bodies = world.bodies.filter((b) => b !== body);
}

export function addBox(world, cx, cy, w, h, angle, material) {
  const { pts, links } = makeBoxPoints(cx, cy, w, h, angle, 1, 2);
  const body = {
    kind: 'box', points: pts, links, material,
    color: material === 'metal' ? '#9aa7b5' : material === 'stone' ? '#8d8578' : '#c98f4e',
    w, h,
  };
  return registerBody(world, body);
}

export function addBeam(world, x0, y0, x1, y1) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 24) return null;
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const { pts, links } = makeBoxPoints(cx, cy, len, 12, angle, 1, 2);
  const body = {
    kind: 'beam', points: pts, links, material: 'wood',
    color: '#b5772f', w: len, h: 12,
  };
  return registerBody(world, body);
}

export function addBall(world, x, y, r, color) {
  const p = makePoint(x, y, 1, r);
  const body = { kind: 'ball', points: [p], links: [], color: color ?? pickBallColor(), r };
  return registerBody(world, body);
}

export function addWheel(world, x, y, r) {
  const { hub, rim, links } = makeWheelPoints(x, y, r, 1);
  const body = { kind: 'wheel', points: [hub, ...rim], links, hub, rim, color: '#3a3f47', r, motor: false };
  return registerBody(world, body);
}

// The little car: a wooden chassis box on two motorised wheels.
export function addCar(world, x, y) {
  // chassis rides high enough that the wheel tops clear its bottom edge:
  // a rim point inside the chassis box would be shoved out by the solid
  // edges every substep and brake the wheels
  const chassis = makeBoxPoints(x, y - 34, 92, 26, 0, 1, 2);
  const wheelA = makeWheelPoints(x - 30, y, 17, 1);
  const wheelB = makeWheelPoints(x + 30, y, 17, 1);
  const pts = [...chassis.pts, wheelA.hub, ...wheelA.rim, wheelB.hub, ...wheelB.rim];
  const links = [
    ...chassis.links,
    ...wheelA.links,
    ...wheelB.links,
    makeLink(chassis.pts[3], wheelA.hub, 0.9, Infinity),
    makeLink(chassis.pts[2], wheelB.hub, 0.9, Infinity),
  ];
  const body = {
    kind: 'car', points: pts, links, color: '#d95f43',
    wheels: [{ hub: wheelA.hub, rim: wheelA.rim }, { hub: wheelB.hub, rim: wheelB.rim }],
    chassis: chassis.pts,
    motor: true, dir: 1,
  };
  const car = registerBody(world, body);
  car.wheels.forEach((w) => { w.motor = true; });
  return car;
}

export function pinPoint(world, p) {
  p.pinned = !p.pinned;
  p.ox = p.x;
  p.oy = p.y;
  return p.pinned;
}

// A heavy cannonball, fired from the cannon tool.
export function fireCannon(world, x, y, vx, vy) {
  const ball = addBall(world, x, y, 15, '#2f3542');
  const p = ball.points[0];
  p.invM = 0.55; // heavy: pushes towers over
  p.ox = x - vx / 60;
  p.oy = y - vy / 60;
  world.stats.shots++;
  blip(90, 0.12);
  return ball;
}

const BALL_COLORS = ['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6', '#e67e22'];

function pickBallColor() {
  return BALL_COLORS[(Math.random() * BALL_COLORS.length) | 0];
}

// ---- particles: dust and debris, purely cosmetic ----

export function spawnDust(world, x, y, n) {
  for (let i = 0; i < n; i++) {
    world.particles.push({
      x: x + (Math.random() - 0.5) * 14, y: y - 2,
      vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 30,
      life: 0.5 + Math.random() * 0.4, max: 0.9, size: 2 + Math.random() * 3,
      color: '#cbb98f',
    });
  }
}

export function spawnDebris(world, x, y, color) {
  for (let i = 0; i < 10; i++) {
    world.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 120 - 20,
      life: 0.7 + Math.random() * 0.5, max: 1.2, size: 2 + Math.random() * 3,
      color,
    });
  }
}

function updateParticles(world, dt) {
  for (const pt of world.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 300 * dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
}

// ---- challenges: tower height, bucket, bridge ----

function checkChallenges(world) {
  // Tower: any player-built point held above the flag line.
  if (!world.towerDone) {
    for (const p of world.points) {
      if (!p.pinned && p.y < FLAG_Y && p.x > 60 && p.x < 820) {
        world.towerDone = true;
        world.score += 100;
        celebrate(world, 'TOWER! +100  — you reached the flag line');
        break;
      }
    }
  }
  // Bucket: balls resting inside the bucket on the right.
  let inBucket = 0;
  for (const b of world.bodies) {
    if (b.kind !== 'ball') continue;
    const p = b.points[0];
    if (p.x > 1090 && p.x < 1180 && p.y > GROUND_Y - 46 && Math.abs(p.x - p.ox) < 0.4 && Math.abs(p.y - p.oy) < 0.4) inBucket++;
  }
  world.ballsInBucket = inBucket;
  if (!world.bucketDone && inBucket >= 3) {
    world.bucketDone = true;
    world.score += 100;
    celebrate(world, 'BUCKET FULL! +100 — three balls parked');
  }
  // Bridge: the car's hub crosses the gap.
  if (!world.bridgeDone) {
    for (const b of world.bodies) {
      if (b.kind !== 'car') continue;
      const hub = b.points[4];
      if (hub && hub.x > world.gapX1 + 10 && hub.y < GROUND_Y - 10) {
        world.bridgeDone = true;
        world.score += 150;
        celebrate(world, 'BRIDGE CROSSED! +150 — the car made it over');
        break;
      }
    }
  }
}

function celebrate(world, text) {
  world.toast = text;
  world.toastUntil = world.time + 3;
  for (let i = 0; i < 40; i++) {
    world.particles.push({
      x: 640 + (Math.random() - 0.5) * 400, y: 200 + Math.random() * 120,
      vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 140,
      life: 1 + Math.random(), max: 2, size: 3 + Math.random() * 3,
      color: BALL_COLORS[(Math.random() * BALL_COLORS.length) | 0],
    });
  }
  blip(660, 0.15);
}

// ---- main step ----

export function updateWorld(world, dt) {
  if (world.paused) return;
  world.time += dt;
  const sub = 2;
  for (let i = 0; i < sub; i++) stepWorld(world, dt / sub);
  // drive every motorised wheel; the car rolls on the spin alone — the
  // ground friction on the contact point turns rotation into forward motion
  for (const b of world.bodies) {
    if (b.kind === 'car' && b.motor) {
      // traction first, then the spin: driveWheel reads the hub's velocity
      // and carries it into the rim points, so the wheel rolls instead of
      // spinning in place. The motor pushes the hubs and chassis toward the
      // rolling speed (surface speed = angular speed x wheel radius).
      // The push only runs while the car is at ground level: in the pit the
      // motor would keep shoving the car into the pit wall and the solver
      // would convert the squeeze into a vertical launch over the gap.
      const target = 2.2 * 17 / 60;
      const hub = b.wheels[0].hub;
      const hvx = (hub.x - hub.ox) * b.dir;
      if (hvx < target && hub.y < GROUND_Y - 10) {
        const push = Math.min(0.06, target - hvx);
        for (const p of [...b.chassis, b.wheels[0].hub, b.wheels[1].hub]) p.ox -= push * b.dir;
      }
      // The wheels only spin while they are near the ground: a wheel
      // spinning in mid-air torques the chassis through the axle links and
      // tumbles the car, and a flying car should fly straight, not spin.
      for (const w of b.wheels) if (w.hub.y > GROUND_Y - 40) driveWheel(w, 2.2 * b.dir);
    } else if (b.kind === 'wheel' && b.motor) {
      if (b.hub.y > GROUND_Y - 40) driveWheel({ hub: b.hub, rim: b.rim }, 2.2);
    }
  }
  updateParticles(world, dt);
  checkChallenges(world);
}

export function clearWorld(world, keepGround = true) {
  world.points = [];
  world.links = [];
  world.bodies = [];
  world.particles = [];
  world.score = 0;
  world.ballsInBucket = 0;
  world.towerDone = false;
  world.bridgeDone = false;
  world.bucketDone = false;
  world.toast = '';
  if (keepGround) buildStarterScene(world);
}

// The scene a fresh load opens with: two pillars, a beam across them, a
// spare block, balls, the car and the bucket, so the sandbox is alive before
// the player touches it. The beam rests on the two pillar tops.
export function buildStarterScene(world) {
  addBox(world, 300, GROUND_Y - 30, 70, 60, 0, 'wood');
  addBox(world, 372, GROUND_Y - 30, 70, 60, 0, 'stone');
  addBeam(world, 265, GROUND_Y - 66, 407, GROUND_Y - 66);
  addBox(world, 200, GROUND_Y - 30, 62, 58, 0.05, 'wood');
  addBall(world, 150, GROUND_Y - 20, 16);
  addBall(world, 520, GROUND_Y - 18, 14);
  addCar(world, 620, GROUND_Y - 17);
}

// ---- demo presets (also the screenshot scenes) ----

export function presetTower(world) {
  clearWorld(world, false);
  const base = 300;
  // three stepped rows (3, 2, 1) with a beam floor under each upper row.
  // No single box balanced on a beam at the top — those always toppled —
  // and no random starting tilt, so the tower stands the same every load.
  const counts = [3, 2, 1];
  for (let row = 0; row < 3; row++) {
    const count = counts[row];
    const cy = GROUND_Y - 29 - row * 72;
    for (let i = 0; i < count; i++) {
      const cx = base + (i - (count - 1) / 2) * 66;
      addBox(world, cx, cy, 62, 56, 0, row % 2 ? 'stone' : 'wood');
    }
    // a beam floor on this row's top; the next row sits on the beam
    if (row < 2) addBeam(world, base - 85, cy - 35, base + 85, cy - 35);
  }
  addBall(world, 150, GROUND_Y - 18, 15);
  addBall(world, 480, GROUND_Y - 16, 13);
  addCar(world, 640, GROUND_Y - 17);
}

export function presetCollapse(world) {
  clearWorld(world, false);
  // seven levels: a box row, then a beam floor it stands on
  for (let level = 0; level < 7; level++) {
    addBox(world, 420, GROUND_Y - 29 - level * 70, 66, 56, (level % 2 ? 0.05 : -0.05), level % 3 === 0 ? 'stone' : 'wood');
    if (level < 6) addBeam(world, 380, GROUND_Y - 64 - level * 70, 470, GROUND_Y - 64 - level * 70);
  }
  addBox(world, 520, GROUND_Y - 30, 60, 58, 0, 'metal');
  // the wrecking ball, already swinging in — heavy, fast, aimed at the
  // tower's midsection so it smashes through instead of just shoving the base
  const ball = addBall(world, 120, 250, 18, '#2f3542');
  const p = ball.points[0];
  p.invM = 0.25; // heavy
  p.ox = p.x - 450 / 60;
  p.oy = p.y;
}

export function presetBridge(world) {
  clearWorld(world, false);
  // a long plank lying on the ground: the material for the bridge span —
  // drag it across the gap (or lay a new beam) and drive the car over.
  // The span sits at ground level: a plank the car can actually climb onto.
  addBeam(world, 420, GROUND_Y - 6, 600, GROUND_Y - 6);
  addBox(world, 300, GROUND_Y - 30, 60, 60, 0, 'stone');
  addCar(world, 640, GROUND_Y - 17);
  addBall(world, 150, GROUND_Y - 18, 15);
}

export function presetPlayground(world) {
  clearWorld(world, false);
  // a stepped tower with beam floors, like the Tower demo: rows of boxes
  // with a beam under each upper row, so it stands instead of the top
  // beam tipping the narrow top box over
  const base = 260;
  const counts = [3, 2, 1];
  for (let row = 0; row < 3; row++) {
    const count = counts[row];
    const cy = GROUND_Y - 29 - row * 72;
    for (let i = 0; i < count; i++) {
      const cx = base + (i - (count - 1) / 2) * 66;
      addBox(world, cx, cy, 62, 56, 0, row % 2 ? 'stone' : 'wood');
    }
    if (row < 2) addBeam(world, base - 85, cy - 35, base + 85, cy - 35);
  }
  addBox(world, 420, GROUND_Y - 30, 70, 60, 0, 'metal');
  addBall(world, 150, GROUND_Y - 18, 16);
  addBall(world, 470, GROUND_Y - 16, 14);
  addBall(world, 520, GROUND_Y - 40, 12);
  addCar(world, 640, GROUND_Y - 17);
  addWheel(world, 760, GROUND_Y - 24, 24);
}

// ---- tiny sounds (WebAudio, no assets) ----

let audioCtx = null;
export function blip(freq, dur) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur);
  } catch (_e) { /* audio is garnish; never break the game */ }
}

export function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (_e) { /* ignore */ }
}
