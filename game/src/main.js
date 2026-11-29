// SPANSMITH — main.js
// Game loop, build/test modes, HUD wiring, level flow, results and the demo
// presets the screenshot run uses (?demo=collapse|build|hold|sandbox).
// Every demo preset plays through the same code paths as a human player.

import { Engine, makeTruck, makeBall, checkBreaks, beamMid } from './physics.js';
import { World } from './world.js';
import { LEVELS, SANDBOX, levelById, makeGround, CLIFF_Y, VALLEY_Y } from './levels.js';
import { Renderer, spawnDust, spawnConfetti, updateParticles } from './render.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id);

export class Game {
  constructor() {
    this.canvas = $('game');
    this.renderer = new Renderer(this.canvas);
    this.sound = new SoundBank();
    this.engine = new Engine();
    this.input = new Input(this.canvas, this);
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.mode = 'menu';
    this.tool = 'wood';
    this.level = LEVELS[0];
    this.world = new World(this.level);
    this.particles = [];
    this.ghost = null;
    this.truck = null;
    this.ball = null;
    this.ballVisible = false;
    this.paused = false;
    this.showStress = true;
    this.time = 0;
    this.timeScale = 1;
    this.slowmoT = 0;
    this.testT = 0;
    this.testSnapshot = null;
    this.result = null;
    this.selectedBeam = null;
    this.totalScore = 0;
    this.demoFreeze = false;
    this.quakeScheduled = false;
    this.groundY = makeGround(this.level);
    this.bindHud();
    this.showMenu();
    this.fitCanvas();
    window.addEventListener('resize', () => this.fitCanvas());
    requestAnimationFrame((t) => this.loop(t));
  }

  // -- setup --------------------------------------------------------------

  fitCanvas() {
    // The canvas is always 1280x720 internally; CSS scales it to the window.
    const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    this.canvas.style.width = `${Math.floor(1280 * scale)}px`;
    this.canvas.style.height = `${Math.floor(720 * scale)}px`;
  }

  bindHud() {
    $('tool-wood').addEventListener('click', () => this.setTool('wood'));
    $('tool-steel').addEventListener('click', () => this.setTool('steel'));
    $('tool-cable').addEventListener('click', () => this.setTool('cable'));
    $('tool-erase').addEventListener('click', () => this.setTool('erase'));
    $('tool-undo').addEventListener('click', () => this.undo());
    $('tool-clear').addEventListener('click', () => { this.world.clear(); this.sound.erase(); this.updateHud(); });
    $('tool-test').addEventListener('click', () => this.toggleTest());
    $('tool-ball').addEventListener('click', () => this.toggleBall());
    $('tool-quake').addEventListener('click', () => this.triggerQuake());
    $('btn-sound').addEventListener('click', () => this.toggleMute());
    $('btn-pause').addEventListener('click', () => this.togglePause());
    $('btn-menu').addEventListener('click', () => this.showMenu());
    $('btn-restart').addEventListener('click', () => this.restartLevel());
    $('btn-next').addEventListener('click', () => this.nextLevel());
    $('btn-stress').addEventListener('click', () => {
      this.showStress = !this.showStress;
      $('btn-stress').textContent = this.showStress ? 'Stress: ON' : 'Stress: OFF';
      $('btn-stress').classList.toggle('active', this.showStress);
    });
    for (const btn of document.querySelectorAll('[data-level]')) {
      btn.addEventListener('click', () => {
        this.loadLevel(btn.dataset.level);
        this.hideMenu();
      });
    }
    $('btn-sandbox').addEventListener('click', () => {
      this.loadLevel('sandbox');
      this.hideMenu();
    });
    this.setTool('wood');
  }

  // -- levels ---------------------------------------------------------------

  loadLevel(id) {
    this.level = levelById(id);
    this.world = new World(this.level);
    this.groundY = makeGround(this.level);
    this.mode = 'build';
    this.truck = null;
    this.ball = null;
    this.ballVisible = false;
    this.particles = [];
    this.result = null;
    this.testT = 0;
    this.timeScale = 1;
    this.slowmoT = 0;
    this.quakeScheduled = false;
    this.engine = new Engine();
    $('banner').classList.add('hidden');
    $('level-name').textContent = this.level.name;
    $('hint').textContent = this.level.hint;
    this.updateHud();
    this.updateZoomLabel();
  }

