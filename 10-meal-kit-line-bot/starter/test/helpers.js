import { Worker } from 'node:worker_threads';
import { LANES, Line, LineError } from '../src/line.js';

// Failure reports stay short: one message and the places that lead to it.
Error.stackTraceLimit = 3;

/** Fails the test with one line of text. */
export function check(condition, message) {
  if (condition) return;
  const error = new Error(message);
  Error.captureStackTrace(error, check);
  throw error;
}

export function checkEqual(actual, expected, what) {
  check(actual === expected, `${what}: got ${actual}, expected ${expected}`);
}

/** The call must throw a LineError. */
export function checkRefused(call, what) {
  let outcome = 'no error';
  try {
    call();
  } catch (error) {
    if (error instanceof LineError) return;
    outcome = String(error);
  }
  check(false, `${what}: expected a LineError, got ${outcome}`);
}

export function makeLine(target, visible, main, side, dessert) {
  return new Line({ target, visible, lanes: { main, side, dessert } });
}

/** A view as short text, for example "main 9 4 | side - 8 | dessert 6 8" ("-" is an empty slot). */
export function show(view) {
  const lanes = LANES.map((lane) => [lane, ...view[lane].map((item) => item ?? '-')].join(' '));
  return lanes.join(' | ');
}

export function checkView(line, expected, when) {
  const actual = show(line.view());
  check(actual === expected, `${when} the line shows "${actual}", expected "${expected}"`);
}

/** Slot numbers as short text, for example "0 2 1" for { main: 0, side: 2, dessert: 1 }. */
export function showBox(box) {
  return box === null ? 'null' : LANES.map((lane) => String(box?.[lane])).join(' ');
}

/** Says what is wrong with a box for this view, or returns an empty string. */
export function problemWith(box, view, target) {
  const items = LANES.map((lane) => view[lane][box?.[lane]]);
  const missing = items.findIndex((item) => !Number.isInteger(item));
  if (missing >= 0) return `${LANES[missing]} slot ${box?.[LANES[missing]]} holds no item`;
  const total = items.reduce((sum, item) => sum + item);
  return total === target ? '' : `slots ${showBox(box)} have ${total} points, not ${target}`;
}

/** Slow but obviously correct: tries every combination of slots. Returns a box or null. */
export function anyBox(view, target) {
  for (const [main, a] of view.main.entries()) {
    for (const [side, b] of view.side.entries()) {
      for (const [dessert, c] of view.dessert.entries()) {
        const full = a !== null && b !== null && c !== null;
        if (full && a + b + c === target) return { main, side, dessert };
      }
    }
  }
  return null;
}

export function canMakeBox(view, target) {
  return anyBox(view, target) !== null;
}

/**
 * Offers the public API of a line and nothing else, and remembers the items that were packed.
 * A bot that calls it again and again without an end is stopped with an error.
 */
export function recordLine(line, maxCalls = 100_000) {
  const packedItems = { main: [], side: [], dessert: [] };
  let calls = 0;
  const count = () => check(++calls <= maxCalls, `the bot is still busy after ${maxCalls} calls`);
  return {
    packedItems,
    get target() {
      return line.target;
    },
    get packed() {
      return line.packed;
    },
    view() {
      count();
      return line.view();
    },
    isStuck() {
      count();
      return line.isStuck();
    },
    pack(box) {
      count();
      const items = line.pack(box);
      for (const lane of LANES) packedItems[lane].push(items[lane]);
      return items;
    },
  };
}

/** Every item that has reached the line must be packed exactly once or still be visible. */
export function checkItems({ lanes, visible }, packedItems, view, label) {
  const copies = (items, points) => items.filter((item) => item === points).length;
  for (const lane of LANES) {
    const arrived = lanes[lane].slice(0, visible + packedItems[lane].length);
    for (const points of new Set(lanes[lane])) {
      const want = copies(arrived, points);
      const got = copies(packedItems[lane], points) + copies(view[lane], points);
      check(got === want, `${label}: ${want} ${lane} items of ${points} points have reached the ` +
        `line, but ${got} were packed or are visible`);
    }
  }
}

/**
 * Runs a job of worker.js on every task, in a worker thread that is stopped at the limit, so that
 * an endless search cannot freeze the test run.
 */
export function runLimited(job, tasks, seconds) {
  return new Promise((resolve, reject) => {
    const results = [];
    const workerData = { job, tasks };
    const worker = new Worker(new URL('./worker.js', import.meta.url), { workerData });
    const timer = setTimeout(() => {
      worker.terminate();
      const progress = `${results.length} of ${tasks.length} calls had returned`;
      reject(new Error(`${job}() was stopped after ${seconds} seconds, ${progress}`));
    }, seconds * 1000);
    worker.on('message', (result) => results.push(result));
    worker.on('error', reject);
    worker.on('exit', () => {
      clearTimeout(timer);
      resolve(results);
    });
  });
}
