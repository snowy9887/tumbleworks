// Tumbleworks physics: a small Verlet-integration engine written for this game.
// Points carry position and previous position; links hold them at a rest distance.
// Bodies are just groups of points and links, so boxes, beams, wheels and balls
// all share the same solver. No library, no network, deterministic per step.

export function makePoint(x, y, invMass, radius) {
  // skin: the distance this point rests from a solid edge (its surface).
  // round: whether it collides as a circle with other points. Box and beam
  // corners are square (round=false, skin=0): their edges, not the points,
  // are the contact surface, so a stack of flush boxes rests instead of
  // popping apart on its corner circles.
  return { x, y, ox: x, oy: y, invM: invMass, r: radius, skin: radius, round: true, pinned: false, id: 0 };
}

export function makeLink(a, b, stiffness, breakStrain) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a, b,
    rest: Math.hypot(dx, dy),
    stiff: stiffness,
    breakAt: breakStrain === undefined ? Infinity : breakStrain,
    dead: false,
    strain: 0,
    solid: false,
  };
}

// A rigid-ish rectangle from 4 corner points: 4 edges plus 2 diagonals.
// Diagonals are breakable so a hard hit can crumple a box instead of
// bouncing off it like a rock.
export function makeBoxPoints(cx, cy, w, h, angle, invMass, radius) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const hw = w / 2;
  const hh = h / 2;
  const corners = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ];
  const pts = corners.map(([lx, ly]) => {
    const p = makePoint(
      cx + lx * c - ly * s,
      cy + lx * s + ly * c,
      invMass,
      radius,
    );
    p.round = false;
    p.skin = 0;
    return p;
  });
  const links = [
    makeLink(pts[0], pts[1], 1, 0.6),
    makeLink(pts[1], pts[2], 1, 0.6),
    makeLink(pts[2], pts[3], 1, 0.6),
    makeLink(pts[3], pts[0], 1, 0.6),
    makeLink(pts[0], pts[2], 0.9, 0.18),
    makeLink(pts[1], pts[3], 0.9, 0.18),
  ];
  // The 4 edges are solid surfaces other points rest on; the diagonals are
  // internal bracing only.
  for (let i = 0; i < 4; i++) links[i].solid = true;
  return { pts, links };
}

// A wheel: a hub point, rim points, spokes and a rim ring. Spinning the rim
// around the hub is how the car's motor drives it.
export function makeWheelPoints(cx, cy, radius, invMass) {
  const hub = makePoint(cx, cy, invMass, radius * 0.32);
  const rim = [];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // rim nodes are structural points on the tread: a tiny radius, so the
    // ground clamp does not pin the wheel flat and brake its rotation
    rim.push(makePoint(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, invMass, 1.5));
  }
  const links = [];
  for (let i = 0; i < n; i++) {
    links.push(makeLink(hub, rim[i], 1, Infinity));
    const rimLink = makeLink(rim[i], rim[(i + 1) % n], 1, 0.5);
    rimLink.solid = true; // the wheel's perimeter is a solid rolling surface
    links.push(rimLink);
  }
  return { hub, rim, links };
}

// Integrate every free point one step, then relax every link several times.
// `collide` is called between relaxation passes so shapes push apart.
export function stepWorld(world, dt) {
  const g = world.gravity * world.gravityScale;
  const wind = world.wind * world.windStrength;
  for (const p of world.points) {
    if (p.pinned || p.invM === 0) continue;
    const vx = (p.x - p.ox) * world.damping;
    const vy = (p.y - p.oy) * world.damping;
    p.ox = p.x;
    p.oy = p.y;
    p.x += vx + wind * dt * dt;
    p.y += vy + g * dt * dt;
  }
  for (let iter = 0; iter < world.iterations; iter++) {
    solveLinks(world);
    collidePoints(world);
    collideSegments(world);
    collideGround(world);
  }
  // Velocity effects of ground contact (friction, bounce, impact dust)
  // run once per substep: inside the iteration loop they would apply
  // 7 iterations x 2 substeps = 14 times per frame, which killed every
  // rolling wheel and every bounce.
  collideGroundVelocity(world);
  breakStrainedLinks(world);
}