  nextLevel() {
    const i = LEVELS.findIndex((l) => l.id === this.level.id);
    if (i === -1 || i === LEVELS.length - 1) { this.loadLevel('sandbox'); return; }
    this.loadLevel(LEVELS[i + 1].id);
  }

  restartLevel() {
    this.loadLevel(this.level.id);
  }

  showMenu() {
    $('menu').classList.remove('hidden');
    this.mode = 'menu';
    this.sound.stopEngine();
  }

  hideMenu() {
    $('menu').classList.add('hidden');
    if (this.mode === 'menu') this.mode = 'build';
  }

  // -- tools ----------------------------------------------------------------

  setTool(tool) {
    this.tool = tool;
    for (const t of ['wood', 'steel', 'cable', 'erase']) {
      $(`tool-${t}`).classList.toggle('active', t === tool);
    }
    this.updateGhost(null, null);
  }

  updateGhost(start, end) {
    this.ghost = start && end ? this.input.ghostInfo(start, end) : null;
  }

  updateZoomLabel() {
    $('zoom-label').textContent = `${Math.round(this.camera.zoom * 100)}%`;
  }

  placeBeam(a, b) {
    if (this.mode !== 'build') return;
    const material = this.tool === 'erase' ? 'wood' : this.tool;
    const res = this.world.addBeam(a, b, material);
    if (res.ok) {
      this.sound.place();
      this.updateHud();
    } else if (res.reason === 'over-budget') {
      this.sound.denied();
      this.flashHint('OVER BUDGET — erase something or build cheaper!');
      this.renderer.addShake(4);
    } else if (res.reason === 'too-long') {
      this.sound.denied();
      this.flashHint('Beam too long — build in shorter spans.');
    }
  }

  eraseBeam(beam) {
    if (this.world.removeBeam(beam)) {
      this.sound.erase();
      this.selectedBeam = null;
      this.updateHud();
    }
  }

  undo() {
    if (this.world.undo()) { this.sound.click(); this.updateHud(); }
  }

  flashHint(text) {
    const h = $('hint');
    h.textContent = text;
    h.classList.add('warn');
    setTimeout(() => { h.classList.remove('warn'); h.textContent = this.level.hint; }, 2200);
  }

  // -- test mode --------------------------------------------------------------

  snapshotStructure() {
    return {
      beams: this.world.beams.map((b) => ({ beam: b, broken: b.broken })),
      spent: this.world.spent,
    };
  }

  restoreStructure() {
    if (!this.testSnapshot) return;
    for (const { beam, broken } of this.testSnapshot.beams) beam.broken = broken;
    this.world.spent = this.testSnapshot.spent;
    this.testSnapshot = null;
  }

  toggleTest() {
    if (this.mode === 'build') this.startTest();
    else if (this.mode === 'test') this.backToBuild();
  }

  startTest() {
    if (this.world.beams.length === 0 && this.level.goal !== 'sandbox') {
      this.flashHint('Build something first — drag from an anchor!');
      return;
    }
    if (this.level.goal === 'tower' && this.world.topHeight < this.level.towerHeight) {
      this.flashHint(`Tower too short — build to ${this.level.towerHeight / 40} m first!`);
      return;
    }
    this.testSnapshot = this.snapshotStructure();
    this.mode = 'test';
    this.result = null;
    this.testT = 0;
    this.slowmoT = 0;
    this.timeScale = 1;
    this.engine = new Engine();
    const s = this.level.truckStart;
    this.truck = makeTruck(s.x, s.y, !!this.level.heavyTruck);
    if (this.level.goal === 'tower') {
      this.towerStartHeight = this.world.topHeight;
      this.engine.startQuake(3);
      this.sound.boom();
    }
    if (this.level.quakeMidCross) this.quakeScheduled = true;
    this.sound.startEngine();
    $('banner').classList.add('hidden');
    $('tool-test').textContent = '■ STOP TEST';
    $('mode-label').textContent = 'TEST';
    $('mode-label').classList.add('testing');
    this.updateHud();
  }

  backToBuild() {
    this.restoreStructure();
    this.mode = 'build';
    this.truck = null;
    this.sound.stopEngine();
    $('tool-test').textContent = '▶ TEST';
    $('mode-label').textContent = 'BUILD';
    $('mode-label').classList.remove('testing');
    $('banner').classList.add('hidden');
    this.result = null;
    this.updateHud();
  }

