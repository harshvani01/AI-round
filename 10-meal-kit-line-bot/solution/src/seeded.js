import { LANES } from './line.js';

/** Small seeded generator (mulberry32): the same seed always gives the same numbers in [0, 1). */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

function rollPoints(random, maxPoints) {
  return 1 + Math.floor(random() * maxPoints);
}

function shuffle(items, random) {
  for (let last = items.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1));
    [items[last], items[other]] = [items[other], items[last]];
  }
}

/** Options for a Line with random items. With `visible` below `items`, the rest is hidden. */
export function buildRandomLine({ seed, items = 40, visible = 8, target = 30, maxPoints = 20 }) {
  const random = createRandom(seed);
  const lanes = {};
  for (const lane of LANES) {
    lanes[lane] = Array.from({ length: items }, () => rollPoints(random, maxPoints));
  }
  return { target, visible, lanes };
}

/**
 * Options for a bench: a Line that shows all its items at once. The best score is known, because
 * the bench is made of `boxes` valid boxes that are taken apart and shuffled lane by lane.
 */
export function buildPlantedBench({ seed, boxes = 40, target = 90, maxPoints = 60 }) {
  const random = createRandom(seed);
  const lanes = { main: [], side: [], dessert: [] };
  while (lanes.main.length < boxes) {
    const main = rollPoints(random, maxPoints);
    const side = rollPoints(random, maxPoints);
    const dessert = target - main - side;
    if (dessert < 1 || dessert > maxPoints) continue;
    lanes.main.push(main);
    lanes.side.push(side);
    lanes.dessert.push(dessert);
  }
  for (const lane of LANES) shuffle(lanes[lane], random);
  return { target, visible: boxes, lanes };
}
