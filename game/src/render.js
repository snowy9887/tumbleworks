// Tumbleworks rendering: everything the player sees, drawn on one canvas.
// Materials are drawn, not images: wood grain, metal rivets, stone speckle,
// stress-reddened beams, dust and confetti particles.

import { VIEW_W, VIEW_H, GROUND_Y, FLAG_Y } from './world.js';

function woodGrain(ctx, x, y, w, h, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = 'rgba(90, 55, 15, 0.35)';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 4, (i * h) / 3);
    ctx.bezierCurveTo(-w / 6, (i * h) / 3 + 3, w / 6, (i * h) / 3 - 3, w / 2 - 4, (i * h) / 3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBox(ctx, pts, body) {
  const [a, b, c, d] = pts;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = body.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // material dressing
  const cx = (a.x + c.x) / 2;
  const cy = (a.y + c.y) / 2;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const w = Math.hypot(b.x - a.x, b.y - a.y);
  const h = Math.hypot(d.x - a.x, d.y - a.y);
  if (body.material === 'wood') woodGrain(ctx, cx, cy, w, h, angle);
  if (body.material === 'metal') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (const [px, py] of [[a, 0], [b, 0], [c, 0], [d, 0]]) {
      ctx.beginPath();
      ctx.arc(px.x, px.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (body.material === 'stone') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(cx - w / 5, cy - h / 5, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + w / 6, cy + h / 6, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBeam(ctx, body) {
  // a beam is a thin box; its links redden as they strain
  const maxStrain = Math.max(...body.links.map((l) => l.strain || 0), 0);
  const pts = body.points;
  drawBox(ctx, pts, body);
  if (maxStrain > 0.08) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.75, maxStrain * 2.2);
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // little bolt dots at the ends
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  for (const p of [pts[0], pts[1]]) {
    ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBall(ctx, body) {
  const p = body.points[0];
  const grad = ctx.createRadialGradient(p.x - body.r * 0.35, p.y - body.r * 0.35, body.r * 0.15, p.x, p.y, body.r);
  grad.addColorStop(0, '#ffffff88');
  grad.addColorStop(0.25, body.color);
  grad.addColorStop(1, '#00000055');
  ctx.beginPath();
  ctx.arc(p.x, p.y, body.r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawWheel(ctx, body) {
  const hub = body.hub;
  const rim = body.rim;
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, body.r, 0, Math.PI * 2);
  ctx.fillStyle = '#2c313a';
  ctx.fill();
  ctx.strokeStyle = '#17191d';
  ctx.lineWidth = 3;
  ctx.stroke();
  // spokes
  ctx.strokeStyle = '#6b7280';
  ctx.lineWidth = 3;
  for (const p of rim) {
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, body.r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#d95f43';
  ctx.fill();
}

function drawCar(ctx, body) {
  for (const w of body.wheels) drawWheel(ctx, { hub: w.hub, rim: w.rim, r: 17 });
  drawBox(ctx, body.chassis, { color: body.color, material: 'metal' });
  // a little driver cabin
  const [a, b] = body.chassis;
  const cx = (body.chassis[0].x + body.chassis[2].x) / 2;
  const cy = (body.chassis[0].y + body.chassis[2].y) / 2;
  ctx.fillStyle = '#7ec8e3';
  ctx.beginPath();
  ctx.arc(cx + 6, cy - 8, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.stroke();
  void a; void b;
}

function drawBody(ctx, body) {
  if (body.kind === 'box') drawBox(ctx, body.points, body);
  else if (body.kind === 'beam') drawBeam(ctx, body);
  else if (body.kind === 'ball') drawBall(ctx, body);
  else if (body.kind === 'wheel') drawWheel(ctx, body);
  else if (body.kind === 'car') drawCar(ctx, body);
}

function drawGround(ctx, world, time) {
  // dirt with a grass lip, and the gap the bridge challenge spans
  const dirt = ctx.createLinearGradient(0, GROUND_Y, 0, VIEW_H);
  dirt.addColorStop(0, '#8a6a44');
  dirt.addColorStop(1, '#6b4e2e');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, GROUND_Y, world.gapX0, VIEW_H - GROUND_Y);
  ctx.fillRect(world.gapX1, GROUND_Y, VIEW_W - world.gapX1, VIEW_H - GROUND_Y);
  // pit walls
  ctx.fillStyle = '#5d4226';
  ctx.fillRect(world.gapX0 - 4, GROUND_Y, 4, VIEW_H - GROUND_Y);
  ctx.fillRect(world.gapX1, GROUND_Y, 4, VIEW_H - GROUND_Y);
  // grass
  ctx.fillStyle = '#58a34c';
  ctx.fillRect(0, GROUND_Y - 6, world.gapX0, 10);
  ctx.fillRect(world.gapX1, GROUND_Y - 6, VIEW_W - world.gapX1, 10);
  // gap label
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAP — bridge it!', (world.gapX0 + world.gapX1) / 2, GROUND_Y + 34);
  // bucket (right side): an open-top bin balls can land in
  ctx.fillStyle = '#8e44ad';
  ctx.fillRect(1090, GROUND_Y - 44, 8, 44);
  ctx.fillRect(1172, GROUND_Y - 44, 8, 44);
  ctx.fillRect(1090, GROUND_Y - 8, 90, 8);
  ctx.fillStyle = '#3d2b52';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('BUCKET — land 3 balls', 1135, GROUND_Y - 54);
  // flag line (tower challenge)
  ctx.save();
  ctx.strokeStyle = '#f1c40f';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, FLAG_Y);
  ctx.lineTo(820, FLAG_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#f1c40f';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('⚑ FLAG LINE — build above it!', 70, FLAG_Y - 8);
  ctx.restore();
  void time;
}

function drawSky(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#8ec9ee');
  grad.addColorStop(0.55, '#cfe8f7');
  grad.addColorStop(1, '#f7e8c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // sun
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(1120, 84, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffedb0';
  ctx.beginPath();
  ctx.arc(1120, 84, 26, 0, Math.PI * 2);
  ctx.fill();
  // drifting clouds
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((time * 6 + i * 340) % (VIEW_W + 240)) - 120;
    const cy = 60 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 36, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // far hills
  ctx.fillStyle = '#a8c686';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.quadraticCurveTo(300, GROUND_Y - 120, 640, GROUND_Y);
  ctx.quadraticCurveTo(980, GROUND_Y - 90, VIEW_W, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function drawParticles(ctx, world) {
  for (const pt of world.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawPinned(ctx, world) {
  for (const p of world.points) {
    if (!p.pinned) continue;
    ctx.strokeStyle = '#e74c3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - 5, p.y);
    ctx.lineTo(p.x + 5, p.y);
    ctx.moveTo(p.x, p.y - 5);
    ctx.lineTo(p.x, p.y + 5);
    ctx.stroke();
  }
}

export function render(ctx, world, ui) {
  drawSky(ctx, world.time);
  drawGround(ctx, world, world.time);
  for (const body of world.bodies) drawBody(ctx, body);
  drawPinned(ctx, world);
  drawParticles(ctx, world);
  // drag ghost / aim line / grab line
  if (ui) {
    if (ui.ghost) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(ui.ghost.x, ui.ghost.y, ui.ghost.w, ui.ghost.h);
      ctx.restore();
    }
    if (ui.aim) {
      ctx.save();
      ctx.strokeStyle = '#e74c3c';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(ui.aim.x0, ui.aim.y0);
      ctx.lineTo(ui.aim.x1, ui.aim.y1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.arc(ui.aim.x1, ui.aim.y1, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (ui.grabLine) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ui.grabLine.x0, ui.grabLine.y0);
      ctx.lineTo(ui.grabLine.x1, ui.grabLine.y1);
      ctx.stroke();
      ctx.restore();
    }
    // beam preview while dragging
    if (ui.beamLine) {
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 10;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(ui.beamLine.x0, ui.beamLine.y0);
      ctx.lineTo(ui.beamLine.x1, ui.beamLine.y1);
      ctx.stroke();
      ctx.restore();
    }
  }
  // toast (challenge complete)
  if (world.toast && world.time < world.toastUntil) {
    ctx.save();
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const tw = ctx.measureText(world.toast).width + 36;
    ctx.fillRect(VIEW_W / 2 - tw / 2, 84, tw, 44);
    ctx.fillStyle = '#ffe27a';
    ctx.fillText(world.toast, VIEW_W / 2, 114);
    ctx.restore();
  }
}
