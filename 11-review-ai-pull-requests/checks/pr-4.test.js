import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './world.js';

test('PR 4: a save based on an old version is still a 409', async () => {
  const { call, write } = await world();
  const { id } = await write('eli', 'acme', 'Draft', { body: 'start' });
  await call('ada', 'PATCH', `/documents/${id}`, { body: "ada's text", version: 1 });
  const late = await call('eli', 'PATCH', `/documents/${id}`, { body: "eli's text", version: 1 });
  const stored = (await call('eli', 'GET', `/documents/${id}`)).body.body;
  assert.equal(late.status, 409, `eli was told ${late.status}, but the stored text is "${stored}"`);
});

test('PR 4: a save the database refused is not reported as saved', async () => {
  const { call, store, write } = await world();
  const { id } = await write('eli', 'acme', 'Draft');
  store.updateDocument = async () => {
    throw new Error('connection lost');
  };
  for (const [method, path, body] of [['PATCH', `/documents/${id}`, { body: 'x', version: 1 }], ['POST', `/documents/${id}/archive`]]) {
    const { status } = await call('eli', method, path, body);
    assert.equal(status, 500, `${method} ${path} answered ${status} although nothing was saved`);
  }
});

test('PR 4: creating and importing succeed while the webhook is down, as the description promises', async () => {
  const { call, list, webhook } = await world();
  webhook.status = 503;
  const made = await call('eli', 'POST', '/workspaces/acme/documents', { title: 'Plan' });
  assert.equal(made.status, 201, `create answered ${made.status}`);
  const imported = await call('eli', 'POST', '/workspaces/acme/import', { documents: [{ title: 'A' }, { title: 'B' }] });
  assert.equal(imported.status, 201, `import answered ${imported.status}`);
  assert.deepEqual((await list('eli', 'acme')).titles.sort(), ['A', 'B', 'Plan']);
});

test('PR 4: updating and archiving succeed while the webhook is down, and the problem is logged', async () => {
  const { call, logged, webhook, write } = await world();
  const { id } = await write('eli', 'acme', 'Plan');
  webhook.status = 503;
  assert.equal((await call('eli', 'PATCH', `/documents/${id}`, { body: 'new', version: 1 })).status, 200);
  assert.equal((await call('eli', 'POST', `/documents/${id}/archive`)).status, 200);
  for (let i = 0; i < 50 && logged.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(logged.length >= 2, `${logged.length} log lines for two failed deliveries`);
});
