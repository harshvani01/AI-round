import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup } from './helpers.js';

const LIST = '/workspaces/acme/documents';

test('people without a role in the workspace cannot list its documents', async () => {
  const { call } = await setup();
  assert.equal((await call('nina', 'GET', LIST)).status, 403);
});

test('an admin adds a member, who can read from then on', async () => {
  const { call } = await setup();
  const added = await call('ada', 'PUT', '/workspaces/acme/members/nina', { role: 'viewer' });
  assert.equal(added.status, 204);
  assert.equal((await call('nina', 'GET', LIST)).status, 200);
});

test('a viewer who becomes an editor can write', async () => {
  const { call } = await setup();
  assert.equal((await call('vera', 'POST', LIST, { title: 'Mine' })).status, 403);
  await call('ada', 'PUT', '/workspaces/acme/members/vera', { role: 'editor' });
  assert.equal((await call('vera', 'POST', LIST, { title: 'Mine' })).status, 201);
});

test('an unknown role is a 400', async () => {
  const { call } = await setup();
  assert.equal((await call('ada', 'PUT', '/workspaces/acme/members/nina', { role: 'owner' })).status, 400);
});

test('only admins change or remove roles', async () => {
  const { call } = await setup();
  assert.equal((await call('eli', 'PUT', '/workspaces/acme/members/eli', { role: 'admin' })).status, 403);
  assert.equal((await call('eli', 'DELETE', '/workspaces/acme/members/vera')).status, 403);
});

test('a removed member has no access', async () => {
  const { call } = await setup();
  assert.equal((await call('ada', 'DELETE', '/workspaces/acme/members/vera')).status, 204);
  assert.equal((await call('vera', 'GET', LIST)).status, 403);
});
