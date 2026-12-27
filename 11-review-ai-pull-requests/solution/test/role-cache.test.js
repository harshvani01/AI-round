import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup, titles } from './helpers.js';

const LIST = '/workspaces/acme/documents';

test('listing 200 documents takes 2 queries', async () => {
  const { call, store, write } = await setup();
  for (let i = 0; i < 200; i++) await write('eli', `Doc ${i}`);
  store.queries = 0;
  assert.equal(titles(await call('vera', 'GET', `${LIST}?limit=100`)).length, 100);
  assert.equal(store.queries, 2);
});

test('a changed role is used by the next request', async () => {
  const { call } = await setup();
  assert.equal((await call('vera', 'POST', LIST, { title: 'Mine' })).status, 403);
  await call('ada', 'PUT', '/workspaces/acme/members/vera', { role: 'editor' });
  assert.equal((await call('vera', 'POST', LIST, { title: 'Mine' })).status, 201);
});

test('people without a role are still rejected, also the second time', async () => {
  const { call } = await setup();
  assert.equal((await call('nina', 'GET', LIST)).status, 403);
  assert.equal((await call('nina', 'GET', LIST)).status, 403);
});

test('a role counts in its own workspace only', async () => {
  const { call, store } = await setup();
  await store.putRole('globex', 'gus', 'admin');
  await store.putRole('globex', 'ada', 'viewer');
  const secret = { title: 'Salaries', private: true };
  await call('gus', 'POST', '/workspaces/globex/documents', secret);
  assert.equal((await call('ada', 'GET', LIST)).status, 200);
  assert.deepEqual(titles(await call('ada', 'GET', '/workspaces/globex/documents')), []);
  assert.equal((await call('ada', 'POST', '/workspaces/globex/documents', { title: 'Mine' })).status, 403);
});

test('a member who was active before the removal has no access afterwards', async () => {
  const { call } = await setup();
  assert.equal((await call('vera', 'GET', LIST)).status, 200);
  await call('ada', 'DELETE', '/workspaces/acme/members/vera');
  assert.equal((await call('vera', 'GET', LIST)).status, 403);
});
