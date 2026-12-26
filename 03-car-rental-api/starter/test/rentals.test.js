import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, book, mulberry32, startTestServer } from './helpers.js';

test('creates a rental and quotes the price in cents', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);

  const { status, body } = await post('/rentals', {
    carId: 'car-04',
    customerId: 'cust-2',
    startDate: '2026-03-10',
    endDate: '2026-03-13',
  });

  assert.equal(status, 201);
  assert.deepEqual(body, {
    id: 'rental-1',
    carId: 'car-04',
    customerId: 'cust-2',
    startDate: '2026-03-10',
    endDate: '2026-03-13',
    dailyRateCents: 5000,
    totalPriceCents: 15000,
    status: 'active',
  });
});

test('rejects malformed booking requests with 400 invalid_request', async (t) => {
  const { post, postRaw, close } = await startTestServer();
  t.after(close);
  const valid = {
    carId: 'car-01',
    customerId: 'cust-1',
    startDate: '2026-03-10',
    endDate: '2026-03-12',
  };
  const badPayloads = [
    undefined,
    {},
    { ...valid, carId: undefined },
    { ...valid, customerId: 42 },
    { ...valid, startDate: '10/03/2026' },
    { ...valid, endDate: '2026-02-30' },
    { ...valid, endDate: valid.startDate },
    { ...valid, endDate: '2026-03-09' },
  ];

  for (const payload of badPayloads) {
    const { status, body } = await post('/rentals', payload);
    assert.equal(status, 400, `${JSON.stringify(payload)} should be rejected`);
    assert.equal(body.error, 'invalid_request');
  }

  const malformed = await postRaw('/rentals', '{"carId":');
  assert.equal(malformed.status, 400, 'broken JSON should be a 400, not a 500');
  assert.equal(malformed.body.error, 'invalid_request');
});

test('unknown car or customer is a 404', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const valid = {
    carId: 'car-01',
    customerId: 'cust-1',
    startDate: '2026-03-10',
    endDate: '2026-03-12',
  };

  const unknownCar = await post('/rentals', { ...valid, carId: 'car-99' });
  assert.equal(unknownCar.status, 404);
  assert.equal(unknownCar.body.error, 'not_found');

  const unknownCustomer = await post('/rentals', { ...valid, customerId: 'cust-9' });
  assert.equal(unknownCustomer.status, 404);
  assert.equal(unknownCustomer.body.error, 'not_found');
});

test('rejects a booking that overlaps an existing one with 409 car_unavailable', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  await book(post, 'car-01', '2026-03-10', '2026-03-15');
  const clashes = [
    ['2026-03-10', '2026-03-15'],
    ['2026-03-08', '2026-03-11'],
    ['2026-03-14', '2026-03-18'],
    ['2026-03-11', '2026-03-13'],
  ];

  for (const [startDate, endDate] of clashes) {
    const { status, body } = await post('/rentals', {
      carId: 'car-01',
      customerId: 'cust-2',
      startDate,
      endDate,
    });
    assert.equal(status, 409, `${startDate}..${endDate} overlaps the existing booking`);
    assert.equal(body.error, 'car_unavailable');
  }

  const otherCar = await post('/rentals', {
    carId: 'car-02',
    customerId: 'cust-2',
    startDate: '2026-03-10',
    endDate: '2026-03-15',
  });
  assert.equal(otherCar.status, 201, 'a different car is still free for the same dates');
});

test('back-to-back bookings are allowed: the end date is free for the next renter', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  await book(post, 'car-01', '2026-03-10', '2026-03-15');

  await book(post, 'car-01', '2026-03-15', '2026-03-20', 'cust-2');
  await book(post, 'car-01', '2026-03-05', '2026-03-10', 'cust-3');
});

test('rejects a booking that fully contains an existing one', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  await book(post, 'car-01', '2026-03-10', '2026-03-12');

  const { status, body } = await post('/rentals', {
    carId: 'car-01',
    customerId: 'cust-2',
    startDate: '2026-03-05',
    endDate: '2026-03-20',
  });

  assert.equal(status, 409, 'a long booking cannot swallow a shorter one');
  assert.equal(body.error, 'car_unavailable');
});

test('randomized bookings on one car never double-book a day', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const random = mulberry32(2026);
  const takenDays = new Set();

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const startDate = addDays('2026-06-01', Math.floor(random() * 40));
    const endDate = addDays(startDate, 1 + Math.floor(random() * 12));
    const days = [];
    for (let day = startDate; day < endDate; day = addDays(day, 1)) days.push(day);
    const fits = days.every((day) => !takenDays.has(day));

    const { status } = await post('/rentals', {
      carId: 'car-01',
      customerId: 'cust-1',
      startDate,
      endDate,
    });

    const expected = fits ? 201 : 409;
    assert.equal(status, expected, `${startDate}..${endDate}: expected ${expected}, got ${status}`);
    if (fits) days.forEach((day) => takenDays.add(day));
  }
});

test('a seven-day booking already gets the 10% long-rental discount', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);

  const week = await book(post, 'car-04', '2026-03-01', '2026-03-08');
  const sixDays = await book(post, 'car-05', '2026-03-01', '2026-03-07');

  assert.equal(week.totalPriceCents, 31500, '7 days x 5000, minus 10%');
  assert.equal(sixDays.totalPriceCents, 33000, '6 days x 5500, no discount');
});

