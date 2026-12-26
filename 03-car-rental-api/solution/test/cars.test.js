import test from 'node:test';
import assert from 'node:assert/strict';
import { book, startTestServer } from './helpers.js';

const ids = (body) => body.items.map((car) => car.id);

test('lists the first page of cars with paging metadata', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { status, body } = await get('/cars');

  assert.equal(status, 200);
  assert.equal(body.total, 13);
  assert.equal(body.items.length, 10);
  assert.equal(body.page, 1);
  assert.equal(body.pageSize, 10);
  assert.equal(body.nextPage, 2);
  assert.deepEqual(body.items[0], {
    id: 'car-01',
    make: 'Toyota',
    model: 'Yaris',
    category: 'compact',
    seats: 5,
    dailyRateCents: 3500,
  });
});

test('returns one car by id and a 404 for an unknown id', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const found = await get('/cars/car-07');
  assert.equal(found.status, 200);
  assert.equal(found.body.model, 'Explorer');

  const missing = await get('/cars/car-99');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, 'not_found');
});

test('category filter matches the whole category: van does not include minivan', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { body } = await get('/cars?category=van');

  assert.deepEqual(ids(body), ['car-11', 'car-12']);
});

test('category filter ignores letter case', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { body } = await get('/cars?category=SUV');

  assert.deepEqual(ids(body), ['car-06', 'car-07', 'car-08']);
});

test('category and seats filters combine, and seats is a minimum', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const suvs = await get('/cars?category=suv&seats=7');
  assert.deepEqual(ids(suvs.body), ['car-07', 'car-08']);

  const big = await get('/cars?seats=12');
  assert.deepEqual(ids(big.body), ['car-11', 'car-12']);
});

test('second page of five returns the right cars and numeric paging fields', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { body } = await get('/cars?page=2&pageSize=5');

  assert.deepEqual(ids(body), ['car-06', 'car-07', 'car-08', 'car-09', 'car-10']);
  const { page, pageSize, total, nextPage } = body;
  const expected = { page: 2, pageSize: 5, total: 13, nextPage: 3 };
  assert.deepEqual({ page, pageSize, total, nextPage }, expected);
});

test('the last page has no nextPage', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { body } = await get('/cars?page=3&pageSize=5');

  assert.deepEqual(ids(body), ['car-11', 'car-12', 'car-13']);
  assert.equal(body.nextPage, null);
});

test('a page that ends exactly on the last car has no nextPage', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);

  const { body } = await get('/cars?seats=5&page=2&pageSize=6');

  assert.equal(body.total, 12, 'every car with at least five seats');
  assert.equal(body.items.length, 6);
  assert.equal(body.nextPage, null, 'cars 7 to 12 of 12 are the last page');
});

test('rejects invalid query parameters with 400 invalid_request', async (t) => {
  const { get, close } = await startTestServer();
  t.after(close);
  const badUrls = [
    '/cars?page=0',
    '/cars?page=abc',
    '/cars?pageSize=0',
    '/cars?pageSize=51',
    '/cars?seats=-1',
    '/cars?category=van&category=suv',
    '/cars?from=2026-03-01',
    '/cars?from=2026-03-01&to=2026-03-01',
    '/cars?from=2026-03-05&to=2026-03-01',
    '/cars?from=2026-03-01&to=2026-02-30',
  ];

  for (const url of badUrls) {
    const { status, body } = await get(url);
    assert.equal(status, 400, `${url} should be rejected`);
    assert.equal(body.error, 'invalid_request', `${url} should report invalid_request`);
  }
});

test('from/to hides cars booked in that window but allows back-to-back dates', async (t) => {
  const { get, post, close } = await startTestServer();
  t.after(close);
  await book(post, 'car-01', '2026-03-10', '2026-03-15');
  const compactFor = async (from, to) => {
    const { body } = await get(`/cars?category=compact&from=${from}&to=${to}`);
    return ids(body);
  };

  assert.deepEqual(await compactFor('2026-03-12', '2026-03-18'), ['car-02', 'car-03']);
  assert.deepEqual(await compactFor('2026-03-08', '2026-03-12'), ['car-02', 'car-03']);
  assert.deepEqual(await compactFor('2026-03-15', '2026-03-20'), ['car-01', 'car-02', 'car-03']);
  assert.deepEqual(await compactFor('2026-03-05', '2026-03-10'), ['car-01', 'car-02', 'car-03']);
});

test('from/to hides a car whose booking sits inside the requested window', async (t) => {
  const { get, post, close } = await startTestServer();
  t.after(close);
  await book(post, 'car-01', '2026-03-10', '2026-03-15');

  const { body } = await get('/cars?category=compact&from=2026-03-01&to=2026-03-28');

  assert.deepEqual(ids(body), ['car-02', 'car-03']);
});
