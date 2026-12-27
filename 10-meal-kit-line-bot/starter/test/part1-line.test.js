import test from 'node:test';
import { LANES, Line } from '../src/line.js';
import { check, checkEqual, checkRefused, checkView, makeLine, show } from './helpers.js';

/** Target 20, three slots per lane and two more items in every queue. */
function makeLunchLine() {
  return makeLine(20, 3, [9, 4, 7, 5, 6], [6, 8, 9, 5, 7], [5, 8, 4, 10, 2]);
}

test('a new line shows the first items of every lane', () => {
  const line = makeLunchLine();
  checkView(line, 'main 9 4 7 | side 6 8 9 | dessert 5 8 4', 'at the start');
  checkEqual(line.target, 20, 'target');
  checkEqual(line.packed, 0, 'boxes packed at the start');
});

test('slots that no item reaches are empty from the start', () => {
  const line = makeLine(20, 3, [5], [7, 8], [8, 7, 6]);
  checkView(line, 'main 5 - - | side 7 8 - | dessert 8 7 6', 'at the start');
});

test('the target and the number of slots must be positive whole numbers', () => {
  for (const value of [0, -4, 2.5, NaN, '3', undefined]) {
    checkRefused(() => makeLine(value, 3, [1], [1], [1]), `target ${String(value)}`);
    checkRefused(() => makeLine(3, value, [1], [1], [1]), `${String(value)} visible slots`);
  }
});

test('every lane needs a list of items with positive whole points', () => {
  for (const points of [0, -1, 1.5, '7', null]) {
    checkRefused(() => makeLine(20, 2, [5], [6, 7, points], [8]), `an item of ${points} points`);
  }
  const lanes = { main: [5], side: [6] };
  checkRefused(() => new Line({ target: 20, visible: 2, lanes }), 'a line without desserts');
  checkRefused(() => new Line({ target: 20, visible: 2 }), 'a line without lanes');
});

test('packing returns the points of the three items', () => {
  const items = makeLunchLine().pack({ main: 1, side: 1, dessert: 1 });
  checkEqual(LANES.map((lane) => items[lane]).join(' '), '4 8 8', 'packed main, side, dessert');
});

test('every packed box adds one to the score', () => {
  const line = makeLunchLine();
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkEqual(line.packed, 1, 'boxes after one pack');
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkEqual(line.packed, 2, 'boxes after two packs');
});

test('a used slot gets the next item of its own lane, the others stay as they are', () => {
  const line = makeLunchLine();
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkView(line, 'main 9 5 7 | side 6 5 9 | dessert 5 10 4', 'after packing slots 1 1 1');
  line.pack({ main: 2, side: 2, dessert: 2 });
  checkView(line, 'main 9 5 6 | side 6 5 7 | dessert 5 10 2', 'after packing slots 2 2 2');
});

test('the first slot of a lane can be packed like any other', () => {
  const line = makeLunchLine();
  line.pack({ main: 0, side: 0, dessert: 0 });
  checkView(line, 'main 5 4 7 | side 5 8 9 | dessert 10 8 4', 'after packing slots 0 0 0');
});

test('a lane hands out its items in delivery order until it runs out', () => {
  const line = makeLine(20, 1, [5, 8, 3], [6, 2, 9], [9, 10, 8]);
  const first = { main: 0, side: 0, dessert: 0 };
  line.pack(first);
  checkView(line, 'main 8 | side 2 | dessert 10', 'after one box');
  line.pack(first);
  checkView(line, 'main 3 | side 9 | dessert 8', 'after two boxes');
  line.pack(first);
  checkView(line, 'main - | side - | dessert -', 'after the last box');
});

test('a slot whose lane has run out stays empty and the other slots keep their numbers', () => {
  const line = makeLine(20, 3, [9, 4, 7], [6, 8, 9, 5], [5, 8, 4]);
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkView(line, 'main 9 - 7 | side 6 5 9 | dessert 5 - 4', 'after packing slots 1 1 1');
  line.pack({ main: 2, side: 2, dessert: 2 });
  checkView(line, 'main 9 - - | side 6 5 - | dessert 5 - -', 'after packing slots 2 2 2');
});

test('an empty slot cannot be packed, even if the other two items reach the target', () => {
  const line = makeLine(20, 3, [9, 12, 7], [6, 8], [5, 8, 4]);
  checkRefused(() => line.pack({ main: 1, side: 2, dessert: 1 }), 'packing 12, nothing and 8');
});

test('a slot number that does not exist is refused', () => {
  for (const slot of [-1, 3, 1.5]) {
    const box = { main: 1, side: 1, dessert: slot };
    checkRefused(() => makeLunchLine().pack(box), `packing dessert slot ${slot}`);
  }
  // 9 + 9 + 2: the length of a lane with two slots is not an item
  const line = makeLine(20, 2, [1, 9], [1, 9], [1, 1]);
  const box = { main: 1, side: 1, dessert: 'length' };
  checkRefused(() => line.pack(box), 'packing a dessert slot called "length"');
});

test('a box must name a slot in all three lanes', () => {
  checkRefused(() => makeLunchLine().pack({ main: 1, side: 1 }), 'packing without a dessert');
  checkRefused(() => makeLunchLine().pack(null), 'packing null');
  checkRefused(() => makeLunchLine().pack(), 'packing without naming a box');
});

test('a box with the wrong total is refused', () => {
  const line = makeLunchLine();
  checkRefused(() => line.pack({ main: 1, side: 1, dessert: 2 }), 'packing 4 + 8 + 4 points');
  checkRefused(() => line.pack({ main: 2, side: 1, dessert: 1 }), 'packing 7 + 8 + 8 points');
});

test('a refused box leaves the line as it was', () => {
  const line = makeLunchLine();
  const before = show(line.view());
  checkRefused(() => line.pack({ main: 1, side: 1, dessert: 2 }), 'packing 4 + 8 + 4 points');
  checkRefused(() => line.pack({ main: 1, side: 1, dessert: 3 }), 'packing dessert slot 3');
  checkView(line, before, 'after two refused boxes');
  checkEqual(line.packed, 0, 'boxes packed after two refused boxes');
});

test('changing a snapshot does not change the line', () => {
  const line = makeLunchLine();
  const before = show(line.view());
  const snapshot = line.view();
  snapshot.main[1] = null;
  snapshot.side.length = 0;
  snapshot.dessert.push(99);
  checkView(line, before, 'after a caller has changed its snapshot');
});

test('a snapshot does not follow later changes of the line', () => {
  const line = makeLunchLine();
  const snapshot = line.view();
  const before = show(snapshot);
  line.pack({ main: 1, side: 1, dessert: 1 });
  checkEqual(show(snapshot), before, 'the snapshot taken before the pack');
});

test('a line leaves the lists it was built from alone', () => {
  const lanes = { main: [9, 4, 7, 5], side: [6, 8, 9, 5], dessert: [5, 8, 4, 10] };
  const line = new Line({ target: 20, visible: 3, lanes });
  const before = show(lanes);
  line.pack({ main: 1, side: 1, dessert: 1 });
  check(show(lanes) === before, `the lists changed to "${show(lanes)}"`);
});
