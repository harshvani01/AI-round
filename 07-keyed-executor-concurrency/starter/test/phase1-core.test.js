import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyedExecutor } from '../src/keyed-executor.js';
import { expectEqual, flush, harness, rejected, resolved, snapshot, track } from './helpers.js';

test('submit resolves with the value the task returns', async () => {
  const executor = new KeyedExecutor();
  assert.equal(await resolved(executor.submit('k', () => 42)), 42);
  assert.equal(await resolved(executor.submit('k', async () => 'later')), 'later');
});

test('submit rejects with the error the task threw', async () => {
  const executor = new KeyedExecutor();
  const boom = new Error('boom');
  const error = await rejected(executor.submit('k', async () => { throw boom; }));
  assert.equal(error, boom);
});

test('a task that throws synchronously rejects the promise instead of throwing', async () => {
  const executor = new KeyedExecutor();
  const boom = new Error('sync boom');
  let promise;
  assert.doesNotThrow(() => {
    promise = executor.submit('k', () => { throw boom; });
  });
  assert.equal(await rejected(promise), boom);
});

test('jobs with the same key run one at a time, in submission order', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 4 }));
  h.submit('a', 'A1');
  h.submit('a', 'A2');
  h.submit('a', 'A3');
  await flush();
  expectEqual(h.started, ['A1']);
  h.release('A1');
  await flush();
  expectEqual(h.started, ['A1', 'A2']);
  h.release('A2');
  h.release('A3');
  await flush();
  expectEqual(h.started, ['A1', 'A2', 'A3']);
  assert.equal(h.maxActive, 1);
  assert.equal(h.outcome('A3').value, 'A3');
});

test('jobs with different keys run in parallel', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 4 }));
  h.submit('a', 'A1');
  h.submit('b', 'B1');
  h.submit('c', 'C1');
  await flush();
  expectEqual([...h.started].sort(), ['A1', 'B1', 'C1']);
  assert.equal(h.active, 3);
});

test('never runs more jobs at once than the concurrency limit', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 3 }));
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  for (const name of names) h.submit(name.toLowerCase(), name);
  await flush();
  assert.equal(h.started.length, 3);
  h.release('A');
  await flush();
  assert.equal(h.started.length, 4);
  for (const name of names) h.release(name);
  await flush();
  assert.equal(h.started.length, 8);
  assert.equal(h.maxActive, 3);
});

test('the default concurrency is 4', async () => {
  const h = harness(new KeyedExecutor());
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f']) h.submit(key, key.toUpperCase());
  await flush();
  assert.equal(h.started.length, 4);
});

test('the constructor rejects a concurrency that is not a positive integer', () => {
  for (const bad of [0, -1, 1.5, Number.NaN, '2']) {
    assert.throws(
      () => new KeyedExecutor({ concurrency: bad }),
      RangeError,
      `concurrency ${String(bad)} should be rejected`,
    );
  }
});

test('onIdle resolves right away on an executor that never had work', async () => {
  const executor = new KeyedExecutor();
  await resolved(executor.onIdle(), 'onIdle');
});

test('onIdle resolves only after every submitted job has finished', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  h.submit('a', 'A1');
  h.submit('a', 'A2');
  h.submit('b', 'B1');
  const first = track(executor.onIdle());
  const second = track(executor.onIdle());
  await flush();
  assert.equal(first.status, 'pending');
  h.release('A1');
  h.release('B1');
  await flush();
  assert.equal(first.status, 'pending', 'A2 is still outstanding');
  h.release('A2');
  await flush();
  assert.equal(first.status, 'fulfilled');
  assert.equal(second.status, 'fulfilled');
});

test('stats counts queued, running and completed jobs', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  const h = harness(executor);
  h.submit('a', 'A1');
  h.submit('b', 'B1');
  h.submit('c', 'C1');
  await flush();
  const fields = ['queued', 'running', 'completed', 'failed'];
  expectEqual(snapshot(executor, ...fields), { queued: 2, running: 1, completed: 0, failed: 0 });
  h.release('A1');
  await flush();
  expectEqual(snapshot(executor, ...fields), { queued: 1, running: 1, completed: 1, failed: 0 });
  h.release('B1');
  h.release('C1');
  await flush();
  expectEqual(snapshot(executor, ...fields), { queued: 0, running: 0, completed: 3, failed: 0 });
});

