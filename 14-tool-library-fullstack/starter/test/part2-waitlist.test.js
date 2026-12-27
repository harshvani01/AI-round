import test from 'node:test';
import { expect, expectAnswer, expectFields, HOUR, startApp } from './helpers.js';

/** Ben has the drill; the other members join its line in this order. */
async function startWithLine(t, ...members) {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  for (const member of members) expectAnswer(await app.as(member).join('drill'), 200);
  return app;
}

test('joining puts a member at the end of the line, only once, and also with three tools at home', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben', saw: 'dev', sander: 'dev', ladder: 'dev' } });
  expectAnswer(await app.as('cleo').join('drill'), 200, { waiting: 1, myPosition: 1 });
  expectAnswer(await app.as('dev').join('drill'), 200, { waiting: 2, myPosition: 2 });
  expectAnswer(await app.as('cleo').join('drill'), 200, { waiting: 2, myPosition: 1 });
});

test('members who join at the same moment get one place each', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  const [cleo, dev] = [app.as('cleo'), app.as('dev')];
  const join = (member) => () => member.join('drill');
  const answers = await app.atOnce(join(cleo), join(dev), join(cleo), join(cleo));
  for (const answer of answers) expectAnswer(answer, 200);
  const seen = [await cleo.tool('drill'), await dev.tool('drill')];
  expect(seen.map(({ waiting }) => waiting), [2, 2], 'length of the line for Cleo and for Dev');
  expect(seen.map(({ myPosition }) => myPosition).sort(), [1, 2], 'places of Cleo and Dev');
});

test('there is no line for a tool that is free, that I have or that does not exist', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  expectAnswer(await app.as('cleo').join('saw'), '409 tool-available');
  expectAnswer(await app.as('ben').join('drill'), '409 already-yours');
  expectAnswer(await app.as('ben').join('anvil'), '404 unknown-tool');
});

test('leaving moves the others up, and leaving again is harmless', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev');
  expectAnswer(await app.as('cleo').leave('drill'), 200, { waiting: 1, myPosition: null });
  expectAnswer(await app.as('cleo').leave('drill'), 200, { waiting: 1, myPosition: null });
  expectFields(await app.as('dev').tool('drill'), { waiting: 1, myPosition: 1 }, 'the drill for Dev');
});

test('a tool that comes back is on hold for the first member in line', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev');
  await app.as('ben').giveBack('drill');
  const held = { status: 'on-hold', holder: null, dueDate: null, mine: false, waiting: 2 };
  expectFields(await app.as('cleo').tool('drill'), { ...held, myPosition: 1 }, 'the drill for Cleo');
  expectFields(await app.as('dev').tool('drill'), { ...held, myPosition: 2 }, 'the drill for Dev');
  expectAnswer(await app.as('cleo').join('drill'), 200, { waiting: 2, myPosition: 1 });
  expectAnswer(await app.as('dev').borrow('drill'), '409 on-hold');
  expectAnswer(await app.as('okafor').borrow('drill'), '409 on-hold');
  expectAnswer(await app.as('cleo').borrow('drill'), 201);
  expectFields(await app.as('dev').tool('drill'), { status: 'on-loan', waiting: 1, myPosition: 1 }, 'the drill for Dev after the loan');
});

test('a volunteer can lend a held tool only to the member it is held for', async (t) => {
  const app = await startWithLine(t, 'cleo');
  await app.as('rosa').giveBack('drill');
  expectAnswer(await app.as('rosa').borrow('drill'), '409 on-hold');
  expectAnswer(await app.as('rosa').borrow('drill', 'cleo'), 201);
  expectFields(await app.as('cleo').tool('drill'), { mine: true, waiting: 0, myPosition: null }, 'the drill for Cleo');
});

test('a hold ends after 48 hours and passes to the next member', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev');
  await app.as('ben').giveBack('drill');
  app.advance(48 * HOUR - 1);
  expectAnswer(await app.as('dev').borrow('drill'), '409 on-hold');
  app.advance(1);
  expectAnswer(await app.as('cleo').borrow('drill'), '409 on-hold');
  expectAnswer(await app.as('cleo').join('drill'), 200, { waiting: 2, myPosition: 2 });
  expectAnswer(await app.as('dev').borrow('drill'), 201);
});

test('holds pass on in time while nobody visits the site', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev', 'okafor');
  await app.as('ben').giveBack('drill');
  app.advance(100 * HOUR);
  expectFields(await app.as('okafor').tool('drill'), { status: 'on-hold', waiting: 1, myPosition: 1 }, 'after 100 hours');
  expectAnswer(await app.as('cleo').leave('drill'), 200, { waiting: 1, myPosition: null });
  expectAnswer(await app.as('dev').borrow('drill'), '409 on-hold');
  app.advance(44 * HOUR);
  expectFields(await app.as('okafor').tool('drill'), { status: 'available', waiting: 0, myPosition: null }, 'after 144 hours');
  expectAnswer(await app.as('rosa').borrow('drill'), 201);
});

test('giving up a hold gives the next member 48 hours from that moment', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev', 'okafor');
  await app.as('ben').giveBack('drill');
  app.advance(10 * HOUR);
  expectAnswer(await app.as('cleo').leave('drill'), 200, { waiting: 2, myPosition: null });
  app.advance(24 * HOUR);
  expectAnswer(await app.as('okafor').leave('drill'), 200, { waiting: 1, myPosition: null });
  app.advance(24 * HOUR - 1);
  expectFields(await app.as('dev').tool('drill'), { status: 'on-hold', myPosition: 1 }, 'just before the end');
  app.advance(1);
  expectFields(await app.as('dev').tool('drill'), { status: 'available', waiting: 0 }, 'after 48 hours');
});

test('a line that has run out does not affect the next loan', async (t) => {
  const app = await startWithLine(t, 'cleo');
  await app.as('ben').giveBack('drill');
  app.advance(48 * HOUR);
  expectAnswer(await app.as('dev').borrow('drill'), 201);
  expectAnswer(await app.as('okafor').join('drill'), 200, { waiting: 1, myPosition: 1 });
  app.advance(100 * HOUR);
  expectFields(await app.as('okafor').tool('drill'), { status: 'on-loan', waiting: 1, myPosition: 1 }, 'the drill after 100 hours');
  await app.as('dev').giveBack('drill');
  expectAnswer(await app.as('cleo').borrow('drill'), '409 on-hold');
  expectAnswer(await app.as('okafor').borrow('drill'), 201);
});

test('the list shows the length of the line to everybody and the place only to its members', async (t) => {
  const app = await startWithLine(t, 'cleo', 'dev');
  expectFields(await app.as('dev').tool('drill'), { status: 'on-loan', waiting: 2, myPosition: 2 }, 'the drill for Dev');
  expectFields(await app.as('ben').tool('drill'), { mine: true, waiting: 2, myPosition: null }, 'the drill for Ben');
  expectFields(await app.as('dev').tool('saw'), { waiting: 0, myPosition: null }, 'the saw for Dev');
});
