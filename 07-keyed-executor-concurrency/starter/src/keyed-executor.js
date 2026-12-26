import { Semaphore } from './semaphore.js';

/**
 * Runs async jobs under two rules:
 *  - jobs that share a key run one at a time, in submission order;
 *  - at most `concurrency` jobs run at once, across all keys.
 */
export class KeyedExecutor {
  #semaphore;
  #chains = new Map();
  #queued = 0;
  #running = 0;
  #completed = 0;
  #failed = 0;
  #idleWaiters = [];

  /** @param {{ concurrency?: number }} [options] */
  constructor({ concurrency = 4 } = {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new RangeError('concurrency must be a positive integer');
    }
    this.#semaphore = new Semaphore(concurrency);
  }

  /**
   * Schedules `task` behind every earlier job that has the same key.
   * @param {string} key
   * @param {() => unknown | Promise<unknown>} task
   * @returns {Promise<unknown>} settles with the outcome of `task`
   */
  submit(key, task) {
    this.#queued++;
    const previous = this.#chains.get(key) ?? Promise.resolve();
    const result = this.#semaphore.acquire().then((release) =>
      previous
        .then(() => this.#run(task))
        .then((value) => {
          release();
          return value;
        }),
    );
    this.#chains.set(key, result);
    return result;
  }

  /** @returns {Promise<void>} resolves once nothing is queued or running */
  onIdle() {
    if (this.#queued === 0 && this.#running === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }

  /**
   * Stops accepting work.
   * @param {{ graceful?: boolean }} [options]
   * @returns {Promise<void>}
   */
  async shutdown({ graceful = true } = {}) {
    // TODO: implement (phase 2)
    throw new Error('shutdown is not implemented yet');
  }

  /** @returns {{ queued: number, running: number, trackedKeys: number,
   *   completed: number, failed: number }} */
  stats() {
    return {
      queued: this.#queued,
      running: this.#running,
      trackedKeys: this.#chains.size,
      completed: this.#completed,
      failed: this.#failed,
    };
  }

  async #run(task) {
    this.#queued--;
    this.#running++;
    try {
      const value = await task();
      this.#completed++;
      return value;
    } catch (error) {
      this.#failed++;
      throw error;
    } finally {
      this.#running--;
      this.#notifyIfIdle();
    }
  }

  #notifyIfIdle() {
    if (this.#queued === 0 && this.#running === 0) {
      for (const resolve of this.#idleWaiters.splice(0)) {
        resolve();
      }
    }
  }
}
