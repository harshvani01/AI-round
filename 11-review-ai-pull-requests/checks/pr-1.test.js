import assert from 'node:assert/strict';
import { test } from 'node:test';

import { world } from './world.js';

test('PR 1: documents that share a timestamp are not lost between two pages', async () => {
  const { call, clock, write, readAllPages } = await world();
  await write('eli', 'acme', 'Before');
  clock.time += 1;
  const batch = Array.from({ length: 7 }, (_, i) => ({ title: `Import ${i + 1}` }));
  await call('eli', 'POST', '/workspaces/acme/import', { documents: batch });
  clock.time += 1;
  for (const title of ['Same moment 1', 'Same moment 2', 'Same moment 3', 'Same moment 4']) {
    await call('ada', 'POST', '/workspaces/acme/documents', { title });
  }

  const seen = (await readAllPages('vera', 'acme', 3)).flat();
  const expected = ['Before', ...batch.map((item) => item.title), ...[1, 2, 3, 4].map((n) => `Same moment ${n}`)];
  const missing = expected.filter((title) => !seen.includes(title));
  assert.equal(missing.length, 0, `never shown on any page: ${missing.join(', ')}`);
  assert.equal(seen.length, expected.length, `${seen.length - expected.length} documents were shown twice`);
});

test('PR 1: a limit outside 1 to 100 is a 400, as the description promises', async () => {
  const { call } = await world();
  for (const limit of ['0', '-5', '101', 'abc']) {
    const { status } = await call('vera', 'GET', `/workspaces/acme/documents?limit=${limit}`);
    assert.equal(status, 400, `limit=${limit} was answered with ${status}`);
  }
});

test('PR 1: a cursor we never handed out is a 400', async () => {
  const { call, write } = await world();
  await write('eli', 'acme', 'Plan');
  const { status } = await call('vera', 'GET', '/workspaces/acme/documents?cursor=garbage');
  assert.equal(status, 400, `cursor=garbage was answered with ${status}`);
});

test('PR 1: pages respect the limit, stay ordered and end with a null cursor', async () => {
  const { write, readAllPages } = await world();
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) await write('eli', 'acme', title);
  assert.deepEqual(await readAllPages('vera', 'acme', 2), [['Five', 'Four'], ['Three', 'Two'], ['One']]);
});
