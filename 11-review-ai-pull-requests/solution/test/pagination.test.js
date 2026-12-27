import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup, titles } from './helpers.js';

const LIST = '/workspaces/acme/documents';

async function withFiveDocuments() {
  const app = await setup();
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) await app.write('eli', title);
  return app;
}

test('the first page has the newest documents and a cursor', async () => {
  const { call } = await withFiveDocuments();
  const page = await call('vera', 'GET', `${LIST}?limit=2`);
  assert.deepEqual(titles(page), ['Five', 'Four']);
  assert.ok(page.body.nextCursor);
});

test('following the cursor walks through every page', async () => {
  const { call } = await withFiveDocuments();
  const seen = [];
  let next = '';
  while (next !== null) {
    const { body } = await call('vera', 'GET', `${LIST}?limit=2${next}`);
    seen.push(...titles({ body }));
    next = body.nextCursor && `&cursor=${body.nextCursor}`;
  }
  assert.deepEqual(seen, ['Five', 'Four', 'Three', 'Two', 'One']);
});

test('a document created between two pages does not shift the second page', async () => {
  const { call, write } = await withFiveDocuments();
  const first = await call('vera', 'GET', `${LIST}?limit=2`);
  await write('eli', 'Six');
  const second = await call('vera', 'GET', `${LIST}?limit=2&cursor=${first.body.nextCursor}`);
  assert.deepEqual(titles(second), ['Three', 'Two']);
});

test('without a limit a page has 50 documents', async () => {
  const { call, write } = await setup();
  for (let i = 0; i < 51; i++) await write('eli', `Doc ${i}`);
  const { body } = await call('vera', 'GET', LIST);
  assert.equal(body.items.length, 50);
});

test('documents that share a timestamp are all shown, once each', async () => {
  const { call } = await setup();
  const documents = Array.from({ length: 5 }, (_, i) => ({ title: `Import ${i + 1}` }));
  await call('eli', 'POST', '/workspaces/acme/import', { documents });
  const seen = [];
  let next = '';
  while (next !== null) {
    const { body } = await call('vera', 'GET', `${LIST}?limit=2${next}`);
    seen.push(...titles({ body }));
    next = body.nextCursor && `&cursor=${body.nextCursor}`;
  }
  assert.deepEqual(seen.sort(), documents.map((document) => document.title));
});

test('a limit that is not a whole number from 1 to 100 is a 400', async () => {
  const { call } = await setup();
  for (const limit of ['0', '-5', '101', '2.5', 'abc', '']) {
    assert.equal((await call('vera', 'GET', `${LIST}?limit=${limit}`)).status, 400, `limit=${limit}`);
  }
});

test('a cursor that we did not hand out is a 400', async () => {
  const { call } = await setup();
  for (const cursor of ['', 'garbage', '1002', 'bnVsbA', 'WzEsMl0']) {
    assert.equal((await call('vera', 'GET', `${LIST}?cursor=${cursor}`)).status, 400, `cursor=${cursor}`);
  }
});
