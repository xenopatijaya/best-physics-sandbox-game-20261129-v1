// SPANSMITH — physics.js
// Hand-written 2D verlet engine: point masses + breakable distance constraints.
// No library, no network. Pure canvas game physics, written fresh in this session.

export const MATERIALS = {
  wood:  { name: 'Wood',  pricePerM: 10, breakStrain: 0.10, breakLoad: 0.02, maxLen: 260, color: '#b07a3e', dark: '#7d5426', width: 7, tensionOnly: false },
  steel: { name: 'Steel', pricePerM: 35, breakStrain: 0.32, breakLoad: 0.06, maxLen: 320, color: '#9aa7b5', dark: '#5d6b7a', width: 6, tensionOnly: false },
  cable: { name: 'Cable', pricePerM: 8,  breakStrain: 0.24, breakLoad: 0.035, maxLen: 420, color: '#c9a35a', dark: '#8a6d2f', width: 3, tensionOnly: true },
};

// 1 metre of structure = 40 px, so a $10/m wood beam of 200 px costs $50.
export const PX_PER_M = 40;

export function beamCost(material, lengthPx) {
  const m = MATERIALS[material];
  return Math.max(1, Math.round((lengthPx / PX_PER_M) * m.pricePerM));
}

export function makePoint(x, y, opts = {}) {
  return {
    x, y, px: x, py: y,
    fx: x, fy: y,           // fixed home (anchors snap back here)
    fixed: !!opts.fixed,
    mass: opts.mass ?? 1,
    radius: opts.radius ?? 4,
    kind: opts.kind ?? 'joint',
    label: opts.label ?? '',
  };
}

export function makeBeam(a, b, material) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rest = Math.hypot(dx, dy);
  return {
    a, b, material,
    rest,
    strain: 0,              // sustained load, 0..~1.2 of the break limit (drives colour + breaks)
    load: 0,                // smoothed pre-solve stretch, the beam's real burden
    broken: false,
    id: Math.random().toString(36).slice(2, 9),
    age: 0,
  };
}

// A rigid little body: 4 points + 6 unbreakable constraints (fully triangulated).
export function makeTruck(x, y, heavy) {
  const m = heavy ? 2.2 : 1.4;
  const wRear = makePoint(x, y, { mass: m, radius: 14, kind: 'wheel' });
  const wFront = makePoint(x + 64, y, { mass: m, radius: 14, kind: 'wheel' });
  const cRear = makePoint(x + 6, y - 26, { mass: m * 0.6, radius: 5, kind: 'truck' });
  const cFront = makePoint(x + 58, y - 26, { mass: m * 0.6, radius: 5, kind: 'truck' });
  const pts = [wRear, wFront, cRear, cFront];
  const links = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[j].x - pts[i].x, dy = pts[j].y - pts[i].y;
      links.push({ a: pts[i], b: pts[j], rest: Math.hypot(dx, dy), rigid: true, strain: 0 });
    }
  }
  return { points: pts, links, heavy: !!heavy, speed: 0, crossed: false, fell: false };
}

export function makeBall(x, y, pivot) {
  const ball = makePoint(x, y, { mass: 9, radius: 22, kind: 'ball' });
  const dx = ball.x - pivot.x, dy = ball.y - pivot.y;
  const chain = { a: pivot, b: ball, rest: Math.hypot(dx, dy), rigid: true, strain: 0, chain: true };
  return { ball, pivot, chain };
}

// ------------------------------------------------------------------ engine

export class Engine {
  constructor() {
    this.gravity = 0.42;      // px per step^2 at 60 Hz
    this.damping = 0.999;
    this.iterations = 16;      // stiff: a structure at rest hangs true, only real loads bend it
    this.substeps = 2;
    this.time = 0;
    this.quake = 0;           // 0..1 envelope while shaking
    this.quakeT = 0;
    this.wind = 0;            // gentle horizontal gusts, px/step^2
    this.windT = 0;
  }

  startQuake(seconds = 3) {
    this.quake = 1;
    this.quakeT = seconds * 60;
  }

  // One fixed 1/60 s step, split into substeps for stability.
  step(state) {
    const dt = 1 / this.substeps;
    for (let s = 0; s < this.substeps; s++) this.substep(state, dt);
    this.time += 1 / 60;
    if (this.quakeT > 0) {
      this.quakeT -= 1;
      if (this.quakeT <= 0) this.quake = 0;
    }
    this.windT += 1 / 60;
    this.wind = Math.sin(this.windT * 0.6) * 0.02 + Math.sin(this.windT * 1.7) * 0.008;
  }

  substep(state, dt) {
    const grav = this.gravity * dt;
    const quakeAcc = this.quake > 0
      ? Math.sin(this.time * 2 * Math.PI * 2.1) * 0.10 * this.quake * dt
      : 0;
    const damp = this.quake > 0 ? 0.97 : this.damping; // heavy damping kills resonance while shaking
    for (const p of state.points) {
      if (p.fixed) {
        // Anchors are bolted to bedrock: they do not move in the quake.
        // The loose structure above them sways on its own inertia.
        p.x = p.fx; p.y = p.fy;
        p.px = p.x; p.py = p.y;
        continue;
      }
      const vx = (p.x - p.px) * damp;
      const vy = (p.y - p.py) * damp;
      p.px = p.x; p.py = p.y;
      p.x += vx + (this.wind * (p.kind === 'ball' ? 0.4 : 1) + quakeAcc) * dt;
      p.y += vy + grav;
    }
    for (let i = 0; i < this.iterations; i++) {
      this.satisfy(state);
    }
    this.collideGround(state);
    this.collideBeams(state);
    this.measureLoad(state);
  }

