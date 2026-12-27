import test from 'node:test';
import { expect, expectAnswer, expectFields, fail, HOUR, startApp } from './helpers.js';

const TOOLS = 300;
const MOST_QUERIES = 8;
const BORROWERS = ['rosa', 'okafor', 'ben', 'cleo', 'dev'];

const manyTools = Array.from({ length: TOOLS }, (_, i) => {
  const number = String(i).padStart(3, '0');
  return { id: `tool-${number}`, name: `Tool ${number}`, category: 'Test' };
});

/** Asks for the whole list once and checks how many queries that took. */
async function listCheaply(app, member) {
  const before = app.db.queries;
  const answer = await app.as(member).send('GET', '/api/tools');
  const used = app.db.queries - before;
  expectAnswer(answer, 200);
  if (used > MOST_QUERIES) fail(`listing ${TOOLS} tools took ${used} queries, expected at most ${MOST_QUERIES}`);
  expect(answer.data.tools.length, TOOLS, 'number of tools in the list');
  return answer.data.tools;
}

test('listing 300 tools takes at most 8 queries', async (t) => {
  const lent = manyTools.filter((_, i) => i % 3 === 0);
  const loans = Object.fromEntries(lent.map(({ id }, i) => [id, BORROWERS[i % BORROWERS.length]]));
  const app = await startApp(t, { tools: manyTools, loans });
  const list = await listCheaply(app, 'okafor');
  expectFields(list[0], { status: 'on-loan', holder: 'Rosa Lind', mine: false }, 'tool-000');
  expectFields(list[3], { status: 'on-loan', holder: 'Ama Okafor', mine: true }, 'tool-003');
  expectFields(list[4], { status: 'available', holder: null, mine: false }, 'tool-004');
});

test('the cheap list has the right line and hold for every one of 300 tools', async (t) => {
  const lent = manyTools.slice(0, 25);
  const app = await startApp(t, { tools: manyTools, loans: Object.fromEntries(lent.map(({ id }) => [id, 'ben'])) });
  const group = (number) => lent.filter((_, i) => i % 5 === number);
  const giveBack = (tools) => Promise.all(tools.map(({ id }) => app.as('ben').giveBack(id)));

  for (const member of ['cleo', 'dev']) {
    const joins = lent.filter((_, i) => i % 5 > 0).map(({ id }) => app.as(member).join(id));
    for (const answer of await Promise.all(joins)) expectAnswer(answer, 200);
  }
  await giveBack(group(4));
  app.advance(50 * HOUR);
  await giveBack(group(3));
  app.advance(50 * HOUR);
  await giveBack(group(2));

  const expected = [
    { status: 'on-loan', waiting: 0, myPosition: null }, // nobody waits
    { status: 'on-loan', waiting: 2, myPosition: 2 }, // Cleo and Dev wait
    { status: 'on-hold', waiting: 2, myPosition: 2 }, // back just now, on hold for Cleo
    { status: 'on-hold', waiting: 1, myPosition: 1 }, // back for 50 hours, on hold for Dev by now
    { status: 'available', waiting: 0, myPosition: null }, // back for 100 hours, both holds are over
  ];
  const list = await listCheaply(app, 'dev');
  list.forEach((tool, i) => expectFields(tool, i < lent.length ? expected[i % 5] : expected[4], `${tool.id} for Dev`));
});