test('a returned rental is listed as returned and can be filtered by status', async (t) => {
  const { get, post, close } = await startTestServer();
  t.after(close);
  const rental = await book(post, 'car-04', '2026-03-10', '2026-03-13', 'cust-2');

  const returned = await post(`/rentals/${rental.id}/return`, { returnedOn: '2026-03-13' });
  assert.equal(returned.status, 200);
  assert.equal(returned.body.status, 'returned');

  const all = await get('/customers/cust-2/rentals');
  assert.deepEqual(all.body.map((r) => r.status), ['returned'], 'status after the return');
  assert.equal(all.body[0].returnedOn, '2026-03-13', 'the list shows the return date');
  assert.equal(all.body[0].totalChargedCents, 15000, 'and the final charge');
  const active = await get('/customers/cust-2/rentals?status=active');
  assert.equal(active.body.length, 0, 'no active rentals are left');
  const done = await get('/customers/cust-2/rentals?status=returned');
  assert.deepEqual(done.body.map((r) => r.id), [rental.id]);
});

test('a returned car can be rented again for dates inside the old booking', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const first = await book(post, 'car-04', '2026-03-10', '2026-03-13');
  const returned = await post(`/rentals/${first.id}/return`, { returnedOn: '2026-03-11' });
  assert.equal(returned.status, 200);

  const second = await post('/rentals', {
    carId: 'car-04',
    customerId: 'cust-2',
    startDate: '2026-03-12',
    endDate: '2026-03-14',
  });

  assert.equal(second.status, 201, 'the car is back on the lot, so it is free again');
});

test('returning the same rental twice is a 409 already_returned', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const rental = await book(post, 'car-04', '2026-03-10', '2026-03-13');
  const url = `/rentals/${rental.id}/return`;
  assert.equal((await post(url, { returnedOn: '2026-03-13' })).status, 200);

  const again = await post(url, { returnedOn: '2026-03-14' });

  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'already_returned');
});

test('a late return adds 150% of the daily rate for each late day to the total', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const rental = await book(post, 'car-04', '2026-03-10', '2026-03-13');

  const { status, body } = await post(`/rentals/${rental.id}/return`, {
    returnedOn: '2026-03-15',
  });

  assert.equal(status, 200);
  assert.equal(body.returnedOn, '2026-03-15');
  assert.equal(body.lateFeeCents, 15000, '2 late days x 5000 x 150%');
  assert.equal(body.totalChargedCents, 30000, 'booked 15000 + late fee 15000');
});

test('on-time and early returns have no late fee and no refund', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const onTime = await book(post, 'car-04', '2026-03-10', '2026-03-13');
  const early = await book(post, 'car-05', '2026-03-10', '2026-03-13');

  const first = await post(`/rentals/${onTime.id}/return`, { returnedOn: '2026-03-13' });
  const second = await post(`/rentals/${early.id}/return`, { returnedOn: '2026-03-11' });

  assert.deepEqual(
    [first.status, first.body.lateFeeCents, first.body.totalChargedCents],
    [200, 0, 15000],
  );
  assert.deepEqual(
    [second.status, second.body.lateFeeCents, second.body.totalChargedCents],
    [200, 0, 16500],
  );
});

test('return rejects an unknown rental and an invalid returnedOn date', async (t) => {
  const { post, close } = await startTestServer();
  t.after(close);
  const rental = await book(post, 'car-04', '2026-03-10', '2026-03-13');

  const unknown = await post('/rentals/rental-99/return', { returnedOn: '2026-03-13' });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'not_found');

  const badPayloads = [
    undefined,
    {},
    { returnedOn: '2026-02-30' },
    { returnedOn: '2026-03-09' },
  ];
  for (const payload of badPayloads) {
    const { status, body } = await post(`/rentals/${rental.id}/return`, payload);
    assert.equal(status, 400, `${JSON.stringify(payload)} should be rejected`);
    assert.equal(body.error, 'invalid_request');
  }
});

test('customer rentals: ordered by start date, status filter, 404 and 400', async (t) => {
  const { get, post, close } = await startTestServer();
  t.after(close);
  const may = await book(post, 'car-01', '2026-05-01', '2026-05-03', 'cust-1');
  const march = await book(post, 'car-02', '2026-03-01', '2026-03-03', 'cust-1');
  const april = await book(post, 'car-03', '2026-04-01', '2026-04-03', 'cust-2');

  const mine = await get('/customers/cust-1/rentals');
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.map((r) => r.id), [march.id, may.id]);

  const active = await get('/customers/cust-2/rentals?status=active');
  assert.deepEqual(active.body.map((r) => r.id), [april.id]);

  const nobody = await get('/customers/cust-3/rentals');
  assert.deepEqual(nobody.body, []);

  const unknown = await get('/customers/cust-9/rentals');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'not_found');

  const badStatus = await get('/customers/cust-1/rentals?status=pending');
  assert.equal(badStatus.status, 400);
  assert.equal(badStatus.body.error, 'invalid_request');
});
