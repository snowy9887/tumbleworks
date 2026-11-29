// Tumbleworks input: mouse tools, keyboard shortcuts and the drag gestures
// that place, aim and grab things. The pointer math converts page pixels to
// the canvas's 1280x720 world. No library; plain DOM events.

import { addBox, addBeam, addBall, addWheel, addCar, fireCannon, pinPoint, removeBody } from './world.js';

export const TOOLS = ['grab', 'block', 'beam', 'ball', 'wheel', 'car', 'cannon', 'pin', 'erase'];

function canvasPos(canvas, e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (1280 / rect.width),
    y: (e.clientY - rect.top) * (720 / rect.height),
  };
}

function nearestPoint(world, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const p of world.points) {
    if (p.dead) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function nearestBody(world, x, y, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const b of world.bodies) {
    for (const p of b.points) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = b; }
    }
  }
  return best;
}

export function attachInput(canvas, world, ui, state, actions) {
  let drag = null; // {kind, x0, y0, point, body}
  let grabbed = null;

  function setTool(name) {
    state.tool = name;
    state.onToolChange(name);
  }

  canvas.addEventListener('mousedown', (e) => {
    const pos = canvasPos(canvas, e);
    actions.unlockAudio();
    if (state.tool === 'grab') {
      const p = nearestPoint(world, pos.x, pos.y, 40);
      if (p) { grabbed = p; ui.grabLine = { x0: p.x, y0: p.y, x1: pos.x, y1: pos.y }; }
    } else if (state.tool === 'block') {
      drag = { kind: 'block', x0: pos.x, y0: pos.y };
    } else if (state.tool === 'beam') {
      const snap = nearestPoint(world, pos.x, pos.y, 26);
      drag = { kind: 'beam', x0: snap ? snap.x : pos.x, y0: snap ? snap.y : pos.y };
    } else if (state.tool === 'ball') {
      drag = { kind: 'ball', x0: pos.x, y0: pos.y };
    } else if (state.tool === 'wheel') {
      addWheel(world, pos.x, pos.y, 24);
    } else if (state.tool === 'car') {
      addCar(world, pos.x, pos.y);
    } else if (state.tool === 'cannon') {
      drag = { kind: 'cannon', x0: pos.x, y0: pos.y };
    } else if (state.tool === 'pin') {
      const p = nearestPoint(world, pos.x, pos.y, 30);
      if (p) pinPoint(world, p);
    } else if (state.tool === 'erase') {
      const b = nearestBody(world, pos.x, pos.y, 30);
      if (b) removeBody(world, b);
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    const pos = canvasPos(canvas, e);
    ui.mouse = pos;
    if (grabbed) {
      grabbed.x = pos.x;
      grabbed.y = pos.y;
      grabbed.ox = pos.x;
      grabbed.oy = pos.y;
      ui.grabLine = { x0: grabbed.x, y0: grabbed.y, x1: pos.x, y1: pos.y };
      return;
    }
    if (!drag) return;
    if (drag.kind === 'block') {
      ui.ghost = {
        x: Math.min(drag.x0, pos.x), y: Math.min(drag.y0, pos.y),
        w: Math.abs(pos.x - drag.x0), h: Math.abs(pos.y - drag.y0),
      };
    } else if (drag.kind === 'beam') {
      ui.beamLine = { x0: drag.x0, y0: drag.y0, x1: pos.x, y1: pos.y };
    } else if (drag.kind === 'ball') {
      const r = Math.max(8, Math.min(46, Math.hypot(pos.x - drag.x0, pos.y - drag.y0)));
      ui.ballGhost = { x: drag.x0, y: drag.y0, r };
    } else if (drag.kind === 'cannon') {
      ui.aim = { x0: drag.x0, y0: drag.y0, x1: pos.x, y1: pos.y };
    }
  });

  function endDrag(e) {
    const pos = e ? canvasPos(canvas, e) : null;
    if (grabbed) { grabbed = null; ui.grabLine = null; }
    if (!drag) return;
    if (drag.kind === 'block' && pos) {
      const w = Math.abs(pos.x - drag.x0);
      const h = Math.abs(pos.y - drag.y0);
      if (w >= 20 && h >= 20) {
        addBox(world, (drag.x0 + pos.x) / 2, (drag.y0 + pos.y) / 2,
          Math.min(180, w), Math.min(180, h), 0, 'wood');
      }
    } else if (drag.kind === 'beam' && pos) {
      addBeam(world, drag.x0, drag.y0, pos.x, pos.y);
    } else if (drag.kind === 'ball' && pos) {
      const r = Math.max(8, Math.min(46, Math.hypot(pos.x - drag.x0, pos.y - drag.y0)));
      addBall(world, drag.x0, drag.y0, r);
    } else if (drag.kind === 'cannon' && pos) {
      const vx = (drag.x0 - pos.x) * 3;
      const vy = (drag.y0 - pos.y) * 3;
      const speed = Math.hypot(vx, vy);
      if (speed > 40) {
        const k = Math.min(1, 900 / speed);
        fireCannon(world, drag.x0, drag.y0, vx * k, vy * k);
      }
    }
    drag = null;
    ui.ghost = null;
    ui.beamLine = null;
    ui.ballGhost = null;
    ui.aim = null;
  }

  canvas.addEventListener('mouseup', endDrag);
  canvas.addEventListener('mouseleave', () => endDrag(null));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    const idx = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].indexOf(e.key);
    if (idx >= 0 && idx < TOOLS.length) setTool(TOOLS[idx]);
    else if (e.key === ' ') { e.preventDefault(); actions.togglePause(); }
    else if (e.key === 'r' || e.key === 'R') actions.reset();
    else if (e.key === 'c' || e.key === 'C') actions.clear();
    else if (e.key === 'g' || e.key === 'G') actions.cycleGravity();
    else if (e.key === 'w' || e.key === 'W') actions.toggleWind();
  });

  return { setTool };
}
