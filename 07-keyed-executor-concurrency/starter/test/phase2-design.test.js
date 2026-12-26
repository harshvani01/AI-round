import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyedExecutor } from '../src/keyed-executor.js';
import { CancelledError, ExecutorClosedError } from '../src/errors.js';
import { expectEqual, flush, harness, rejected, resolved, snapshot, track } from './helpers.js';

function submitAll(h, jobs) {
  for (const [key, name] of jobs) h.submit(key, name);
}

test('a free slot goes to another key while same-key jobs wait their turn', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 2 }));
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['a', 'A3'], ['b', 'B1']]);
  await flush();
  expectEqual([...h.started].sort(), ['A1', 'B1'], 'B1 should not wait behind A2 and A3');
});

test('every free slot is used even when several jobs wait behind one busy key', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 3 }));
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['a', 'A3'], ['b', 'B1'], ['c', 'C1'], ['d', 'D1']]);
  await flush();
  assert.equal(h.active, 3, 'three slots, three runnable keys');
});

test('stats shows what is really running and what is still waiting', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1'], ['c', 'C1']]);
  await flush();
  expectEqual(snapshot(executor, 'queued', 'running'), { queued: 2, running: 2 });
  h.release('B1');
  await flush();
  expectEqual(snapshot(executor, 'queued', 'running'), { queued: 1, running: 2 });
  h.release('A1');
  await flush();
  expectEqual(snapshot(executor, 'queued', 'running'), { queued: 0, running: 2 });
  h.release('C1');
  h.fail('A2');
  await flush();
  const fields = ['queued', 'running', 'completed', 'failed', 'trackedKeys'];
  expectEqual(snapshot(executor, ...fields), {
    queued: 0, running: 0, completed: 3, failed: 1, trackedKeys: 0,
  });
});

test('stays within the limit and keeps per-key order while same-key jobs wait', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 2 }));
  const jobs = [['a', 'A1'], ['a', 'A2'], ['a', 'A3'], ['b', 'B1'], ['c', 'C1'], ['b', 'B2']];
  submitAll(h, jobs);
  for (const [, name] of jobs) h.release(name);
  await flush();
  assert.equal(h.started.length, 6);
  assert.ok(h.maxActive <= 2, `${h.maxActive} jobs ran at once`);
  expectEqual(h.started.filter((name) => name.startsWith('A')), ['A1', 'A2', 'A3']);
  expectEqual(h.started.filter((name) => name.startsWith('B')), ['B1', 'B2']);
});

test('submit after shutdown rejects with ExecutorClosedError and never runs the task', async () => {
  const executor = new KeyedExecutor();
  await resolved(executor.shutdown(), 'shutdown');
  let ran = false;
  let late;
  assert.doesNotThrow(() => {
    late = executor.submit('a', () => { ran = true; });
  }, 'submit must return a rejected promise, not throw');
  const error = await rejected(late, 'late job');
  assert.ok(error instanceof ExecutorClosedError, `rejected with ${error?.name}`);
  assert.equal(ran, false);
});

test('graceful shutdown waits for running and queued jobs, and they still run', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1']]);
  await flush();
  const done = track(executor.shutdown());
  await flush();
  assert.equal(done.status, 'pending');
  h.release('A1');
  await flush();
  assert.equal(done.status, 'pending', 'A2 and B1 are still outstanding');
  h.release('A2');
  h.release('B1');
  await flush();
  assert.equal(done.status, 'fulfilled');
  for (const name of ['A1', 'A2', 'B1']) assert.equal(h.outcome(name).value, name);
});

test('graceful shutdown rejects jobs submitted while it drains', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  h.submit('a', 'A1');
  await flush();
  const done = track(executor.shutdown());
  const late = h.submit('b', 'B1');
  await flush();
  assert.equal(late.status, 'rejected', 'B1 arrived after shutdown began');
  assert.ok(late.error instanceof ExecutorClosedError, `rejected with ${late.error?.name}`);
  expectEqual(h.started, ['A1']);
  h.release('A1');
  await flush();
  assert.equal(done.status, 'fulfilled');
});

test('graceful shutdown still resolves when some jobs fail', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1']]);
  await flush();
  const done = track(executor.shutdown());
  h.fail('A1');
  h.release('A2');
  h.fail('B1');
  await flush();
  const ended = `shutdown ended up ${done.status}: ${done.error?.message}`;
  assert.equal(done.status, 'fulfilled', ended);
  assert.equal(h.outcome('A2').value, 'A2');
});

test('forced shutdown rejects queued jobs with CancelledError and never runs them', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1']]);
  await flush();
  track(executor.shutdown({ graceful: false }));
  await flush();
  for (const name of ['A2', 'B1']) {
    const outcome = h.outcome(name);
    assert.equal(outcome.status, 'rejected', `${name} should be cancelled right away`);
    const cause = outcome.error?.name;
    assert.ok(outcome.error instanceof CancelledError, `${name} rejected with ${cause}`);
  }
  expectEqual(h.started, ['A1']);
});

test('forced shutdown lets running jobs finish before it resolves', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['b', 'B1'], ['a', 'A2']]);
  await flush();
  const done = track(executor.shutdown({ graceful: false }));
  await flush();
  assert.equal(done.status, 'pending', 'two jobs are still running');
  h.release('A1');
  await flush();
  assert.equal(done.status, 'pending', 'B1 is still running');
  h.release('B1');
  await flush();
  assert.equal(done.status, 'fulfilled');
  assert.equal(h.outcome('A1').value, 'A1');
  assert.equal(h.outcome('B1').value, 'B1');
});

test('stats counts cancelled jobs separately from failed ones', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1']]);
  await flush();
  track(executor.shutdown({ graceful: false }));
  await flush();
  expectEqual(snapshot(executor, 'queued', 'running', 'cancelled'), {
    queued: 0, running: 1, cancelled: 2,
  });
  h.release('A1');
  await flush();
  const fields = ['running', 'completed', 'failed', 'cancelled', 'trackedKeys'];
  expectEqual(snapshot(executor, ...fields), {
    running: 0, completed: 1, failed: 0, cancelled: 2, trackedKeys: 0,
  });
});

test('shutdown resolves on an idle executor, in either mode', async () => {
  await resolved(new KeyedExecutor().shutdown(), 'graceful shutdown');
  await resolved(new KeyedExecutor().shutdown({ graceful: false }), 'forced shutdown');
});

test('calling shutdown twice is harmless', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  h.submit('a', 'A1');
  await flush();
  const first = track(executor.shutdown());
  const second = track(executor.shutdown());
  await flush();
  expectEqual([first.status, second.status], ['pending', 'pending']);
  h.release('A1');
  await flush();
  expectEqual([first.status, second.status], ['fulfilled', 'fulfilled']);
  await resolved(executor.shutdown(), 'shutdown on an executor that is already idle');
});

test('a forced shutdown after a graceful one cancels what is still queued', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  submitAll(h, [['a', 'A1'], ['a', 'A2'], ['b', 'B1']]);
  await flush();
  const graceful = track(executor.shutdown());
  await flush();
  assert.equal(h.outcome('A2').status, 'pending', 'a graceful shutdown keeps queued jobs');
  const forced = track(executor.shutdown({ graceful: false }));
  await flush();
  for (const name of ['A2', 'B1']) {
    assert.ok(h.outcome(name).error instanceof CancelledError, `${name} should be cancelled`);
  }
  h.release('A1');
  await flush();
  expectEqual([graceful.status, forced.status], ['fulfilled', 'fulfilled']);
});
