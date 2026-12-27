import test from 'node:test';
import { LANES, Line } from '../src/line.js';
import { buildPlantedBench, buildRandomLine } from '../src/seeded.js';
import {
  anyBox,
  canMakeBox,
  check,
  checkEqual,
  checkItems,
  problemWith,
  runLimited,
  show,
} from './helpers.js';

const SLOTS = 40;
const TARGET = 90;
const MAX_POINTS = 60;
const MIN_AVERAGE_PERCENT = 97;
const MIN_WORST = 37;
const MIN_MIXED = 30;
const LIMIT_SECONDS = 5;
const SMALL_LIMIT_SECONDS = 2;

const planted = Array.from({ length: 24 }, (_, i) =>
  buildPlantedBench({ seed: i + 1, boxes: SLOTS, target: TARGET, maxPoints: MAX_POINTS }));

/** Every item of a bench is visible, so its lanes are also its view. */
const toTask = ({ lanes, target }) => ({ view: lanes, target });

/** Every box must reach the target, and no slot may be used by two boxes. */
function checkPlan(plan, { view, target }, label) {
  check(Array.isArray(plan), `${label}: expected an array of boxes, got ${plan}`);
  const used = new Set();
  plan.forEach((box, index) => {
    const problem = problemWith(box, view, target);
    check(!problem, `${label}, box ${index + 1}: ${problem}`);
    for (const lane of LANES) {
      const slot = `${lane} slot ${box[lane]}`;
      check(!used.has(slot), `${label}, box ${index + 1}: ${slot} is used twice`);
      used.add(slot);
    }
  });
}

/** Plans one small view and returns the plan, after checking it, and the view afterwards. */
async function planOne(target, main, side, dessert) {
  const task = { view: { main, side, dessert }, target };
  const [{ plan, view }] = await runLimited('planBoxes', [task], SMALL_LIMIT_SECONDS);
  checkPlan(plan, task, `target ${target}`);
  return { plan, view };
}

let planning;

/** Plans the planted benches once, and copies of the first three again, for all tests below. */
async function planPlanted() {
  const tasks = [...planted, ...structuredClone(planted.slice(0, 3))].map(toTask);
  planning ??= runLimited('planBoxes', tasks, LIMIT_SECONDS);
  const plans = (await planning).map(({ plan }) => plan);
  plans.slice(0, planted.length).forEach((plan, i) => checkPlan(plan, tasks[i], `bench ${i + 1}`));
  return plans;
}

test('a planted bench is made of as many boxes as it has slots', () => {
  planted.forEach(({ target, visible, lanes }, i) => {
    const total = LANES.flatMap((lane) => lanes[lane]).reduce((sum, points) => sum + points);
    checkEqual(visible, SLOTS, `bench ${i + 1}: slots per lane`);
    checkEqual(total, SLOTS * target, `bench ${i + 1}: points of all items together`);
  });
});

test('the same seed always builds the same bench', () => {
  const again = buildPlantedBench({ seed: 5 });
  check(show(again.lanes) === show(planted[4].lanes), 'seed 5 gave two different benches');
  check(show(again.lanes) !== show(planted[5].lanes), 'seeds 5 and 6 gave the same bench');
});

test('a small plan packs three boxes where the first one found would leave no other', async () => {
  const { plan } = await planOne(20, [8, 5, 6], [5, 7, 8], [7, 5, 9]);
  checkEqual(plan.length, 3, 'boxes planned');
});

test('a plan names slots of the view and never an empty one', async () => {
  const lanes = [[null, 8, 5, null, 6], [5, null, 7, 8, null], [7, null, null, 5, 9]];
  const { plan } = await planOne(20, ...lanes);
  checkEqual(plan.length, 3, 'boxes planned');
});

test('a bench without any box gets an empty plan', async () => {
  const { plan } = await planOne(21, [2, 4, 6], [8, 6, 4], [4, 10, 2]);
  checkEqual(plan.length, 0, 'boxes planned with even items and target 21');
  const nothing = await planOne(20, [null, null], [null, null], [null, null]);
  checkEqual(nothing.plan.length, 0, 'boxes planned with every slot empty');
});

