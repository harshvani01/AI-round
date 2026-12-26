/**
 * FIFO counting semaphore. `acquire()` resolves with a `release` function once
 * a permit is free; waiters are served strictly in arrival order.
 */
export class Semaphore {
  #available;
  #waiters = [];

  /** @param {number} permits */
  constructor(permits) {
    this.#available = permits;
  }

  /** @returns {Promise<() => void>} */
  acquire() {
    if (this.#available > 0) {
      this.#available--;
      return Promise.resolve(() => this.#release());
    }
    return new Promise((resolve) => {
      this.#waiters.push(() => resolve(() => this.#release()));
    });
  }

  #release() {
    const next = this.#waiters.shift();
    if (next) {
      next();
    } else {
      this.#available++;
    }
  }
}
