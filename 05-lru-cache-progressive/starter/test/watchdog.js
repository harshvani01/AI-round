import { Worker } from 'node:worker_threads';

// A synchronous infinite loop in the code under test freezes the test runner for good, its
// timeouts included. This side thread notices that the main thread stopped ticking and ends the
// process with a message instead.
const STALL_SECONDS = 8;

const heartbeat = new Int32Array(new SharedArrayBuffer(4));
setInterval(() => Atomics.add(heartbeat, 0, 1), 250).unref();

const message =
  `Aborted: no progress for ${STALL_SECONDS} s. Is there an infinite loop in the code under ` +
  'test? Run one test at a time with --test-name-pattern to find it.\n';

const watcher = `
  const { workerData } = require('node:worker_threads');
  const { writeSync } = require('node:fs');
  let last = -1;
  let stalled = 0;
  setInterval(() => {
    const beat = Atomics.load(workerData.heartbeat, 0);
    stalled = beat === last ? stalled + 1 : 0;
    last = beat;
    if (stalled < ${STALL_SECONDS}) return;
    writeSync(2, workerData.message);
    process.kill(process.pid, 'SIGKILL');
  }, 1000);
`;

new Worker(watcher, { eval: true, workerData: { heartbeat, message } }).unref();
