import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2000;

/** Starts the real app on a free port with a fresh in-memory database. */
export async function startTestServer() {
  const db = createDb();
  const server = createApp({ db }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // A handler that never answers should fail the test fast instead of stalling the run.
  async function request(method, path, { payload, rawBody } = {}) {
    const body = rawBody ?? (payload === undefined ? undefined : JSON.stringify(payload));
    const response = await fetch(baseUrl + path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return { status: response.status, body: await response.json() };
  }

  return {
    db,
    get: (path) => request('GET', path),
    post: (path, payload) => request('POST', path, { payload }),
    postRaw: (path, rawBody) => request('POST', path, { rawBody }),
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

/** Books a car and asserts that the booking was accepted. */
export async function book(post, carId, startDate, endDate, customerId = 'cust-1') {
  const { status, body } = await post('/rentals', { carId, customerId, startDate, endDate });
  assert.equal(status, 201, `booking ${carId} ${startDate}..${endDate} should be accepted`);
  return body;
}

/** Adds whole days to a YYYY-MM-DD string. */
export function addDays(day, count) {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Small seeded random generator: the same "random" bookings on every run. */
export function mulberry32(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
