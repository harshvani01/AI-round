import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup } from './helpers.js';

test('a request without a signed-in user is a 401', async () => {
  const { call } = await setup();
  assert.equal((await call(undefined, 'GET', '/workspaces/acme/documents')).status, 401);
});

test('an unknown path is a 404', async () => {
  const { call } = await setup();
  assert.equal((await call('ada', 'GET', '/workspaces')).status, 404);
});

test('a known path with another method is a 405', async () => {
  const { call } = await setup();
  assert.equal((await call('ada', 'DELETE', '/workspaces/acme/documents')).status, 405);
});

test('an unexpected failure is logged and answered with a 500 without details', async () => {
  const { call, store, logged } = await setup();
  store.documentsIn = async () => {
    throw new Error('disk full on db-7');
  };
  const { status, body } = await call('ada', 'GET', '/workspaces/acme/documents');
  assert.equal(status, 500);
  assert.ok(!body.error.includes('db-7'), `the answer leaks details: ${body.error}`);
  assert.deepEqual(logged, ['error: disk full on db-7']);
});

test('every change sends one event to the webhook', async () => {
  const { call, events, write } = await setup();
  const { id } = await write('eli', 'Plan');
  await call('eli', 'PATCH', `/documents/${id}`, { body: 'x', version: 1 });
  await call('eli', 'POST', `/documents/${id}/archive`);
  await call('eli', 'POST', '/workspaces/acme/import', { documents: [{ title: 'A' }, { title: 'B' }] });
  assert.deepEqual(
    events.map((event) => event.type),
    ['document.created', 'document.updated', 'document.archived', 'documents.imported'],
  );
});

test('events carry ids, never the title or the text of a document', async () => {
  const { events, write } = await setup();
  await write('eli', 'Secret plan', { body: 'do not leak' });
  assert.ok(!JSON.stringify(events).includes('ecret'), JSON.stringify(events));
  assert.ok(!JSON.stringify(events).includes('leak'), JSON.stringify(events));
});