  toggleBall() {
    if (this.ballVisible) {
      this.ballVisible = false;
      this.ball = null;
      $('tool-ball').classList.remove('active');
      return;
    }
    const pivot = { x: 1060, y: 190, fx: 1060, fy: 190, fixed: true, mass: 1, radius: 4, kind: 'anchor', px: 1060, py: 190 };
    this.ball = makeBall(1060, 330, pivot);
    this.ballVisible = true;
    $('tool-ball').classList.add('active');
    this.sound.click();
  }

  triggerQuake() {
    this.engine.startQuake(3);
    this.renderer.addShake(10);
    this.sound.boom();
    if (this.mode === 'build' && this.level.goal === 'tower' && this.world.topHeight > 0) {
      this.startTest();
    }
  }

  togglePause() {
    this.paused = !this.paused;
    $('btn-pause').textContent = this.paused ? '▶ Resume' : '⏸ Pause';
  }

  toggleMute() {
    this.sound.setMuted(!this.sound.muted);
    $('btn-sound').textContent = this.sound.muted ? '🔇 Muted' : '🔊 Sound';
  }

  // -- physics --------------------------------------------------------------

  physicsState() {
    const points = [...this.world.points];
    const constraints = [...this.world.beams];
    if (this.truck) {
      points.push(...this.truck.points);
      constraints.push(...this.truck.links);
    }
    if (this.ballVisible && this.ball) {
      points.push(this.ball.ball);
      constraints.push(this.ball.chain);
    }
    return { points, constraints, groundY: this.groundY };
  }

  stepPhysics() {
    const state = this.physicsState();
    this.engine.step(state);
    // Drive the truck: wheels chase a target speed while testing.
    if (this.truck && this.mode === 'test') {
      const target = 1.7;
      for (const w of this.truck.points.slice(0, 2)) {
        const vx = w.x - w.px;
        w.px = w.x - (vx + (target - vx) * 0.12);
      }
      this.sound.setEngine(Math.min(1, Math.abs(this.truck.points[0].x - this.truck.points[0].px) / 2));
      // Mid-crossing quake on Storm Pass.
      if (this.quakeScheduled && this.truck.points[1].x > (this.level.gapStart + this.level.gapEnd) / 2) {
        this.quakeScheduled = false;
        this.engine.startQuake(3);
        this.renderer.addShake(10);
        this.sound.boom();
      }
    }
    // Breaks: strain over the material limit snaps the beam.
    const broken = checkBreaks(this.world.beams, (beam) => {
      const mid = beamMid(beam);
      spawnDust(this, mid.x, mid.y, 14);
      this.renderer.addShake(7);
      this.sound.breakSnap();
      if (this.slowmoT <= 0) {
        this.slowmoT = 72; // 1.2 s of slow motion on the first break
        this.timeScale = 0.35;
      }
    });
    if (broken.length > 0 && this.mode === 'test') {
      this.renderer.slowmo = 1;
    }
    // Creaks as the most-loaded beam nears its limit.
    const maxStrain = this.world.maxStrain;
    if (maxStrain > 0.05) this.sound.creak(Math.min(1, maxStrain));
    // Ball smashes: a fast ball hitting a beam adds a shock load to it —
    // a hard swing can snap wood outright.
    if (this.ballVisible && this.ball) {
      const b = this.ball.ball;
      const speed = Math.hypot(b.x - b.px, b.y - b.py);
      if (speed > 6) {
        for (const beam of this.world.beams) {
          if (beam.broken) continue;
          const mid = beamMid(beam);
          if (Math.hypot(b.x - mid.x, b.y - mid.y) < 60) {
            beam.load += speed * 0.0025;
          }
        }
      }
    }
    if (this.slowmoT > 0) {
      this.slowmoT -= 1;
      if (this.slowmoT <= 0) { this.timeScale = 1; this.renderer.slowmo = 0; }
    }
    this.renderer.slowmo = this.slowmoT > 0 ? 1 : Math.max(0, this.renderer.slowmo - 0.05);
  }