function solveLinks(world) {
  for (const l of world.links) {
    if (l.dead) continue;
    const dx = l.b.x - l.a.x;
    const dy = l.b.y - l.a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const diff = (dist - l.rest) / dist;
    const wa = l.a.invM / (l.a.invM + l.b.invM || 1);
    const wb = 1 - wa;
    const k = l.stiff * 0.5;
    const ox = dx * diff * k;
    const oy = dy * diff * k;
    if (!l.a.pinned) { l.a.x += ox * wa * 2 * (l.a.invM > 0 ? 1 : 0); l.a.y += oy * wa * 2 * (l.a.invM > 0 ? 1 : 0); }
    if (!l.b.pinned) { l.b.x -= ox * wb * 2 * (l.b.invM > 0 ? 1 : 0); l.b.y -= oy * wb * 2 * (l.b.invM > 0 ? 1 : 0); }
    l.strain = Math.abs(dist - l.rest) / l.rest;
  }
}

// Points of different bodies push each other apart; points of the same body
// are held by links, so they never meet here.
function collidePoints(world) {
  const pts = world.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    if (a.dead || !a.round) continue;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j];
      if (b.dead || !b.round || a.body === b.body) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / d;
      const wa = a.invM / (a.invM + b.invM || 1);
      const wb = 1 - wa;
      const px = dx * push * 0.5;
      const py = dy * push * 0.5;
      if (!a.pinned) { a.x -= px * wa * 2 * (a.invM > 0 ? 1 : 0); a.y -= py * wa * 2 * (a.invM > 0 ? 1 : 0); }
      if (!b.pinned) { b.x += px * wb * 2 * (b.invM > 0 ? 1 : 0); b.y += py * wb * 2 * (b.invM > 0 ? 1 : 0); }
      world.touch(a, b, min - d);
    }
  }
}

