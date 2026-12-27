import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setup, titles } from './helpers.js';

const LIST = '/workspaces/acme/documents';

test('an editor creates a document and reads it back', async () => {
  const { call } = await setup();
  const made = await call('eli', 'POST', LIST, { title: ' Roadmap ', body: 'Q1' });
  assert.equal(made.status, 201);
  const read = await call('vera', 'GET', `/documents/${made.body.id}`);
  assert.equal(read.status, 200);
  assert.equal(read.body.title, 'Roadmap');
  assert.equal(read.body.body, 'Q1');
  assert.equal(read.body.version, 1);
});

test('a document needs a title', async () => {
  const { call } = await setup();
  for (const title of [undefined, '', '   ', 5]) {
    const { status } = await call('eli', 'POST', LIST, { title });
    assert.equal(status, 400, `title ${JSON.stringify(title)}`);
  }
  assert.equal((await call('eli', 'POST', LIST, null)).status, 400, 'no body');
});

test('a viewer cannot create a document', async () => {
  const { call } = await setup();
  assert.equal((await call('vera', 'POST', LIST, { title: 'Nope' })).status, 403);
});

test('the list is ordered by last update, newest first', async () => {
  const { call, clock, write } = await setup();
  const first = await write('eli', 'First');
  await write('eli', 'Second');
  await write('eli', 'Third');
  assert.deepEqual(titles(await call('vera', 'GET', LIST)), ['Third', 'Second', 'First']);

  clock.time += 1;
  await call('eli', 'PATCH', `/documents/${first.id}`, { body: 'edited', version: 1 });
  assert.deepEqual(titles(await call('vera', 'GET', LIST)), ['First', 'Third', 'Second']);
});

test('the list contains summaries, not the text of the documents', async () => {
  const { call, write } = await setup();
  await write('eli', 'Plan', { body: 'a very long text' });
  const { body } = await call('vera', 'GET', LIST);
  assert.deepEqual(Object.keys(body.items[0]).sort(), ['id', 'ownerId', 'title', 'updatedAt', 'version']);
});

test('a private document is listed for its owner and for admins only', async () => {
  const { call, write } = await setup();
  await write('eli', 'Salary talk', { private: true });
  assert.deepEqual(titles(await call('eli', 'GET', LIST)), ['Salary talk']);
  assert.deepEqual(titles(await call('ada', 'GET', LIST)), ['Salary talk']);
  assert.deepEqual(titles(await call('vera', 'GET', LIST)), []);
});

test('an archived document leaves the list but can still be opened', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Old plan');
  assert.equal((await call('eli', 'POST', `/documents/${id}/archive`)).status, 200);
  assert.deepEqual(titles(await call('eli', 'GET', LIST)), []);
  assert.equal((await call('vera', 'GET', `/documents/${id}`)).status, 200);
});

test('an unknown document is a 404', async () => {
  const { call } = await setup();
  assert.equal((await call('ada', 'GET', '/documents/d99')).status, 404);
});

test("somebody else's private document looks like a document that does not exist", async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Salary talk', { private: true });
  assert.equal((await call('vera', 'GET', `/documents/${id}`)).status, 404);
});

test('an update saves the changes and raises the version', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Draft', { body: 'one' });
  const saved = await call('ada', 'PATCH', `/documents/${id}`, { title: 'Final', body: 'two', version: 1 });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.version, 2);
  const { body } = await call('vera', 'GET', `/documents/${id}`);
  assert.equal(`${body.title}: ${body.body}`, 'Final: two');
});

test('an update leaves out fields that were not sent', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Draft', { body: 'keep me' });
  await call('eli', 'PATCH', `/documents/${id}`, { title: 'Renamed', version: 1 });
  const { body } = await call('eli', 'GET', `/documents/${id}`);
  assert.equal(`${body.title}: ${body.body}`, 'Renamed: keep me');
});

test('an update needs the version it started from', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Draft');
  assert.equal((await call('eli', 'PATCH', `/documents/${id}`, { title: 'New' })).status, 400);
});

test('a stale version is rejected with a 409 and nothing is overwritten', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Draft', { body: 'start' });
  await call('ada', 'PATCH', `/documents/${id}`, { body: "ada's text", version: 1 });
  const late = await call('eli', 'PATCH', `/documents/${id}`, { body: "eli's text", version: 1 });
  assert.equal(late.status, 409);
  const { body } = await call('eli', 'GET', `/documents/${id}`);
  assert.equal(body.body, "ada's text");
});

test('a viewer cannot update or archive a document', async () => {
  const { call, write } = await setup();
  const { id } = await write('eli', 'Draft');
  assert.equal((await call('vera', 'PATCH', `/documents/${id}`, { title: 'Mine', version: 1 })).status, 403);
  assert.equal((await call('vera', 'POST', `/documents/${id}/archive`)).status, 403);
});

test('an import creates every document of the batch', async () => {
  const { call } = await setup();
  const documents = [{ title: 'One' }, { title: 'Two', body: '2' }, { title: 'Three' }];
  const { status, body } = await call('eli', 'POST', '/workspaces/acme/import', { documents });
  assert.equal(status, 201);
  assert.equal(body.ids.length, 3);
  assert.deepEqual(titles(await call('vera', 'GET', LIST)).sort(), ['One', 'Three', 'Two']);
});

test('an import with one bad document creates nothing', async () => {
  const { call } = await setup();
  for (const bad of [{ title: ' ' }, {}, null, 'Two']) {
    const documents = [{ title: 'One' }, bad];
    const { status } = await call('eli', 'POST', '/workspaces/acme/import', { documents });
    assert.equal(status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(titles(await call('eli', 'GET', LIST)), []);
});

test('an import takes between 1 and 500 documents', async () => {
  const { call } = await setup();
  const tooMany = Array.from({ length: 501 }, (_, i) => ({ title: `Doc ${i}` }));
  for (const documents of [undefined, [], tooMany]) {
    assert.equal((await call('eli', 'POST', '/workspaces/acme/import', { documents })).status, 400);
  }
});
