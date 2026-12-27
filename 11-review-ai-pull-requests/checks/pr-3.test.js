import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './world.js';

// [user, method, path, body, status on main]
const REQUESTS = [
  ['ada', 'GET', '/workspaces/acme/documents', undefined, 200],
  ['ada', 'GET', '/workspaces/acme/documents/', undefined, 200],
  ['ada', 'GET', '//workspaces//acme/documents', undefined, 200],
  ['eli', 'POST', '/workspaces/acme/documents', { title: 'New' }, 201],
  ['eli', 'POST', '/workspaces/acme/documents', undefined, 400],
  ['ada', 'DELETE', '/workspaces/acme/documents', undefined, 405],
  ['ada', 'GET', '/workspaces/acme/documents/d1', undefined, 404],
  ['eli', 'POST', '/workspaces/acme/import', { documents: [{ title: 'A' }] }, 201],
  ['eli', 'GET', '/workspaces/acme/import', undefined, 405],
  ['ada', 'PUT', '/workspaces/acme/members/nina', { role: 'viewer' }, 204],
  ['ada', 'PUT', '/workspaces/acme/members/nina', undefined, 400],
  ['ada', 'DELETE', '/workspaces/acme/members/nina', undefined, 204],
  ['ada', 'GET', '/workspaces/acme/members/nina', undefined, 405],
  ['ada', 'PUT', '/workspaces/acme/members', { role: 'viewer' }, 404],
  ['vera', 'GET', '/documents/d1', undefined, 200],
  ['eli', 'PATCH', '/documents/d1', { title: 'Newer', version: 1 }, 200],
  ['vera', 'DELETE', '/documents/d1', undefined, 405],
  ['eli', 'POST', '/documents/d1/archive', undefined, 200],
  ['eli', 'GET', '/documents/d1/archive', undefined, 405],
  ['eli', 'POST', '/documents/d1/restore', undefined, 404],
  ['ada', 'GET', '/documents', undefined, 404],
  ['ada', 'GET', '/', undefined, 404],
  ['ada', 'GET', '/Documents/d1', undefined, 404],
  [undefined, 'GET', '/nowhere', undefined, 401],
];

test('PR 3: every route answers exactly as before', async () => {
  const { call, write } = await world();
  await write('eli', 'acme', 'First');
  for (const [user, method, path, body, expected] of REQUESTS) {
    const { status } = await call(user, method, path, body);
    assert.equal(status, expected, `${method} ${path} as ${user}: ${status} instead of ${expected}`);
  }
});

test('PR 3: path parameters reach the right argument', async () => {
  const { call, list, write } = await world();
  await write('eli', 'acme', 'In acme');
  await write('gus', 'globex', 'In globex');
  assert.deepEqual((await list('ada', 'globex')).titles, ['In globex']);
  await call('ada', 'DELETE', '/workspaces/acme/members/eli');
  assert.equal((await list('eli', 'acme')).status, 403);
  assert.equal((await list('ada', 'acme')).status, 200);
});
