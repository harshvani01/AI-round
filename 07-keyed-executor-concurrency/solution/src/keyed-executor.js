import { CancelledError, ExecutorClosedError } from './errors.js';

/**
 * Runs async jobs under two rules:
 *  - jobs that share a key run one at a time, in submission order;
 *  - at most `concurrency` jobs run at once, across all keys.
 *
 * Every key owns a lane: a FIFO of waiting jobs plus a busy flag. A lane that is
 * idle and has work waits in the `#ready` queue, and a job leaves its lane only when
 * a slot is free, so a lane stuck behind its own running job never holds a slot.
 */
export class KeyedExecutor {
  #limit;
  #lanes = new Map();
  #ready = [];
  #queued = 0;
  #running = 0;
  #completed = 0;
  #failed = 0;
  #cancelled = 0;
  #closed = false;
  #idleWaiters = [];

  /** @param {{ concurrency?: number }} [options] */
  constructor({ concurrency = 4 } = {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new RangeError('concurrency must be a positive integer');
    }
    this.#limit = concurrency;
  }

  /**
   * Schedules `task` behind every earlier job that has the same key. Never throws:
   * after `shutdown()` the returned promise rejects with `ExecutorClosedError`.
   * @param {string} key
   * @param {() => unknown | Promise<unknown>} task
   * @returns {Promise<unknown>} settles with the outcome of `task`
   */
  submit(key, task) {
    if (this.#closed) {
      return Promise.reject(new ExecutorClosedError());
    }
    return new Promise((resolve, reject) => {
      let lane = this.#lanes.get(key);
      if (!lane) {
        lane = { key, queue: [], busy: false };
        this.#lanes.set(key, lane);
      }
      lane.queue.push({ task, resolve, reject });
      this.#queued++;
      if (!lane.busy && lane.queue.length === 1) {
        this.#ready.push(lane);
      }
      this.#pump();
    });
  }

  /** @returns {Promise<void>} resolves once nothing is queued or running */
  onIdle() {
    if (this.#queued === 0 && this.#running === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }

  /**
   * Stops accepting work. Graceful: run everything already submitted. Forced: reject
   * the queued jobs with `CancelledError` and only let the running ones finish.
   * @param {{ graceful?: boolean }} [options]
   * @returns {Promise<void>} resolves once nothing is running
   */
  shutdown({ graceful = true } = {}) {
    this.#closed = true;
    if (!graceful) {
      this.#cancelQueued();
    }
    return this.onIdle();
  }

  /** @returns {{ queued: number, running: number, trackedKeys: number,
   *   completed: number, failed: number, cancelled: number }} */
  stats() {
    return {
      queued: this.#queued,
      running: this.#running,
      trackedKeys: this.#lanes.size,
      completed: this.#completed,
      failed: this.#failed,
      cancelled: this.#cancelled,
    };
  }

  #pump() {
    while (this.#running < this.#limit && this.#ready.length > 0) {
      const lane = this.#ready.shift();
      const job = lane.queue.shift();
      lane.busy = true;
      this.#queued--;
      this.#running++;
      void this.#run(lane, job);
    }
  }

  async #run(lane, job) {
    // Yield first: a task that throws synchronously must not recurse through #pump.
    await null;
    try {
      const value = await job.task();
      this.#completed++;
      job.resolve(value);
    } catch (error) {
      this.#failed++;
      job.reject(error);
    } finally {
      this.#running--;
      lane.busy = false;
      if (lane.queue.length > 0) {
        this.#ready.push(lane);
      } else {
        this.#lanes.delete(lane.key);
      }
      this.#pump();
      this.#notifyIfIdle();
    }
  }

  #cancelQueued() {
    for (const lane of this.#lanes.values()) {
      for (const job of lane.queue) {
        job.reject(new CancelledError());
      }
      this.#queued -= lane.queue.length;
      this.#cancelled += lane.queue.length;
      lane.queue.length = 0;
      if (!lane.busy) {
        this.#lanes.delete(lane.key);
      }
    }
    this.#ready.length = 0;
  }

  #notifyIfIdle() {
    if (this.#queued === 0 && this.#running === 0) {
      for (const resolve of this.#idleWaiters.splice(0)) {
        resolve();
      }
    }
  }
}