  // The load a beam carries, measured AFTER the solver and the wheel/ball
  // pushes of this substep: the residual stretch is what an overloaded beam
  // cannot shake off, while a beam at rest (or carrying only its own joints)
  // relaxes back to ~zero. It accumulates with a short memory, so a bridge
  // fails from sustained overload — a single frame of noise never snaps it.
  // strain is the load as a fraction of the material's break limit.
  measureLoad(state) {
    for (const c of state.constraints) {
      if (c.broken || c.rigid || c.chain) continue;
      const dx = c.b.x - c.a.x, dy = c.b.y - c.a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      if (c.tensionOnly && dist < c.rest) { c.load *= 0.7; c.strain = 0; continue; }
      const m = MATERIALS[c.material];
      const stretch = Math.abs(dist - c.rest) / c.rest;
      c.load = c.load * 0.7 + stretch;
      c.strain = Math.min(1.4, c.load / m.breakLoad);
    }
  }

  satisfy(state) {
    for (const c of state.constraints) {
      if (c.broken) continue;
      const a = c.a, b = c.b;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      // Cable goes slack under compression: it never pushes.
      if (c.tensionOnly && dist < c.rest) continue;
      const diff = (dist - c.rest) / dist;
      const wa = a.fixed ? 0 : 1 / a.mass;
      const wb = b.fixed ? 0 : 1 / b.mass;
      const wsum = wa + wb;
      if (wsum === 0) continue;
      const off = diff * 0.5;
      a.x += dx * off * (wa / wsum) * 2 * 0.5;
      a.y += dy * off * (wa / wsum) * 2 * 0.5;
      b.x -= dx * off * (wb / wsum) * 2 * 0.5;
      b.y -= dy * off * (wb / wsum) * 2 * 0.5;
    }
  }

  collideGround(state) {
    for (const p of state.points) {
      if (p.fixed) continue;
      const gy = state.groundY(p.x);
      if (gy === null) continue;
      if (p.y + p.radius > gy) {
        p.y = gy - p.radius;
        // Friction: kill some horizontal velocity on contact.
        const vx = (p.x - p.px) * 0.82;
        p.px = p.x - vx;
        if (p.kind === 'wheel') {
          const vy = (p.y - p.py) * 0.4;
          p.py = p.y - vy;
        }
      }
    }
  }

  // Round bodies (truck wheels, wrecking ball) rest on beams: the beam carries
  // the load, so part of the push goes into the beam's endpoints.
  collideBeams(state) {
    for (const p of state.points) {
      if (p.fixed || (p.kind !== 'wheel' && p.kind !== 'ball')) continue;
      for (const c of state.constraints) {
        if (c.broken || c.chain) continue;
        // Wheels roll over cables: a rope above the deck is suspension, not a wall.
        if (p.kind === 'wheel' && c.material === 'cable') continue;
        const hit = closestOnSegment(p.x, p.y, c.a, c.b);
        const rr = p.radius + 3;
        const dx = p.x - hit.x, dy = p.y - hit.y;
        const d = Math.hypot(dx, dy);
        if (d >= rr || d === 0) continue;
        const nx = dx / d, ny = dy / d;
        const push = rr - d;
        p.x += nx * push;
        p.y += ny * push;
        // Direct load: the body resting on this beam burdens it every substep
        // it stays in contact, scaled by the body's mass (a wrecking ball
        // burdens a beam far more than a wheel does). This is the main
        // break driver — a beam the truck sits on accumulates load until it
        // snaps, while beams nothing touches stay unloaded.
        c.load += 0.008 * (p.mass / 1.4);
        // Load transfer: shove the beam's endpoints apart/down a little, so the
        // constraint feels the weight and its strain rises visibly.
        const load = push * 0.35 * Math.min(1, p.mass / 2);
        const t = hit.t;
        if (!c.a.fixed) { c.a.x -= nx * load * (1 - t); c.a.y -= ny * load * (1 - t) * 0.4; }
        if (!c.b.fixed) { c.b.x -= nx * load * t; c.b.y -= ny * load * t * 0.4; }
        // Friction along the beam so wheels do not slide off sideways.
        const vx = (p.x - p.px) * 0.96;
        p.px = p.x - vx;
      }
    }
  }
}

export function closestOnSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 0.0001;
  let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: a.x + dx * t, y: a.y + dy * t, t };
}

// Beams whose strain passed their material's breaking point this step.
// Returns the broken beams (already marked broken) for effects + sound.
export function checkBreaks(constraints, onBreak) {
  const broken = [];
  for (const c of constraints) {
    if (c.broken || c.rigid || c.chain) continue;
    const m = MATERIALS[c.material];
    // Break on sustained load: strain is the load as a fraction of the
    // material's limit, so it snaps just past 1.0.
    if (c.strain > 1.0) {
      c.broken = true;
      broken.push(c);
      if (onBreak) onBreak(c);
    }
  }
  return broken;
}

export function beamMid(c) {
  return { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 };
}
