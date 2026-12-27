import { parentPort, workerData } from 'node:worker_threads';
import { planBoxes, runPlannedShift } from '../src/bot.js';
import { Line } from '../src/line.js';
import { recordLine } from './helpers.js';

// The jobs that runLimited() in helpers.js runs in a worker thread. Results are sent back one by
// one: if the thread has to be stopped, the test still knows how many calls had returned.
const jobs = {
  isStuck: (options) => new Line(options).isStuck(),
  planBoxes: ({ view, target }) => ({ plan: planBoxes(view, target), view }),
  runPlannedShift: ({ before, ...options }) => {
    const line = recordLine(new Line(options));
    if (before) line.pack(before);
    const boxes = runPlannedShift(line);
    return { boxes, packed: line.packed, packedItems: line.packedItems, view: line.view() };
  },
};

for (const task of workerData.tasks) parentPort.postMessage(jobs[workerData.job](task));
