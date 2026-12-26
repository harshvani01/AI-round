import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyedExecutor } from '../src/keyed-executor.js';
import {
  callDepth, createClock, createGauge, deferred, drive, expectEqual, flush, mulberry32,
  snapshot, tick, track,
} from './helpers.js';

// Safety net only: every test below also carries its own, much tighter, wall-clock guard.
const SAFETY = { timeout: 30000 };

// An executor that starts the next job from inside the previous one's completion handler
// grows the call stack with the backlog. The tasks below sample the stack depth; past
// MAX_DEPTH they stop throwing synchronously, so such an executor fails the depth assertion
// instead of overflowing the stack.
const MAX_DEPTH = 100;

test('a storm of 20,000 failing jobs on one key does not wedge the executor', SAFETY, async () => {
  const executor = new KeyedExecutor({ concurrency: 4 });
  const total = 20000;
  const gate = deferred();
  const errors = [];
  let rejections = 0;
  let wrongError = -1;
  let deepest = 0;
  track(executor.submit('user-1', () => gate.promise));
  for (let i = 0; i < total; i++) {
    errors.push(new Error(`smtp is down (#${i})`));
    track(
      executor.submit('user-1', () => {
        if (i % 8 === 0) deepest = Math.max(deepest, callDepth());
        if (deepest > MAX_DEPTH) return Promise.reject(errors[i]);
        throw errors[i];
      }),
      (state) => {
        rejections++;
        if (state.error !== errors[i] && wrongError < 0) wrongError = i;
      },
    );
  }
  const last = track(executor.submit('user-1', () => 'recovered'));
  await flush();
  gate.resolve('go');
  const how = await drive({
    done: () => last.status !== 'pending',
    progress: () => rejections,
    deadlineMs: 4000,
  });
  assert.equal(how, 'done', `${how}: ${rejections} of ${total} failing jobs settled`);
  assert.ok(deepest <= MAX_DEPTH, `the call stack grows with the backlog: ${deepest}+ frames deep`);
  assert.equal(last.value, 'recovered');
  assert.equal(wrongError, -1, `job #${wrongError} rejected with another job's error`);
  const idle = track(executor.onIdle());
  await flush();
  assert.equal(idle.status, 'fulfilled', 'onIdle never resolved');
  const fields = ['queued', 'running', 'completed', 'failed', 'trackedKeys'];
  expectEqual(snapshot(executor, ...fields), {
    queued: 0, running: 0, completed: 2, failed: total, trackedKeys: 0,
  });
});

test('20,000 jobs over 50 keys keep per-key order and the concurrency limit', SAFETY, async () => {
  const limit = 8;
  const total = 20000;
  const keyCount = 50;
  const executor = new KeyedExecutor({ concurrency: limit });
  const clock = createClock();
  const gauge = createGauge(limit);
  const rng = mulberry32(20240607);
  const nextSeq = new Array(keyCount).fill(0);
  const work = new Array(keyCount).fill(0);
  const jobs = [];
  let settled = 0;
  for (let id = 0; id < total; id++) {
    const k = Math.floor(rng() * keyCount);
    const key = `key-${k}`;
    const seq = nextSeq[k]++;
    const duration = 1 + Math.floor(rng() * 5);
    const fails = rng() < 0.05;
    work[k] += duration;
    const state = track(
      executor.submit(key, async () => {
        gauge.enter(key, seq);
        try {
          await clock.sleep(duration);
          if (fails) throw new Error(`job ${id} failed`);
          return id;
        } finally {
          gauge.leave(key);
        }
      }),
      () => {
        settled++;
      },
    );
    jobs.push({ state, fails });
  }
  const how = await drive({
    done: () => settled === total || gauge.violation !== null,
    progress: () => gauge.entered + gauge.left + settled,
    clock,
    deadlineMs: 4000,
  });
  assert.ok(!gauge.violation, gauge.violation);
  assert.equal(how, 'done', `${how}: ${settled} of ${total} jobs settled`);

  let wrong = -1;
  for (let id = 0; id < total && wrong < 0; id++) {
    const { state, fails } = jobs[id];
    const ok = fails
      ? state.status === 'rejected' && state.error?.message === `job ${id} failed`
      : state.status === 'fulfilled' && state.value === id;
    if (!ok) wrong = id;
  }
  assert.equal(wrong, -1, `job ${wrong} did not settle with its own outcome`);

  const idle = track(executor.onIdle());
  await flush();
  assert.equal(idle.status, 'fulfilled', 'onIdle never resolved');
  const failing = jobs.filter((job) => job.fails).length;
  const fields = ['queued', 'running', 'completed', 'failed', 'trackedKeys'];
  expectEqual(snapshot(executor, ...fields), {
    queued: 0, running: 0, completed: total - failing, failed: failing, trackedKeys: 0,
  });
  assert.equal(gauge.max, limit, 'with 50 busy keys all 8 slots should have been in use');
  const ideal = Math.max(work.reduce((sum, w) => sum + w, 0) / limit, ...work);
  const took = `took ${clock.now} time units, ideal is ~${Math.round(ideal)}`;
  assert.ok(clock.now <= ideal * 1.25, took);
});