  checkTestEnd() {
    if (this.mode !== 'test' || this.result) return;
    this.testT += 1 / 60;
    const level = this.level;
    if (level.goal === 'cross') {
      const wf = this.truck.points[1];
      const wr = this.truck.points[0];
      if (wf.x > level.gapEnd + 30 && wf.y < CLIFF_Y + 40) {
        this.endTest(true, 'crossed');
        return;
      }
      if (wr.y > VALLEY_Y - 20 || wf.y > VALLEY_Y - 20 || this.testT > 25) {
        this.endTest(false, 'fell');
        return;
      }
    } else if (level.goal === 'tower') {
      if (this.engine.quakeT <= 0 && this.testT > 4) {
        const held = this.world.topHeight >= this.towerStartHeight * 0.7;
        this.endTest(held, held ? 'stood' : 'toppled');
        return;
      }
      if (this.testT > 25) { this.endTest(false, 'timeout'); }
    } else if (level.goal === 'sandbox') {
      // No fail state: the player tests freely until they stop.
      if (this.testT > 30) this.backToBuild();
    }
  }

  endTest(held, how) {
    const res = this.world.finishTest(held, this.testT);
    this.result = { held, how, ...res };
    this.sound.stopEngine();
    const banner = $('banner');
    banner.classList.remove('hidden', 'win', 'lose');
    if (held) {
      banner.classList.add('win');
      const stars = '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars);
      banner.innerHTML = `<div class="banner-big">HELD! ${stars}</div>
        <div class="banner-sub">cost $${res.cost} / budget $${this.level.budget} — score +${res.score}</div>`;
      this.sound.fanfare();
      spawnConfetti(this, 640, 300, 70);
      this.totalScore += res.score;
    } else {
      banner.classList.add('lose');
      const pct = how === 'fell' ? Math.round(Math.min(100, (this.truck.points[1].x / (this.level.gapEnd + 30)) * 100)) : 0;
      banner.innerHTML = `<div class="banner-big">COLLAPSED${pct ? ` at ${pct}%` : ''}</div>
        <div class="banner-sub">Rebuild it cheaper, stronger — press R to restart</div>`;
      this.sound.boom();
      this.renderer.addShake(12);
    }
    this.updateHud();
    // Freeze the result on screen for a beat, then keep simulating the rubble.
    setTimeout(() => { if (this.mode === 'test') this.mode = 'done'; }, 2600);
  }

  // -- HUD --------------------------------------------------------------------

  updateHud() {
    const w = this.world;
    $('budget-fill').style.width = Number.isFinite(this.level.budget)
      ? `${Math.min(100, (w.spent / this.level.budget) * 100)}%`
      : '0%';
    $('budget-text').textContent = Number.isFinite(this.level.budget)
      ? `$${w.spent} / $${this.level.budget}`
      : `$${w.spent} — unlimited`;
    $('budget-fill').classList.toggle('over', Number.isFinite(this.level.budget) && w.spent > this.level.budget * 0.85);
    const stars = ['l1', 'l2', 'l3', 'l4', 'l5'].map((id) => (w.best[id]?.stars ?? 0));
    $('stars').textContent = `★ ${stars.reduce((a, b) => a + b, 0)}/15`;
    $('score').textContent = `Score ${this.totalScore}`;
    $('beams-count').textContent = `${w.liveBeams.length} beams · ${w.brokenCount} broken`;
    $('mode-label').textContent = this.mode === 'test' ? 'TEST' : this.mode === 'done' ? 'RESULT' : 'BUILD';
  }

  // -- loop ---------------------------------------------------------------------

  loop(t) {
    requestAnimationFrame((nt) => this.loop(nt));
    if (this.paused || this.demoFreeze) {
      this.renderer.draw(this.renderState(), 0);
      return;
    }
    const dt = 1 / 60;
    if (this.mode === 'test' || this.mode === 'done' || this.ballVisible) {
      // Slow motion: step the physics every third frame while slowed.
      this.frame = (this.frame ?? 0) + 1;
      if (this.timeScale >= 1 || this.frame % 3 === 0) this.stepPhysics();
      if (this.mode === 'test') this.checkTestEnd();
    }
    updateParticles(this);
    this.time += dt * this.timeScale;
    this.renderer.draw(this.renderState(), dt);
  }

  renderState() {
    return {
      world: this.world,
      time: this.time,
      mode: this.mode,
      ghost: this.ghost,
      truck: this.truck,
      ball: this.ballVisible ? this.ball : null,
      particles: this.particles,
      showStress: this.showStress,
      camera: this.camera,
      spawnParticle: (x, y, kind) => {
        this.particles.push({ kind, x, y, vx: (Math.random() - 0.5) * 2, vy: -Math.random() * 1.5, size: 3 + Math.random() * 4, life: 40, maxLife: 40, rot: 0 });
      },
    };
  }

