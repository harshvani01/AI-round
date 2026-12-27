import test from 'node:test';
import { runShift } from '../src/bot.js';
import { Line } from '../src/line.js';
import { buildRandomLine } from '../src/seeded.js';
import {
  canMakeBox,
  check,
  checkEqual,
  checkItems,
  checkView,
  makeLine,
  recordLine,
  runLimited,
  show,
} from './helpers.js';

const SEEDS = [1, 2, 3, 4, 5];
const STUCK_LIMIT_SECONDS = 3;

test('a line is stuck when no box can be made from the visible items', () => {
  checkEqual(makeLine(13, 2, [2, 5], [3, 4], [1, 3]).isStuck(), true, 'stuck, target 13');
  const line = makeLine(20, 2, [9, 4], [6, 8], [5, 8]);
  checkEqual(line.isStuck(), false, 'stuck with two boxes on the line');
  line.pack({ main: 0, side: 0, dessert: 0 });
  checkEqual(line.isStuck(), false, 'stuck with one box left');
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkEqual(line.isStuck(), true, 'stuck with an empty line');
  const noDessert = makeLine(20, 2, [9, 9], [6, 11], [5]);
  noDessert.pack({ main: 0, side: 0, dessert: 0 });
  checkEqual(noDessert.isStuck(), true, 'stuck with 9 and 11 but no dessert left');
});

test('items that still wait in a queue do not make a line less stuck', () => {
  const line = makeLine(20, 1, [9], [6], [4, 5]);
  checkEqual(line.isStuck(), true, 'stuck with 9 + 6 + 4 visible and a hidden dessert of 5');
});

test('isStuck agrees with trying every combination on 200 random lines', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const options = buildRandomLine({ seed, items: 5, visible: 3, target: 24, maxPoints: 15 });
    const line = new Line(options);
    const what = `line ${seed} (${show(line.view())}), target 24, stuck`;
    checkEqual(line.isStuck(), !canMakeBox(line.view(), 24), what);
  }
});

test('isStuck stays fast with 2,500 slots per lane', async () => {
  const even = Array.from({ length: 2500 }, (_, i) => 2 * (i + 1));
  const lanes = { main: even, side: even, dessert: even };
  const wide = (target) => ({ target, visible: even.length, lanes });
  const answers = await runLimited('isStuck', [wide(7501), wide(7500)], STUCK_LIMIT_SECONDS);
  checkEqual(answers[0], true, 'stuck with even items and an odd target');
  checkEqual(answers[1], false, 'stuck with even items and an even target');
});

test('a shift packs a small line completely and returns the number of boxes', () => {
  const line = recordLine(makeLine(20, 2, [9, 4, 7], [6, 8], [5, 8, 6]));
  checkEqual(runShift(line), 2, 'boxes returned');
  checkEqual(line.packed, 2, 'boxes packed');
});

test('a shift goes on when a refill makes the next box possible', () => {
  const line = recordLine(makeLine(20, 1, [5, 8, 3, 1], [6, 2, 9, 1], [9, 10, 8, 1]));
  checkEqual(runShift(line), 3, 'boxes returned');
  checkView(line, 'main 1 | side 1 | dessert 1', 'after the shift');
});

test('a shift packs nothing when the target cannot be reached', () => {
  const line = recordLine(makeLine(21, 2, [2, 4, 6], [8, 6, 4], [4, 10, 2]));
  checkEqual(runShift(line), 0, 'boxes returned for even items and target 21');
  checkView(line, 'main 2 4 | side 8 6 | dessert 4 10', 'after the shift');
});

test('a shift counts only the boxes that it has packed itself', () => {
  const line = recordLine(makeLine(20, 2, [9, 4, 7], [6, 8], [5, 8, 6]));
  line.pack({ main: 0, side: 0, dessert: 0 });
  checkEqual(runShift(line), 1, 'boxes returned when one box was packed before the shift');
  checkEqual(runShift(line), 0, 'boxes returned by a second shift on the same line');
});

test('a shift on a random line ends only when no box can be made', () => {
  for (const seed of SEEDS) {
    const line = recordLine(new Line(buildRandomLine({ seed })));
    const boxes = runShift(line);
    checkEqual(boxes, line.packed, `line ${seed}: boxes returned, compared with line.packed`);
    const stuck = !canMakeBox(line.view(), line.target);
    check(stuck, `line ${seed}: ended after ${boxes} boxes with one more in ${show(line.view())}`);
  }
});

test('a shift on a random line packs every item at most once and loses none', () => {
  for (const seed of SEEDS) {
    const options = buildRandomLine({ seed });
    const line = recordLine(new Line(options));
    runShift(line);
    checkItems(options, line.packedItems, line.view(), `line ${seed}`);
  }
});
