import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './world.js';

test('PR 2: an admin of one workspace has no extra rights in another one', async () => {
  const { call, list, write } = await world();
  await write('gus', 'globex', 'Salaries', { private: true });
  const plan = await write('gus', 'globex', 'Plan');

  assert.equal((await list('ada', 'acme')).status, 200);
  const seen = await list('ada', 'globex');
  assert.deepEqual(seen.titles, ['Plan'], `a viewer of globex was shown: ${seen.titles.join(', ')}`);
  const { status } = await call('ada', 'PATCH', `/documents/${plan.id}`, { title: 'Changed', version: 1 });
  assert.equal(status, 403, `a viewer of globex could edit there (${status})`);
});

test('PR 2: a removed member is locked out from the next request on', async () => {
  const { call, list } = await world();
  assert.equal((await list('vera', 'acme')).status, 200);
  await call('ada', 'DELETE', '/workspaces/acme/members/vera');
  const { status } = await list('vera', 'acme');
  assert.equal(status, 403, `vera was removed and still got a ${status}`);
});

test('PR 2: a new role counts from the next request on', async () => {
  const { call, list } = await world();
  assert.equal((await list('vera', 'acme')).status, 200);
  await call('ada', 'PUT', '/workspaces/acme/members/vera', { role: 'editor' });
  assert.equal((await call('vera', 'POST', '/workspaces/acme/documents', { title: 'Mine' })).status, 201);
});

test('PR 2: listing 60 documents takes at most 3 queries', async () => {
  const { list, store, write } = await world();
  for (let i = 0; i < 60; i++) await write('eli', 'acme', `Doc ${i}`);
  store.queries = 0;
  await list('vera', 'acme');
  assert.ok(store.queries <= 3, `${store.queries} queries for one list`);
});
