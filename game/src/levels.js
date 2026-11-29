// SPANSMITH — levels.js
// Five challenge levels plus the free sandbox. A level is a piece of terrain
// (two cliffs, a gap, a valley floor), a budget, a goal, and the test it runs.
// World space is 1280 x 720 px; the cliff tops sit at y = 520, the valley floor
// at y = 680. 1 metre = 40 px.

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const CLIFF_Y = 520;
export const VALLEY_Y = 680;

function groundYFactory(level) {
  return (x) => {
    if (x < level.gapStart || x > level.gapEnd) return CLIFF_Y;
    return VALLEY_Y;
  };
}

export const LEVELS = [
  {
    id: 'l1',
    name: 'Level 1 — First Span',
    short: 'First Span',
    goal: 'cross',
    gapStart: 480, gapEnd: 720,          // 240 px = 6 m of open air
    budget: 400,
    truckStart: { x: 330, y: CLIFF_Y - 14 },
    hint: 'Span the 6 m gap — triangulate or it will sag.',
    par: 260,                            // par cost for 3 stars
    anchors: [
      { x: 480, y: CLIFF_Y }, { x: 480, y: CLIFF_Y - 70 },
      { x: 720, y: CLIFF_Y }, { x: 720, y: CLIFF_Y - 70 },
    ],
  },
  {
    id: 'l2',
    name: 'Level 2 — Long Haul',
    short: 'Long Haul',
    goal: 'cross',
    gapStart: 430, gapEnd: 810,          // 380 px = 9.5 m
    budget: 650,
    truckStart: { x: 280, y: CLIFF_Y - 14 },
    hint: 'A 9.5 m gap — wood alone will not hold. Mix in steel.',
    par: 430,
    anchors: [
      { x: 430, y: CLIFF_Y }, { x: 430, y: CLIFF_Y - 70 }, { x: 430, y: CLIFF_Y - 140 },
      { x: 810, y: CLIFF_Y }, { x: 810, y: CLIFF_Y - 70 }, { x: 810, y: CLIFF_Y - 140 },
    ],
  },
  {
    id: 'l3',
    name: 'Level 3 — High Tower',
    short: 'High Tower',
    goal: 'tower',
    gapStart: 560, gapEnd: 720,          // narrow gap; the challenge is height
    budget: 600,
    towerHeight: 300,                    // structure must reach 300 px above the cliff
    truckStart: { x: 330, y: CLIFF_Y - 14 },
    hint: 'Build a 7.5 m tower, then survive the quake (Q).',
    par: 420,
    anchors: [
      { x: 560, y: CLIFF_Y }, { x: 640, y: CLIFF_Y }, { x: 720, y: CLIFF_Y },
    ],
  },
  {
    id: 'l4',
    name: 'Level 4 — Heavy Load',
    short: 'Heavy Load',
    goal: 'cross',
    gapStart: 470, gapEnd: 770,          // 300 px = 7.5 m, but a heavy truck
    budget: 550,
    heavyTruck: true,
    truckStart: { x: 320, y: CLIFF_Y - 14 },
    hint: 'The heavy hauler weighs twice as much. Overbuild!',
    par: 380,
    anchors: [
      { x: 470, y: CLIFF_Y }, { x: 470, y: CLIFF_Y - 70 },
      { x: 770, y: CLIFF_Y }, { x: 770, y: CLIFF_Y - 70 },
    ],
  },
  {
    id: 'l5',
    name: 'Level 5 — Storm Pass',
    short: 'Storm Pass',
    goal: 'cross',
    gapStart: 450, gapEnd: 790,          // 340 px = 8.5 m, quake mid-crossing
    budget: 600,
    quakeMidCross: true,
    truckStart: { x: 300, y: CLIFF_Y - 14 },
    hint: 'An 8.5 m span — the ground shakes mid-crossing.',
    par: 420,
    anchors: [
      { x: 450, y: CLIFF_Y }, { x: 450, y: CLIFF_Y - 70 }, { x: 450, y: CLIFF_Y - 140 },
      { x: 790, y: CLIFF_Y }, { x: 790, y: CLIFF_Y - 70 }, { x: 790, y: CLIFF_Y - 140 },
    ],
  },
];

export const SANDBOX = {
  id: 'sandbox',
  name: 'Free Sandbox',
  short: 'Sandbox',
  goal: 'sandbox',
  gapStart: 380, gapEnd: 900,
  budget: Infinity,
  truckStart: { x: 230, y: CLIFF_Y - 14 },
  hint: 'Unlimited budget — build, then smash it (B).',
  par: 0,
  anchors: [
    { x: 380, y: CLIFF_Y }, { x: 380, y: CLIFF_Y - 70 }, { x: 380, y: CLIFF_Y - 140 },
    { x: 900, y: CLIFF_Y }, { x: 900, y: CLIFF_Y - 70 }, { x: 900, y: CLIFF_Y - 140 },
    { x: 640, y: CLIFF_Y },
  ],
};

export function levelById(id) {
  if (id === 'sandbox') return SANDBOX;
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export function makeGround(level) {
  return groundYFactory(level);
}

// Stars: 3 when the build costs at most par, 2 when within budget, 1 when it
// held at all (only reachable on a cross/tower goal that survived).
export function starsFor(level, cost, held) {
  if (!held) return 0;
  if (level.par && cost <= level.par) return 3;
  if (cost <= level.budget) return 2;
  return 1;
}

export function scoreFor(level, cost, held, seconds) {
  if (!held) return 0;
  const base = 1000;
  const saved = Math.max(0, level.budget - cost) * 2;
  const timeBonus = Math.max(0, 20 - seconds) * 10;
  return Math.round(base + saved + timeBonus);
}