test('hot keys with deep backlogs do not starve keys that have a single job', SAFETY, async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const clock = createClock();
  const startOrder = [];
  const job = (name) => async () => {
    startOrder.push(name);
    await clock.sleep(1);
  };
  const count = () => {
    settled++;
  };
  let settled = 0;
  let total = 0;
  for (const hot of ['hot-1', 'hot-2']) {
    for (let i = 0; i < 300; i++, total++) track(executor.submit(hot, job(`${hot}#${i}`)), count);
  }
  for (let c = 0; c < 5; c++, total++) track(executor.submit(`cold-${c}`, job(`cold-${c}`)), count);
  const how = await drive({
    done: () => settled === total,
    progress: () => startOrder.length + settled,
    clock,
    deadlineMs: 4000,
  });
  assert.equal(how, 'done', `${how}: ${settled} of ${total} jobs settled`);
  let lastCold = -1;
  startOrder.forEach((name, i) => {
    if (name.startsWith('cold-')) lastCold = i;
  });
  assert.ok(lastCold < 20, `the last cold-key job was started ${lastCold + 1}th of ${total}`);
});

test('a hot key with a blocked backlog does not slow down other keys', SAFETY, async () => {
  const executor = new KeyedExecutor({ concurrency: 8 });
  const gate = deferred();
  const hotCount = 60000;
  const coldCount = 10000;
  let hotStarted = 0;
  let hotSettled = 0;
  let coldSettled = 0;

  // Accepting a job must stay cheap however long the backlog is, so give up early if not.
  const startedAt = performance.now();
  const checkSubmitSpeed = (accepted) => {
    const elapsed = Math.round(performance.now() - startedAt);
    if (elapsed > 1500) assert.fail(`only ${accepted} jobs accepted after ${elapsed} ms`);
  };
  track(executor.submit('hot', () => gate.promise));
  for (let i = 0; i < hotCount; i++) {
    track(
      executor.submit('hot', async () => {
        hotStarted++;
      }),
      () => {
        hotSettled++;
      },
    );
    if (i % 500 === 0) checkSubmitSpeed(i);
  }
  for (let i = 0; i < coldCount; i++) {
    track(executor.submit(`cold-${i}`, tick), () => {
      coldSettled++;
    });
    if (i % 500 === 0) checkSubmitSpeed(hotCount + i);
  }
  const how = await drive({
    done: () => coldSettled === coldCount,
    progress: () => coldSettled,
    deadlineMs: 2500,
  });
  assert.equal(how, 'done', `${how}: ${coldSettled} of ${coldCount} cold jobs finished`);
  await flush();
  assert.equal(hotStarted + hotSettled, 0, 'the hot backlog must wait for its blocked first job');
  expectEqual(snapshot(executor, 'queued', 'running'), { queued: hotCount, running: 1 });
});

test('10,000 jobs on 10,000 different keys all complete within the limit', SAFETY, async () => {
  const limit = 8;
  const total = 10000;
  const executor = new KeyedExecutor({ concurrency: limit });
  const gauge = createGauge(limit);
  let settled = 0;
  for (let i = 0; i < total; i++) {
    const key = `user-${i}`;
    track(
      executor.submit(key, async () => {
        gauge.enter(key, 0);
        try {
          await tick();
        } finally {
          gauge.leave(key);
        }
      }),
      () => {
        settled++;
      },
    );
  }
  const how = await drive({
    done: () => settled === total || gauge.violation !== null,
    progress: () => gauge.entered + gauge.left + settled,
    deadlineMs: 4000,
  });
  assert.ok(!gauge.violation, gauge.violation);
  assert.equal(how, 'done', `${how}: ${settled} of ${total} jobs settled`);
  assert.equal(gauge.max, limit);
});
