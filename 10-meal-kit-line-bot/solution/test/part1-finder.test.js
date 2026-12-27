import test from 'node:test';
import { findBox } from '../src/finder.js';
import { createRandom } from '../src/seeded.js';
import {
  canMakeBox,
  check,
  checkEqual,
  makeLine,
  problemWith,
  show,
  showBox,
} from './helpers.js';

const SMALL_VIEW = { main: [2, 5], side: [3, 4], dessert: [1, 3] };

function checkFound(view, target, expected, what) {
  checkEqual(showBox(findBox(view, target)), expected, `${what}, slots found`);
}

test('finds the only box of a small view', () => {
  checkFound(SMALL_VIEW, 12, '1 1 1', '5 + 4 + 3 = 12');
});

test('returns null when no box reaches the target', () => {
  checkFound(SMALL_VIEW, 13, 'null', 'target 13');
  checkFound(SMALL_VIEW, 5, 'null', 'target 5');
});

test('a view with an empty lane holds no box', () => {
  checkFound({ main: [2, 5], side: [null, null], dessert: [1, 3] }, 12, 'null', 'no side left');
  checkFound({ main: [null], side: [null], dessert: [null] }, 12, 'null', 'nothing left');
});

test('can use the lightest and the heaviest item of a lane', () => {
  const view = { main: [5, null, null], side: [4, 1, 6], dessert: [3, 9, 2] };
  checkFound(view, 8, '0 1 2', '5 + 1 + 2 = 8');
  checkFound(view, 15, '0 1 1', '5 + 1 + 9 = 15');
  checkFound(view, 13, '0 2 2', '5 + 6 + 2 = 13');
  checkFound(view, 20, '0 2 1', '5 + 6 + 9 = 20');
});

test('finds a box among items with one and two digits', () => {
  const view = { main: [10, 1], side: [8, 9], dessert: [8, 11] };
  checkFound(view, 30, '0 1 1', '10 + 9 + 11 = 30');
});

test('finds a box among items with two and three digits', () => {
  const view = { main: [100, 10], side: [80, 90], dessert: [80, 110] };
  checkFound(view, 300, '0 1 1', '100 + 90 + 110 = 300');
});

test('empty slots count when a box is described by slot numbers', () => {
  const views = [
    ['side slot 0 is empty', [2, 5, null], [null, 3, 4], [1, 3, null], '1 2 1'],
    ['dessert slot 1 is empty', [2, 5, null], [3, 4, null], [1, null, 3], '1 1 2'],
    ['main slots 0 and 1 are empty', [null, null, 5], [3, 4, null], [1, 3, null], '2 1 1'],
  ];
  for (const [what, main, side, dessert, expected] of views) {
    checkFound({ main, side, dessert }, 12, expected, what);
  }
});

test('searching leaves the view as it was', () => {
  const view = { main: [7, null, 5], side: [9, 4, 6], dessert: [8, 3, null] };
  const before = show(view);
  findBox(view, 12);
  findBox(view, 99);
  checkEqual(show(view), before, 'the view after two searches');
});

test('agrees with trying every combination on 400 random views', () => {
  const random = createRandom(7);
  const roll = (max) => 1 + Math.floor(random() * max);
  const rollItem = () => (random() < 0.3 ? null : roll(15));
  for (let round = 1; round <= 400; round++) {
    const slots = roll(5);
    const [main, side, dessert] = [0, 1, 2].map(() => Array.from({ length: slots }, rollItem));
    const view = { main, side, dessert };
    const target = 5 + roll(30);
    const box = findBox(view, target);
    let problem = '';
    if (box) problem = problemWith(box, view, target);
    else if (canMakeBox(view, target)) problem = 'found nothing, but there is a box';
    check(!problem, `view ${round} (${show(view)}), target ${target}: ${problem}`);
  }
});

test('the boxes that are found can be packed until a short line is empty', () => {
  const line = makeLine(20, 2, [9, 4], [6, 8], [5, 8]);
  for (const round of [1, 2]) {
    const box = findBox(line.view(), line.target);
    check(box, `box ${round} of 2 was not found in ${show(line.view())}`);
    line.pack(box);
  }
  checkEqual(showBox(findBox(line.view(), line.target)), 'null', 'found on the empty line');
});
