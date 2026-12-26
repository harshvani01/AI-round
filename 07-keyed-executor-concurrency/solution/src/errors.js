/** Rejection reason for work submitted after `shutdown()` was called. */
export class ExecutorClosedError extends Error {
  constructor(message = 'executor is shut down') {
    super(message);
    this.name = 'ExecutorClosedError';
  }
}

/** Rejection reason for a queued job that a forced shutdown discarded. */
export class CancelledError extends Error {
  constructor(message = 'job was cancelled before it started') {
    super(message);
    this.name = 'CancelledError';
  }
}
