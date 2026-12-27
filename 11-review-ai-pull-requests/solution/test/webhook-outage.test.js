import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup } from './helpers.js';

test('an update succeeds while the webhook is down', async () => {
  const { call, webhook, write } = await setup();
  const { id } = await write('eli', 'Plan');
  webhook.status = 503;
  const saved = await call('eli', 'PATCH', `/documents/${id}`, { body: 'new text', version: 1 });
  assert.equal(saved.status, 200);
  webhook.status = 200;
  assert.equal((await call('eli', 'GET', `/documents/${id}`)).body.body, 'new text');
});

test('a delivery is tried three times and then logged', async () => {
  const { call, events, logged, webhook, write } = await setup();
  const { id } = await write('eli', 'Plan');
  events.length = 0;
  webhook.status = 503;
  await call('eli', 'PATCH', `/documents/${id}`, { body: 'new text', version: 1 });
  assert.equal(events.length, 3);
  assert.deepEqual(logged, ['warn: could not notify: webhook answered 503']);
});

test('archiving succeeds while the webhook is down', async () => {
  const { call, webhook, write } = await setup();
  const { id } = await write('eli', 'Plan');
  webhook.status = 503;
  assert.equal((await call('eli', 'POST', `/documents/${id}/archive`)).status, 200);
});

test('creating and importing succeed while the webhook is down', async () => {
  const { call, webhook } = await setup();
  webhook.status = 503;
  assert.equal((await call('eli', 'POST', '/workspaces/acme/documents', { title: 'Plan' })).status, 201);
  const documents = [{ title: 'A' }, { title: 'B' }];
  assert.equal((await call('eli', 'POST', '/workspaces/acme/import', { documents })).status, 201);
});

test('a save that the database refused is still an error', async () => {
  const { call, events, store, write } = await setup();
  const { id } = await write('eli', 'Plan');
  events.length = 0;
  store.updateDocument = async () => {
    throw new Error('connection lost');
  };
  assert.equal((await call('eli', 'PATCH', `/documents/${id}`, { body: 'x', version: 1 })).status, 500);
  assert.equal(events.length, 0, 'the webhook was told about an update that never happened');
});
