// SPANSMITH — input.js
// Mouse + keyboard for building: drag to place a beam with a live ghost
// preview, snap to grid and joints, arrow-key nudge for precise placement,
// click/Del erase, drag the wrecking ball, wheel to zoom. All coordinates are
// translated from screen space into world space (1280x720) here.

import { MATERIALS, beamCost } from './physics.js';

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.dragging = null;      // {x1,y1} world start of a beam drag
    this.ghostEnd = null;      // snapped endpoint while dragging
    this.nudge = { x: 0, y: 0 };
    this.dragBall = false;
    this.panning = false;
    this.lastMouse = { x: 0, y: 0 };
    this.bind();
  }

  toWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) / rect.width;
    const sy = (clientY - rect.top) / rect.height;
    const cam = this.game.camera;
    const wx = (sx * 1280 - 640) / cam.zoom + 640 + cam.x;
    const wy = (sy * 720 - 360) / cam.zoom + 360 + cam.y;
    return { x: wx, y: wy };
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => this.onDown(e));
    c.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.game.mode !== 'build') return;
      const w = this.toWorld(e.clientX, e.clientY);
      const beam = this.game.world.beamAt(w.x, w.y);
      if (beam) { this.game.eraseBeam(beam); }
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const cam = this.game.camera;
      cam.zoom = Math.max(0.6, Math.min(1.8, cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      this.game.updateZoomLabel();
    }, { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  onDown(e) {
    if (e.button === 1) { this.panning = true; return; }
    const w = this.toWorld(e.clientX, e.clientY);
    this.lastMouse = w;
    const game = this.game;
    // Grab the wrecking ball in sandbox / test mode when it is out.
    if (game.ball && game.ballVisible) {
      const b = game.ball.ball;
      if (Math.hypot(b.x - w.x, b.y - w.y) < 34) {
        this.dragBall = true;
        game.sound.click();
        return;
      }
    }
    if (game.mode !== 'build') return;
    if (game.tool === 'erase') {
      const beam = game.world.beamAt(w.x, w.y);
      if (beam) game.eraseBeam(beam);
      return;
    }
    const snap = game.world.snapPoint(w.x, w.y);
    this.dragging = { x1: snap.x, y1: snap.y };
    this.nudge = { x: 0, y: 0 };
    this.ghostEnd = { x: snap.x, y: snap.y };
    game.sound.click();
  }

  onMove(e) {
    const w = this.toWorld(e.clientX, e.clientY);
    const game = this.game;
    if (this.dragBall && game.ball) {
      const b = game.ball.ball;
      b.x = w.x; b.y = w.y;
      b.px = w.x; b.py = w.y;
      return;
    }
    if (this.panning) {
      game.camera.x -= (w.x - this.lastMouse.x);
      game.camera.y -= (w.y - this.lastMouse.y);
      game.camera.x = Math.max(-260, Math.min(260, game.camera.x));
      game.camera.y = Math.max(-140, Math.min(140, game.camera.y));
      this.lastMouse = w;
      return;
    }
    if (!this.dragging || game.mode !== 'build') return;
    const snap = game.world.snapPoint(w.x + this.nudge.x, w.y + this.nudge.y);
    this.ghostEnd = { x: snap.x, y: snap.y };
    game.updateGhost(this.dragging, this.ghostEnd);
  }

  onUp(e) {
    const game = this.game;
    if (this.dragBall) {
      this.dragBall = false;
      // Fling: give the ball the mouse's last velocity for a real smash.
      const w = this.toWorld(e.clientX, e.clientY);
      const b = game.ball.ball;
      b.px = b.x - (w.x - this.lastMouse.x) * 1.5;
      b.py = b.y - (w.y - this.lastMouse.y) * 1.5;
      return;
    }
    this.panning = false;
    if (!this.dragging || game.mode !== 'build') { this.dragging = null; return; }
    const w = this.toWorld(e.clientX, e.clientY);
    const snap = game.world.snapPoint(w.x + this.nudge.x, w.y + this.nudge.y);
    const aPoint = this.findOrCreate(this.dragging.x1, this.dragging.y1);
    const bPoint = snap.point ?? this.findOrCreate(snap.x, snap.y);
    game.placeBeam(aPoint, bPoint);
    this.dragging = null;
    this.ghostEnd = null;
    game.updateGhost(null, null);
  }

  findOrCreate(x, y) {
    for (const p of this.game.world.points) {
      if (Math.hypot(p.x - x, p.y - y) < 1) return p;
    }
    const snap = this.game.world.snapPoint(x, y);
    return this.game.world.jointAt(snap);
  }

  onKey(e) {
    const game = this.game;
    const tag = (e.target?.tagName ?? '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); game.undo(); }
      return;
    }
    switch (e.key) {
      case '1': game.setTool('wood'); break;
      case '2': game.setTool('steel'); break;
      case '3': game.setTool('cable'); break;
      case 'e': case 'E': game.setTool('erase'); break;
      case ' ': e.preventDefault(); game.toggleTest(); break;
      case 'r': case 'R': game.restartLevel(); break;
      case 'p': case 'P': game.togglePause(); break;
      case 'm': case 'M': game.toggleMute(); break;
      case 'q': case 'Q': game.triggerQuake(); break;
      case 'b': case 'B': game.toggleBall(); break;
      case 'f': case 'F': game.loadLevel('sandbox'); break;
      case 'l': case 'L': game.nextLevel(); break;
      case 'Delete': case 'Backspace':
        if (game.selectedBeam) game.eraseBeam(game.selectedBeam);
        break;
      case 'Escape': game.showMenu(); break;
      case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
        if (!this.dragging) break;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') this.nudge.x -= step;
        if (e.key === 'ArrowRight') this.nudge.x += step;
        if (e.key === 'ArrowUp') this.nudge.y -= step;
        if (e.key === 'ArrowDown') this.nudge.y += step;
        game.updateGhost(this.dragging, this.ghostEnd);
        break;
      }
      default: break;
    }
  }

  // Cost + validity preview for the ghost beam, for the HUD and the renderer.
  ghostInfo(start, end) {
    if (!start || !end) return null;
    const len = Math.hypot(end.x - start.x, end.y - start.y);
    const material = this.game.tool === 'erase' ? 'wood' : this.game.tool;
    const m = MATERIALS[material];
    let valid = true, reason = '';
    if (len < 12) { valid = false; reason = 'Too short'; }
    else if (len > m.maxLen) { valid = false; reason = `Too long — max ${m.maxLen / 40} m`; }
    else if (!this.game.world.canAfford(material, len)) { valid = false; reason = 'OVER BUDGET'; }
    return {
      visible: true,
      x1: start.x, y1: start.y, x2: end.x, y2: end.y,
      valid, reason,
      cost: beamCost(material, len),
      materialName: m.name,
    };
  }
}
