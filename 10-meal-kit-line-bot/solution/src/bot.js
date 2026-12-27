import { findBox } from './finder.js';
import { LANES } from './line.js';
import { createRandom } from './seeded.js';

// The search budget of planBoxes. It counts passes, not time: every machine gets the same plan.
const MAX_PASSES = 50;
const SHAKE = 0.2;

/**
 * Packs boxes until the line is stuck, whatever the refills bring, and returns how many boxes
 * this call has packed. Of the line it uses nothing but the public API.
 */
export function runShift(line) {
  for (let boxes = 0; ; boxes++) {
    const box = findBox(line.view(), line.target);
    if (!box) return boxes;
    line.pack(box);
  }
}

/** Groups the items of a lane by points: items with the same points are interchangeable. */
function groupByPoints(slots) {
  const groups = new Map();
  for (const [slot, points] of slots.entries()) {
    if (points === null) continue;
    if (!groups.has(points)) groups.set(points, { slots: [], left: 0, uses: 0 });
    groups.get(points).slots.push(slot);
  }
  return groups;
}

/** Every kind of box that reaches the target, as the three groups it takes an item from. */
function listKinds(view, target) {
  const [mains, sides, desserts] = LANES.map((lane) => groupByPoints(view[lane]));
  const kinds = [];
  for (const [mainPoints, main] of mains) {
    for (const [sidePoints, side] of sides) {
      const dessert = desserts.get(target - mainPoints - sidePoints);
      if (dessert) kinds.push([main, side, dessert]);
    }
  }
  return kinds;
}

/**
 * Picks the kind of box to pack next. A group is urgent when many items are left for few kinds,
 * and a kind is as urgent as its three groups together. The shake makes every pass decide a
 * little differently.
 */
function pickUrgent(kinds, random) {
  for (const kind of kinds) for (const group of kind) group.uses = 0;
  for (const kind of kinds) for (const group of kind) group.uses++;
  let best;
  let bestScore = 0;
  for (const kind of kinds) {
    const urgency = kind.reduce((sum, group) => sum + group.left / group.uses, 0);
    const score = urgency * (1 + SHAKE * random());
    if (score > bestScore) [best, bestScore] = [kind, score];
  }
  return best;
}

/** One pass over the bench: packs the most urgent kind again and again until none is left. */
function planOnce(kinds, random) {
  for (const kind of kinds) for (const group of kind) group.left = group.slots.length;
  const plan = [];
  let open = kinds;
  while (open.length > 0) {
    const kind = pickUrgent(open, random);
    plan.push(kind);
    for (const group of kind) group.left--;
    open = open.filter((other) => other.every((group) => group.left > 0));
  }
  return plan;
}

/**
 * Plans as many boxes as possible from the items in `view`, without any refills. Returns an array
 * of boxes, { main, side, dessert } slots, in which no slot is used twice.
 */
export function planBoxes(view, target) {
  const kinds = listKinds(view, target);
  const limit = Math.min(...LANES.map((lane) => view[lane].filter((item) => item !== null).length));
  const random = createRandom(1);
  let best = [];
  for (let pass = 0; pass < MAX_PASSES && best.length < limit; pass++) {
    const plan = planOnce(kinds, random);
    if (plan.length > best.length) best = plan;
  }
  return best.map((kind) => {
    const [main, side, dessert] = kind.map((group) => group.slots.pop());
    return { main, side, dessert };
  });
}

/** Like runShift, but takes its boxes from planBoxes and plans again after refills. */
export function runPlannedShift(line) {
  let boxes = 0;
  for (;;) {
    const plan = planBoxes(line.view(), line.target);
    if (plan.length === 0) return boxes;
    for (const box of plan) line.pack(box);
    boxes += plan.length;
  }
}