// A point resting on a solid edge (a box side, a beam, a wheel rim) is
// pushed out of it, and the edge's ends feel the load in return, so beams
// bend and sag under weight instead of floating through it.
// The push direction is the edge's OUTWARD normal (away from its own
// body's centre). That is the one direction that is always right: the
// radial direction from the closest point is wrong at an edge endpoint,
// where two aligned boxes have corners exactly on each other's edge ends,
// and it shoves the upper box through the lower one. A corner is resolved
// by its two edges' outward normals together.
function collideSegments(world) {
  // each body's centre, for the outward normals (recomputed every call —
  // bodies move)
  const centers = new Map();
  for (const b of world.bodies) {
    let cx = 0, cy = 0;
    for (const p of b.points) { cx += p.x; cy += p.y; }
    centers.set(b, { x: cx / b.points.length, y: cy / b.points.length });
  }
  for (const l of world.links) {
    if (l.dead || !l.solid) continue;
    const body = l.a.body;
    const c = centers.get(body);
    if (!c) continue;
    const ax = l.a.x, ay = l.a.y, bx = l.b.x, by = l.b.y;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const elen = Math.sqrt(len2);
    // outward normal: perpendicular to the edge, away from the body centre
    let nx = -dy / elen, ny = dx / elen;
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    if (nx * (mx - c.x) + ny * (my - c.y) < 0) { nx = -nx; ny = -ny; }
    for (const p of world.points) {
      if (p.dead || p.pinned || p.body === body) continue;
      let t = ((p.x - ax) * dx + (p.y - ay) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = ax + dx * t, cy = ay + dy * t;
      const ox = p.x - cx, oy = p.y - cy;
      const min = (p.skin ?? p.r) + 1.5;
      const d2 = ox * ox + oy * oy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const overlap = min - d;
      // inverse mass of the segment at the contact point, interpolated by t
      const wSeg = l.a.invM * (1 - t) + l.b.invM * t;
      const wSum = p.invM + wSeg || 1;
      const pushP = overlap * (p.invM / wSum);
      const pushS = overlap * (wSeg / wSum);
      // Velocity into the surface, measured BEFORE the positional push:
      // the push itself moves the point along the normal and would mask
      // the incoming velocity, so a falling point would keep its speed
      // and tunnel through. The push adds +pushP to the normal velocity;
      // if the total is still into the surface, remove it, so a stack
      // rests instead of sinking. Tangential motion is untouched.
      const vn0 = (p.x - p.ox) * nx + (p.y - p.oy) * ny;
      p.x += nx * pushP;
      p.y += ny * pushP;
      if (!l.a.pinned) { l.a.x -= nx * pushS * (1 - t); l.a.y -= ny * pushS * (1 - t); }
      if (!l.b.pinned) { l.b.x -= nx * pushS * t; l.b.y -= ny * pushS * t; }
      const vnTotal = vn0 + pushP;
      if (vnTotal < 0) {
        p.ox += vnTotal * nx;
        p.oy += vnTotal * ny;
      }
      // The supporting edge sinks too: its ends pick up the load's
      // downward velocity through the push, and without damping they keep
      // it, so the edge (and the stack on it) slowly sinks. Damp each
      // end's motion into the body, scaled by its share of the contact.
      // This only runs while the edge is in contact, i.e. while it is
      // supporting something, so a freely falling body is untouched.
      if (!l.a.pinned) {
        const vna = -((l.a.x - l.a.ox) * nx + (l.a.y - l.a.oy) * ny) * (1 - t);
        if (vna > 0) { l.a.ox -= vna * nx; l.a.oy -= vna * ny; }
      }
      if (!l.b.pinned) {
        const vnb = -((l.b.x - l.b.ox) * nx + (l.b.y - l.b.oy) * ny) * t;
        if (vnb > 0) { l.b.ox -= vnb * nx; l.b.oy -= vnb * ny; }
      }
    }
  }
}

// The ground has a gap (the bridge challenge). Points fall through it.
// Position clamps only — this runs inside the relaxation loop, so it must
// stay idempotent; velocity effects live in collideGroundVelocity below.
function collideGround(world) {
  const gy = world.groundY;
  for (const p of world.points) {
    if (p.dead || p.pinned) continue;
    const inGap = p.x > world.gapX0 && p.x < world.gapX1;
    if (!inGap && p.y + p.r > gy) {
      p.y = gy - p.r;
    } else if (inGap) {
      // the pit under the gap: a floor, and walls so nothing tunnels sideways
      if (p.y + p.r > world.pitY) p.y = world.pitY - p.r;
      if (p.y + p.r > gy) {
        if (p.x - p.r < world.gapX0) p.x = world.gapX0 + p.r;
        if (p.x + p.r > world.gapX1) p.x = world.gapX1 - p.r;
      }
    }
    if (p.x - p.r < world.wallL) { p.x = world.wallL + p.r; }
    if (p.x + p.r > world.wallR) { p.x = world.wallR - p.r; }
    if (p.y - p.r < 4) { p.y = 4 + p.r; }
  }
}

// Once per substep, for points resting on the ground or the pit floor:
// a small bounce, ground friction, and the impact effects (dust, sound).
function collideGroundVelocity(world) {
  const gy = world.groundY;
  for (const p of world.points) {
    if (p.dead || p.pinned || p.invM === 0) continue;
    const inGap = p.x > world.gapX0 && p.x < world.gapX1;
    const onGround = !inGap && p.y + p.r >= gy - 0.01;
    const onPit = inGap && p.y + p.r >= world.pitY - 0.01;
    if (!onGround && !onPit) continue;
    const vy = p.y - p.oy;
    if (vy > 2.5) world.impact(p, vy);
    p.oy = p.y + vy * 0.18; // small bounce: velocity flips upward, damped
    // ground friction: bleed horizontal motion (~12% per frame over 2 substeps)
    p.ox += (p.x - p.ox) * 0.06;
  }
}

function breakStrainedLinks(world) {
  for (const l of world.links) {
    if (l.dead || l.breakAt === Infinity) continue;
    if (l.strain > l.breakAt) {
      l.dead = true;
      world.onBreak(l);
    }
  }
}

// Spin a wheel's rim around its hub: the motor of the little car. The rim
// points are rotated kinematically and keep the rotation as velocity, so the
// wheel really spins and the ground can push the car along. The rotation
// displacement is added to the hub's own velocity: a rim point's velocity
// is the wheel's translation plus its spin, so the spokes never fight the
// hub's forward motion and the contact point rolls instead of slipping.
export function driveWheel(wheel, speed) {
  const { hub, rim } = wheel;
  const dA = speed * 0.015; // radians per frame
  const cos = Math.cos(dA), sin = Math.sin(dA);
  const hvx = hub.x - hub.ox, hvy = hub.y - hub.oy;
  for (const p of rim) {
    const dx = p.x - hub.x, dy = p.y - hub.y;
    const nx = hub.x + dx * cos - dy * sin;
    const ny = hub.y + dx * sin + dy * cos;
    // velocity = rotation displacement + hub velocity
    p.ox = p.x - hvx;
    p.oy = p.y - hvy;
    p.x = nx;
    p.y = ny;
  }
}
