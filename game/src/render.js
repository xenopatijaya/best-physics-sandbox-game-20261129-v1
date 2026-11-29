// SPANSMITH — render.js
// Canvas rendering: sky + parallax hills + drifting clouds, textured ground
// and cliffs, material-textured beams coloured by stress, the truck, the crane
// and wrecking ball, dust/confetti particles, screen shake and slow-mo tint.
// Everything is drawn procedurally — no images, no network.

import { CLIFF_Y, VALLEY_Y } from './levels.js';
import { MATERIALS } from './physics.js';
import { beamMid } from './physics.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.shake = 0;          // px of screen shake, decays each frame
    this.slowmo = 0;         // 0..1, tints the scene while time is slowed
    this.clouds = [];
    for (let i = 0; i < 7; i++) {
      this.clouds.push({ x: Math.random() * 1280, y: 40 + Math.random() * 130, s: 0.6 + Math.random() * 0.9, v: 4 + Math.random() * 7 });
    }
    this.birds = [];
    for (let i = 0; i < 4; i++) {
      this.birds.push({ x: Math.random() * 1280, y: 70 + Math.random() * 120, v: 22 + Math.random() * 18, ph: Math.random() * 6 });
    }
  }

  addShake(amount) { this.shake = Math.min(18, this.shake + amount); }

  draw(state, dt) {
    const ctx = this.ctx;
    const W = 1280, H = 720;
    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.88;
    }
    this.drawSky(ctx, W, H, state.time);
    this.drawHills(ctx, W, H, state.camera);
    this.drawGround(ctx, W, H, state);
    this.drawAnchors(ctx, state);
    this.drawBeams(ctx, state);
    this.drawGhost(ctx, state);
    this.drawTruck(ctx, state);
    this.drawBall(ctx, state);
    this.drawParticles(ctx, state);
    if (this.slowmo > 0.02) {
      ctx.fillStyle = `rgba(20, 30, 60, ${0.18 * this.slowmo})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    ctx.restore();
  }

  drawSky(ctx, W, H, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7ec3ee');
    sky.addColorStop(0.55, '#bfe3f7');
    sky.addColorStop(0.75, '#e8f4e2');
    sky.addColorStop(1, '#f7ecd2');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Sun with a soft halo.
    const sx = 1120, sy = 86;
    const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 90);
    halo.addColorStop(0, 'rgba(255, 244, 190, 0.95)');
    halo.addColorStop(0.35, 'rgba(255, 230, 140, 0.55)');
    halo.addColorStop(1, 'rgba(255, 230, 140, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 100, sy - 100, 200, 200);
    ctx.fillStyle = '#ffdf6b';
    ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const c of this.clouds) {
      c.x += c.v * 0.016;
      if (c.x > W + 120) c.x = -120;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 52 * c.s, 17 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 34 * c.s, c.y + 5, 34 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 36 * c.s, c.y + 6, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Birds: two flapping strokes each.
    ctx.strokeStyle = 'rgba(40, 60, 80, 0.75)';
    ctx.lineWidth = 2;
    for (const b of this.birds) {
      b.x += b.v * 0.016;
      if (b.x > W + 30) { b.x = -30; b.y = 60 + Math.random() * 130; }
      const flap = Math.sin(time * 6 + b.ph) * 4;
      ctx.beginPath();
      ctx.moveTo(b.x - 9, b.y + flap);
      ctx.quadraticCurveTo(b.x - 3, b.y - 3, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 3, b.y - 3, b.x + 9, b.y + flap);
      ctx.stroke();
    }
  }

  drawHills(ctx, W, H, camera) {
    // Two parallax hill layers behind the cliffs.
    const layers = [
      { color: '#a8cf9a', base: 470, amp: 46, speed: 0.25 },
      { color: '#8abb7f', base: 500, amp: 34, speed: 0.5 },
    ];
    for (const L of layers) {
      ctx.fillStyle = L.color;
      ctx.beginPath();
      ctx.moveTo(-20, H);
      for (let x = -20; x <= W + 20; x += 20) {
        const wx = x + (camera?.x ?? 0) * L.speed;
        const y = L.base + Math.sin(wx * 0.006) * L.amp + Math.sin(wx * 0.013 + 2) * L.amp * 0.4;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 20, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawGround(ctx, W, H, state) {
    const level = state.world.level;
    const gy = CLIFF_Y, vy = VALLEY_Y;
    // Valley floor.
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(-20, vy, W + 40, H - vy + 20);
    ctx.fillStyle = '#5d8a4a';
    ctx.fillRect(-20, vy, W + 40, 10);
    // Cliff faces: dirt with strata lines, grassy tops.
    for (const [x0, x1] of [[-20, level.gapStart], [level.gapEnd, W + 20]]) {
      ctx.fillStyle = '#8a6a44';
      ctx.fillRect(x0, gy, x1 - x0, vy - gy + 20);
      ctx.fillStyle = '#6b4f2e';
      for (let y = gy + 26; y < vy; y += 30) {
        ctx.fillRect(x0, y, x1 - x0, 4);
      }
      // Grassy top with tufts.
      ctx.fillStyle = '#69a854';
      ctx.fillRect(x0, gy - 6, x1 - x0, 12);
      ctx.fillStyle = '#4e8a3c';
      for (let x = x0 + 8; x < x1; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, gy - 4); ctx.lineTo(x + 5, gy - 14); ctx.lineTo(x + 10, gy - 4);
        ctx.closePath(); ctx.fill();
      }
      // Cliff edge highlight.
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x0, gy - 6, x1 - x0, 2);
    }
    // Valley rubble + a few stones.
    ctx.fillStyle = '#5d4630';
    for (const [x, r] of [[300, 9], [560, 7], [980, 11], [1150, 8]]) {
      ctx.beginPath(); ctx.arc(x, vy + 4, r, Math.PI, 0); ctx.fill();
    }
  }

  drawAnchors(ctx, state) {
    for (const p of state.world.anchors) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#3f4a56';
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c8d2dc';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3f4a56';
      ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  stressColor(strain, material) {
    // strain is already the load as a fraction of the material's break limit:
    // green -> yellow -> orange -> red as it nears 1.0 (the snap point).
    const t = Math.min(1, strain);
    if (t < 0.35) return '#3fae5a';
    if (t < 0.6) return '#e8c832';
    if (t < 0.85) return '#ef8f2a';
    return '#e5382a';
  }

  drawBeams(ctx, state) {
    const showStress = state.showStress;
    for (const b of state.world.beams) {
      if (b.broken) continue;
      const m = MATERIALS[b.material];
      const dx = b.b.x - b.a.x, dy = b.b.y - b.a.y;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(b.a.x, b.a.y);
      ctx.rotate(ang);
      // Body with a procedural texture per material.
      if (b.material === 'wood') {
        ctx.fillStyle = m.color;
        ctx.fillRect(0, -m.width / 2, len, m.width);
        ctx.strokeStyle = 'rgba(90, 55, 15, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -1.5); ctx.lineTo(len, -1.5);
        ctx.moveTo(0, 1.5); ctx.lineTo(len, 1.5);
        ctx.stroke();
        ctx.fillStyle = m.dark;
        ctx.fillRect(0, -m.width / 2, 3, m.width);
        ctx.fillRect(len - 3, -m.width / 2, 3, m.width);
      } else if (b.material === 'steel') {
        const grad = ctx.createLinearGradient(0, -m.width / 2, 0, m.width / 2);
        grad.addColorStop(0, '#d7dee6');
        grad.addColorStop(0.5, m.color);
        grad.addColorStop(1, m.dark);
        ctx.fillStyle = grad;
        ctx.fillRect(0, -m.width / 2, len, m.width);
        ctx.fillStyle = '#3f4a56';
        for (let x = 8; x < len - 4; x += 26) {
          ctx.beginPath(); ctx.arc(x, 0, 1.6, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // Cable: twisted rope — two offset sine strokes.
        ctx.strokeStyle = m.dark;
        ctx.lineWidth = m.width;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let x = 0; x <= len; x += 4) {
          const y = Math.sin(x * 0.5) * 1.2;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // Stress glow: a coloured core that brightens as the beam loads.
      if (showStress && b.strain > 0.02) {
        ctx.strokeStyle = this.stressColor(b.strain, b.material);
        ctx.globalAlpha = 0.35 + 0.55 * Math.min(1, b.strain);
        ctx.lineWidth = Math.max(2, m.width - 2);
        ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(len - 2, 0); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // Joint bolts at both ends.
      for (const p of [b.a, b.b]) {
        if (p.kind === 'anchor') continue;
        ctx.fillStyle = '#2f3842';
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8edf2';
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawGhost(ctx, state) {
    const g = state.ghost;
    if (!g || !g.visible) return;
    const len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = g.valid ? '#ffffff' : '#ff4d4d';
    ctx.lineWidth = 5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = g.valid ? '#ffffff' : '#ff4d4d';
    ctx.beginPath(); ctx.arc(g.x2, g.y2, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c2b3a';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const label = `${g.materialName} — ${Math.round(len / 40 * 10) / 10} m · $${g.cost}`;
    ctx.fillText(label, g.x2 + 12, g.y2 - 12);
    if (!g.valid && g.reason) {
      ctx.fillStyle = '#ff4d4d';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(g.reason, g.x2 + 12, g.y2 + 18);
    }
    ctx.restore();
  }

  drawTruck(ctx, state) {
    const truck = state.truck;
    if (!truck) return;
    const [wr, wf, cr, cf] = truck.points;
    ctx.save();
    // Dust trail under the wheels.
    if (state.mode === 'test' && Math.random() < 0.5) {
      state.spawnParticle(wr.x - 8, wr.y + 10, 'dust');
    }
    // Chassis: a little flatbed hauler with a cab.
    ctx.strokeStyle = '#22303e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cr.x, cr.y); ctx.lineTo(cf.x, cf.y);
    ctx.stroke();
    ctx.fillStyle = truck.heavy ? '#c2571f' : '#2f7fc2';
    ctx.beginPath();
    ctx.moveTo(cr.x - 4, cr.y - 4);
    ctx.lineTo(cf.x + 26, cf.y - 4);
    ctx.lineTo(cf.x + 26, cf.y - 22);
    ctx.lineTo(cf.x + 6, cf.y - 22);
    ctx.lineTo(cf.x - 2, cf.y - 12);
    ctx.lineTo(cr.x - 4, cr.y - 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#bfe3f7';
    ctx.fillRect(cf.x + 8, cf.y - 20, 14, 10);
    // Wheels with spinning spokes.
    for (const w of [wr, wf]) {
      ctx.fillStyle = '#1c2733';
      ctx.beginPath(); ctx.arc(w.x, w.y, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8b98a5';
      ctx.beginPath(); ctx.arc(w.x, w.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d7dee6';
      ctx.lineWidth = 2;
      const a = state.time * 8;
      ctx.beginPath();
      ctx.moveTo(w.x - Math.cos(a) * 11, w.y - Math.sin(a) * 11);
      ctx.lineTo(w.x + Math.cos(a) * 11, w.y + Math.sin(a) * 11);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawBall(ctx, state) {
    const ball = state.ball;
    if (!ball) return;
    const { pivot } = ball;
    ctx.save();
    // Crane mast on the right cliff + jib to the pivot.
    const mastX = 1180, mastBase = 520;
    ctx.strokeStyle = '#3a3f46';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(mastX, mastBase); ctx.lineTo(mastX, 150); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(mastX, 150); ctx.lineTo(pivot.x, pivot.y); ctx.stroke();
    ctx.fillStyle = '#3a3f46';
    ctx.fillRect(mastX - 26, mastBase - 8, 52, 8);
    // Chain.
    ctx.strokeStyle = '#5a636e';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(pivot.x, pivot.y); ctx.lineTo(ball.ball.x, ball.ball.y); ctx.stroke();
    // The ball itself: dark steel with hazard band.
    const b = ball.ball;
    const grad = ctx.createRadialGradient(b.x - 7, b.y - 8, 3, b.x, b.y, 23);
    grad.addColorStop(0, '#7d8894');
    grad.addColorStop(0.6, '#3c444e');
    grad.addColorStop(1, '#222a33');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(b.x, b.y, 22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8c832';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(b.x, b.y, 17, 0.4, Math.PI - 0.4); ctx.stroke();
    ctx.restore();
  }

  drawParticles(ctx, state) {
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(160, 140, 110, ${0.7 * a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + (1 - a) * 1.6), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a;
        ctx.fillRect(-4, -2, 8, 4);
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255, 200, 80, ${a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

export function spawnDust(state, x, y, n = 10) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      kind: 'dust',
      x: x + (Math.random() - 0.5) * 20,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 2.4,
      vy: -Math.random() * 1.6 - 0.3,
      size: 3 + Math.random() * 5,
      life: 40 + Math.random() * 30,
      maxLife: 70,
      rot: 0,
    });
  }
}

export function spawnConfetti(state, x, y, n = 60) {
  const colors = ['#e5382a', '#e8c832', '#3fae5a', '#2f7fc2', '#9b5de5', '#ef8f2a'];
  for (let i = 0; i < n; i++) {
    state.particles.push({
      kind: 'confetti',
      x: x + (Math.random() - 0.5) * 120,
      y: y - Math.random() * 40,
      vx: (Math.random() - 0.5) * 3,
      vy: -2 - Math.random() * 3,
      size: 4,
      life: 90 + Math.random() * 40,
      maxLife: 130,
      rot: Math.random() * Math.PI,
      color: colors[i % colors.length],
    });
  }
}

export function updateParticles(state) {
  for (const p of state.particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.kind === 'confetti' ? 0.06 : 0.02;
    p.vx *= 0.985;
    p.rot += 0.08;
    p.life -= 1;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}
