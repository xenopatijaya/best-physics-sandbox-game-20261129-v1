// SPANSMITH — world.js
// The structure the player builds: joints, beams, budget, undo, scoring.
// The physics engine owns motion; this file owns what the player built and
// what it is worth.

import { MATERIALS, beamCost, makePoint, makeBeam } from './physics.js';
import { starsFor, scoreFor } from './levels.js';

const SNAP_GRID = 10;
const SNAP_JOINT = 14;

export class World {
  constructor(level) {
    this.level = level;
    this.points = [];        // all verlet points: anchors + joints + truck/ball (added at test)
    this.beams = [];         // player beams (breakable constraints)
    this.anchors = [];       // fixed points the player may build from
    this.undoStack = [];
    this.spent = 0;
    this.best = loadBest();
    for (const a of level.anchors) {
      const p = makePoint(a.x, a.y, { fixed: true, kind: 'anchor' });
      this.anchors.push(p);
      this.points.push(p);
    }
  }

  // -- placement ----------------------------------------------------------

  snapPoint(x, y) {
    // Snap to an existing joint or anchor first, then to the 10 px grid.
    let best = null, bestD = SNAP_JOINT;
    for (const p of this.points) {
      if (p.kind === 'wheel' || p.kind === 'ball' || p.kind === 'truck') continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { best = p; bestD = d; }
    }
    if (best) return { x: best.x, y: best.y, point: best, snapped: true };
    return {
      x: Math.round(x / SNAP_GRID) * SNAP_GRID,
      y: Math.round(y / SNAP_GRID) * SNAP_GRID,
      point: null, snapped: false,
    };
  }

  // Find or create the joint at a snapped position. Anchors are reused as-is.
  jointAt(snap) {
    if (snap.point) return snap.point;
    const p = makePoint(snap.x, snap.y, { kind: 'joint' });
    this.points.push(p);
    return p;
  }

  canAfford(material, len) {
    if (!Number.isFinite(this.level.budget)) return true;
    return this.spent + beamCost(material, len) <= this.level.budget;
  }

  addBeam(a, b, material) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const m = MATERIALS[material];
    if (len < 12 || len > m.maxLen) return { ok: false, reason: len < 12 ? 'too-short' : 'too-long' };
    if (a === b) return { ok: false, reason: 'same-point' };
    for (const beam of this.beams) {
      if (beam.broken) continue;
      if ((beam.a === a && beam.b === b) || (beam.a === b && beam.b === a)) {
        return { ok: false, reason: 'duplicate' };
      }
    }
    const cost = beamCost(material, len);
    if (!this.canAfford(material, len)) return { ok: false, reason: 'over-budget', cost };
    const beam = makeBeam(a, b, material);
    this.beams.push(beam);
    this.spent += cost;
    this.undoStack.push({ type: 'add', beam, cost });
    this.pruneOrphans();
    return { ok: true, beam, cost };
  }

  removeBeam(beam) {
    const i = this.beams.indexOf(beam);
    if (i === -1) return false;
    const len = beam.rest;
    const refund = Math.floor(beamCost(beam.material, len) * 0.5);
    this.beams.splice(i, 1);
    this.spent = Math.max(0, this.spent - refund);
    this.undoStack.push({ type: 'remove', beam, refund });
    this.pruneOrphans();
    return true;
  }

  undo() {
    const last = this.undoStack.pop();
    if (!last) return false;
    if (last.type === 'add') {
      const i = this.beams.indexOf(last.beam);
      if (i !== -1) this.beams.splice(i, 1);
      this.spent = Math.max(0, this.spent - last.cost);
    } else if (last.type === 'remove') {
      this.beams.push(last.beam);
      this.spent += last.refund;
    } else if (last.type === 'clear') {
      this.beams = last.beams;
      this.spent = last.spent;
    }
    this.pruneOrphans();
    return true;
  }

  clear() {
    if (this.beams.length === 0) return;
    this.undoStack.push({ type: 'clear', beams: this.beams.slice(), spent: this.spent });
    this.beams = [];
    this.spent = 0;
    this.pruneOrphans();
  }

  // Drop joints nothing connects to (except anchors) so the world stays clean.
  pruneOrphans() {
    const used = new Set(this.anchors);
    for (const b of this.beams) { used.add(b.a); used.add(b.b); }
    this.points = this.points.filter((p) =>
      p.fixed || p.kind === 'anchor' || used.has(p) || p.kind === 'wheel' || p.kind === 'ball' || p.kind === 'truck');
  }

  // -- queries ------------------------------------------------------------

  beamAt(x, y, maxDist = 8) {
    let best = null, bestD = maxDist;
    for (const b of this.beams) {
      if (b.broken) continue;
      const d = distToSegment(x, y, b.a, b.b);
      if (d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  get constraints() {
    return this.beams;
  }

  get liveBeams() {
    return this.beams.filter((b) => !b.broken);
  }

  get brokenCount() {
    return this.beams.filter((b) => b.broken).length;
  }

  get maxStrain() {
    let m = 0;
    for (const b of this.beams) if (!b.broken) m = Math.max(m, b.strain);
    return m;
  }

  get topHeight() {
    // Highest live structure point above the cliff top, in px.
    let top = Infinity;
    for (const b of this.beams) {
      if (b.broken) continue;
      top = Math.min(top, b.a.y, b.b.y);
    }
    return top === Infinity ? 0 : Math.max(0, 520 - top);
  }

  // -- results ------------------------------------------------------------

  finishTest(held, seconds) {
    const stars = starsFor(this.level, this.spent, held);
    const score = scoreFor(this.level, this.spent, held, seconds);
    const key = this.level.id;
    const prev = this.best[key];
    if (held && (!prev || this.spent < prev.cost)) {
      this.best[key] = { cost: this.spent, stars, score };
      saveBest(this.best);
    }
    return { stars, score, cost: this.spent, best: this.best[key] };
  }
}

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 0.0001;
  let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + dx * t, y = a.y + dy * t;
  return Math.hypot(px - x, py - y);
}

const BEST_KEY = 'spansmith-best-v1';

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveBest(best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Storage unavailable (headless / private mode) — best costs just do not persist.
  }
}