test('a key can be reused after all of its jobs have finished', async () => {
  const executor = new KeyedExecutor();
  assert.equal(await resolved(executor.submit('a', () => 1)), 1);
  await resolved(executor.onIdle(), 'onIdle');
  assert.equal(await resolved(executor.submit('a', () => 2)), 2);
});

test('a job submitted while an earlier one on its key is running waits for it', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 4 }));
  h.submit('a', 'A1');
  h.submit('a', 'A2');
  await flush();
  h.release('A1');
  await flush();
  h.submit('a', 'A3');
  await flush();
  expectEqual(h.started, ['A1', 'A2'], 'A3 must wait for A2');
  h.release('A2');
  await flush();
  expectEqual(h.started, ['A1', 'A2', 'A3']);
  assert.equal(h.maxActive, 1);
});

test('a task may submit a follow-up job on its own key', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const order = [];
  let followUp;
  const first = track(
    executor.submit('a', async () => {
      order.push('first');
      followUp = executor.submit('a', async () => {
        order.push('second');
        return 'second';
      });
      return 'first';
    }),
  );
  await flush();
  assert.equal(first.value, 'first');
  assert.equal(await resolved(followUp, 'follow-up'), 'second');
  expectEqual(order, ['first', 'second']);
});

test('a failing job does not stop later jobs on the same key', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 4 }));
  h.submit('a', 'A1');
  h.submit('a', 'A2');
  h.submit('a', 'A3');
  await flush();
  h.fail('A1', new Error('A1 failed'));
  await flush();
  expectEqual(h.started, ['A1', 'A2'], 'A2 should start after A1 failed');
  h.release('A2');
  h.release('A3');
  await flush();
  assert.equal(h.outcome('A1').error.message, 'A1 failed');
  assert.equal(h.outcome('A2').value, 'A2');
  assert.equal(h.outcome('A3').value, 'A3');
});

test('onIdle resolves after failures and the counters add up', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  h.submit('a', 'A1');
  h.submit('a', 'A2');
  h.submit('b', 'B1');
  h.fail('A1');
  h.release('A2');
  h.fail('B1');
  const idle = track(executor.onIdle());
  await flush();
  assert.equal(idle.status, 'fulfilled', 'onIdle never resolved');
  const fields = ['queued', 'running', 'completed', 'failed'];
  expectEqual(snapshot(executor, ...fields), { queued: 0, running: 0, completed: 1, failed: 2 });
});

test('a failed job does not block a job on another key when concurrency is 1', async () => {
  const h = harness(new KeyedExecutor({ concurrency: 1 }));
  h.submit('a', 'A1');
  h.submit('b', 'B1');
  h.fail('A1');
  h.release('B1');
  await flush();
  assert.equal(h.outcome('B1').status, 'fulfilled', 'B1 never ran after A1 failed');
});

test('keeps accepting work after more failures than the concurrency limit', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  for (const key of ['a', 'b', 'c']) {
    track(executor.submit(key, () => Promise.reject(new Error(`${key} failed`))));
  }
  await flush();
  assert.equal(await resolved(executor.submit('d', () => 'still alive'), 'job d'), 'still alive');
});

test('a task that throws synchronously does not block a job on another key', async () => {
  const executor = new KeyedExecutor({ concurrency: 1 });
  track(executor.submit('a', () => { throw new Error('sync boom'); }));
  assert.equal(await resolved(executor.submit('b', () => 'ok'), 'job b'), 'ok');
});

test('keys are forgotten once their jobs are done', async () => {
  const executor = new KeyedExecutor({ concurrency: 2 });
  const h = harness(executor);
  h.submit('a', 'A1');
  h.submit('b', 'B1');
  h.submit('a', 'A2');
  await flush();
  assert.equal(executor.stats().trackedKeys, 2, 'two keys have work in flight');
  h.release('A1');
  h.release('A2');
  h.release('B1');
  const idle = track(executor.onIdle());
  await flush();
  assert.equal(idle.status, 'fulfilled');
  assert.equal(executor.stats().trackedKeys, 0, 'idle keys must not be remembered');
});