  // -- demo presets (screenshot run) -------------------------------------------

  // Build a preset structure through the real addBeam path, then run the test
  // synchronously until the interesting moment. Used only with ?demo=.
  runDemo(kind) {
    // NOTE: loadLevel() replaces this.world, so preset beams must be added
    // to the world created by loadLevel — resolve it after each load.
    const beam = (x1, y1, x2, y2, mat) => {
      const W = this.world;
      const a = W.jointAt(W.snapPoint(x1, y1));
      const b = W.jointAt(W.snapPoint(x2, y2));
      W.addBeam(a, b, mat);
    };
    if (kind === 'collapse') {
      this.loadLevel('l1');
      // A flat, untriangulated wood deck: the mid joint has nothing under it,
      // so the truck's weight folds the deck and snaps the beams.
      beam(480, 520, 600, 520, 'wood');
      beam(600, 520, 720, 520, 'wood');
      this.hideMenu();
      this.startTest();
      // Run until the truck actually falls and the COLLAPSED banner is up.
      this.runUntil(() => !!this.result, 1500);
      this.demoFreeze = true;
      this.renderer.draw(this.renderState(), 0);
    } else if (kind === 'build') {
      this.loadLevel('l2');
      beam(430, 520, 560, 460, 'wood');
      beam(560, 460, 690, 520, 'wood');
      beam(430, 520, 560, 520, 'steel');
      beam(560, 520, 690, 520, 'steel');
      beam(430, 450, 560, 460, 'cable');
      beam(810, 450, 690, 520, 'cable');
      this.hideMenu();
      // Ghost beam preview: the next beam the player is about to place.
      this.ghost = { visible: true, x1: 690, y1: 520, x2: 810, y2: 520, valid: true, reason: '', cost: 30, materialName: 'Steel' };
      this.demoFreeze = true;
      this.renderer.draw(this.renderState(), 0);
    } else if (kind === 'hold') {
      this.loadLevel('l1');
      // Triangulated steel deck with the bracing UNDER the deck, so the
      // truck's path stays clear — this one holds.
      beam(480, 520, 600, 520, 'steel');
      beam(600, 520, 720, 520, 'steel');
      beam(480, 520, 600, 580, 'wood');
      beam(720, 520, 600, 580, 'wood');
      beam(600, 580, 600, 520, 'wood');
      this.hideMenu();
      this.startTest();
      this.runUntil(() => this.result && this.result.held, 1200);
      this.demoFreeze = true;
      this.renderer.draw(this.renderState(), 0);
    } else if (kind === 'sandbox') {
      this.loadLevel('sandbox');
      // A wild crane + hanging platform, all three materials at once.
      beam(380, 520, 520, 380, 'wood');
      beam(520, 380, 640, 380, 'steel');
      beam(640, 380, 760, 520, 'wood');
      beam(520, 380, 640, 520, 'cable');
      beam(640, 380, 640, 520, 'cable');
      beam(520, 380, 520, 520, 'wood');
      beam(640, 520, 760, 520, 'steel');
      this.hideMenu();
      this.toggleBall();
      // Swing the ball: pull it left and let it fly.
      const b = this.ball.ball;
      b.x = 880; b.y = 420; b.px = 900; b.py = 400;
      this.startTest();
      // Let the ball swing and the truck roll for ~2.5 s of sim time.
      for (let i = 0; i < 150; i++) {
        this.stepPhysics();
        this.time += 1 / 60;
        updateParticles(this);
      }
      spawnDust(this, 640, 520, 12);
      this.demoFreeze = true;
      this.renderer.draw(this.renderState(), 0);
    }
    this.updateHud();
  }

  runUntil(pred, maxSteps) {
    for (let i = 0; i < maxSteps; i++) {
      if (this.mode === 'test' || this.mode === 'done') {
        this.stepPhysics();
        this.time += 1 / 60;
        updateParticles(this);
        if (this.mode === 'test') this.checkTestEnd();
      }
      if (pred()) break;
    }
  }
}

const game = new Game();
window.__spansmith = game;

const demo = new URLSearchParams(window.location.search).get('demo');
if (demo) {
  // Let the first frame paint, then run the preset synchronously.
  setTimeout(() => game.runDemo(demo), 60);
}
