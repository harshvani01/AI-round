import test from 'node:test';
import assert from 'node:assert/strict';
import { lateFee, quote } from '../src/services/pricing.js';

const car = { id: 'car-x', dailyRateCents: 5000 };
const rentalDue = (endDate, dailyRateCents = 5000) => ({ endDate, dailyRateCents });

test('quote: rentals shorter than a week pay the full daily rate', () => {
  assert.equal(quote(car, '2026-03-01', '2026-03-04'), 15000, '3 days');
  assert.equal(quote(car, '2026-03-01', '2026-03-07'), 30000, '6 days');
});

test('quote: seven days is the first length that gets 10% off', () => {
  assert.equal(quote(car, '2026-03-01', '2026-03-08'), 31500);
});

test('quote: longer rentals keep the discount, also across a month end', () => {
  assert.equal(quote(car, '2026-03-01', '2026-03-09'), 36000, '8 days');
  assert.equal(quote(car, '2026-03-01', '2026-03-15'), 63000, '14 days');
  assert.equal(quote(car, '2026-03-28', '2026-04-05'), 36000, '8 days over a month end');
});

test('lateFee: nothing is due on or before the agreed end date', () => {
  assert.equal(lateFee(rentalDue('2026-03-13'), '2026-03-13'), 0, 'on the end date');
  assert.equal(lateFee(rentalDue('2026-03-13'), '2026-03-11'), 0, 'two days early');
});

test('lateFee: 150% of the daily rate for every late day', () => {
  assert.equal(lateFee(rentalDue('2026-03-13'), '2026-03-14'), 7500, '1 day late');
  assert.equal(lateFee(rentalDue('2026-03-30'), '2026-04-02'), 22500, '3 days, across a month end');
});

test('lateFee: uses the daily rate stored on the rental', () => {
  assert.equal(lateFee(rentalDue('2026-03-13', 8000), '2026-03-15'), 24000);
});