test('planning leaves the view as it was', async () => {
  const lanes = [[9, 4, null], [6, 8, 1], [5, 8, 2]];
  const { view } = await planOne(20, ...lanes);
  checkEqual(show(view), 'main 9 4 - | side 6 8 1 | dessert 5 8 2', 'the view after planning');
});

test('every box planned on a planted bench is valid and no slot is used twice', async () => {
  const plans = await planPlanted();
  checkEqual(plans.length, planted.length + 3, 'plans');
});

test('the same bench always gets the same plan', async () => {
  const plans = (await planPlanted()).map((plan) => JSON.stringify(plan));
  for (const i of [0, 1, 2]) {
    const again = plans[planted.length + i];
    check(plans[i] === again, `bench ${i + 1} got another plan the second time`);
  }
});

test('the plans pack at least 97% of the possible boxes on average', async () => {
  const plans = (await planPlanted()).slice(0, planted.length);
  const average = plans.reduce((sum, plan) => sum + plan.length, 0) / plans.length;
  const percent = (100 * average) / SLOTS;
  const message = `${average.toFixed(1)} of ${SLOTS} boxes on average, ${percent.toFixed(1)}%`;
  check(percent >= MIN_AVERAGE_PERCENT, `${message}, expected at least ${MIN_AVERAGE_PERCENT}%`);
});

test('no planted bench ends below 37 of 40 boxes', async () => {
  const plans = (await planPlanted()).slice(0, planted.length);
  const worst = Math.min(...plans.map((plan) => plan.length));
  const bench = plans.findIndex((plan) => plan.length === worst) + 1;
  check(worst >= MIN_WORST, `bench ${bench} got ${worst} boxes, expected at least ${MIN_WORST}`);
});

test('a bench without a perfect plan still gets a valid plan of at least 30 boxes', async () => {
  const benches = [1, 2, 3].map((seed) => {
    const options = { seed, visible: SLOTS, target: TARGET, maxPoints: MAX_POINTS };
    const { lanes, target } = buildRandomLine(options);
    return { view: { ...lanes, side: lanes.side.with(7, null) }, target };
  });
  const results = await runLimited('planBoxes', benches, LIMIT_SECONDS);
  results.forEach(({ plan }, i) => {
    checkPlan(plan, benches[i], `mixed bench ${i + 1}`);
    const message = `mixed bench ${i + 1} got ${plan.length} boxes, expected at least ${MIN_MIXED}`;
    check(plan.length >= MIN_MIXED, message);
  });
});

test('a planned shift goes on after refills until stuck and counts only its own boxes', async () => {
  const lines = [1, 2, 3, 4, 5].map((seed) => {
    const options = buildRandomLine({ seed });
    return { ...options, before: anyBox(new Line(options).view(), options.target) };
  });
  const shifts = await runLimited('runPlannedShift', lines, LIMIT_SECONDS);
  shifts.forEach(({ boxes, packed, packedItems, view }, i) => {
    checkEqual(boxes, packed - 1, `line ${i + 1}: boxes returned (one was packed before)`);
    const stuck = !canMakeBox(view, lines[i].target);
    check(stuck, `line ${i + 1}: ended after ${boxes} boxes with one more in ${show(view)}`);
    checkItems(lines[i], packedItems, view, `line ${i + 1}`);
  });
});

test('a planned shift packs at least 37 boxes on every planted bench', async () => {
  const shifts = await runLimited('runPlannedShift', planted, LIMIT_SECONDS);
  shifts.forEach(({ boxes, view }, i) => {
    check(boxes >= MIN_WORST, `bench ${i + 1}: ${boxes} boxes, expected at least ${MIN_WORST}`);
    const stuck = !canMakeBox(view, planted[i].target);
    check(stuck, `bench ${i + 1}: ended after ${boxes} boxes although one more can be made`);
  });
});
