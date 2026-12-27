import test from 'node:test';
import {
  exampleState, exampleTool, expect, expectFields, expectText, fail, noticeOf, readCard, startApp,
} from './helpers.js';

const LENT = { status: 'on-loan', holder: 'Cleo Marsh', dueDate: '2026-03-16' };
const HELD = { status: 'on-hold', waiting: 2 };

/** Checks the text and the buttons on the card of one tool. */
function expectCard(fields, { says, buttons, role = 'member' }) {
  const { text, actions } = readCard(exampleState({ role, tools: [exampleTool(fields)] }));
  const { status = 'available', waiting = 0, myPosition = null } = fields;
  const card = `the card for a ${role} (${status}, waiting ${waiting}, myPosition ${myPosition})`;
  for (const part of says) expectText(text, part, card);
  expect(actions, buttons, `buttons on ${card}`);
}

test('a card offers a free tool to everybody and lets the borrower return a loan', () => {
  expectCard({}, { says: ['Available'], buttons: 'borrow' });
  expectCard({ ...LENT, mine: true }, { says: ['You have it'], buttons: 'giveBack' });
});

test('a card of a tool on loan shows the line, my place in it and the buttons for members and volunteers', () => {
  const inLine = { ...LENT, waiting: 3, myPosition: 2 };
  expectCard({ ...LENT, waiting: 3 }, { says: ['On loan to Cleo Marsh', 'Waiting: 3'], buttons: 'join' });
  expectCard(inLine, { says: ['Waiting: 3', 'You are number 2 in line'], buttons: 'leave' });
  expectCard({ ...LENT, waiting: 3 }, { says: ['Waiting: 3'], buttons: 'giveBack join', role: 'volunteer' });
  expectCard(inLine, { says: ['You are number 2 in line'], buttons: 'giveBack leave', role: 'volunteer' });
  const { text } = readCard(exampleState({ tools: [exampleTool(LENT)] }));
  if (text.includes('Waiting')) fail(`the card says "${text}" although nobody waits`);
});

test('a card of a held tool offers it to the first member in line and to volunteers', () => {
  expectCard({ ...HELD, myPosition: 1 }, { says: ['On hold for you'], buttons: 'borrow leave' });
  expectCard({ ...HELD, myPosition: 2 }, { says: ['On hold for another member'], buttons: 'leave' });
  expectCard(HELD, { says: ['On hold for another member'], buttons: 'join' });
  expectCard(HELD, { says: ['On hold for another member'], buttons: 'borrow join', role: 'volunteer' });
});

test('a member joins and leaves the line on the page', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  const page = await app.page('cleo');
  await page.search('drill');
  await page.join('drill');
  expectText(readCard(page.state).text, 'You are number 1 in line', `the card after joining (${noticeOf(page)})`);
  await page.leave('drill');
  const { text } = readCard(page.state);
  if (text.includes('You are number')) fail(`the card after leaving (${noticeOf(page)}) still shows a place: "${text}"`);
});

test('the next member in line borrows a returned tool on the page', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  const [ben, cleo, dev] = [await app.page('ben'), await app.page('cleo'), await app.page('dev')];
  const drillFor = (member) => app.as(member).tool('drill');
  await cleo.join('drill');
  expectFields(await drillFor('cleo'), { myPosition: 1 }, `the drill after Cleo joined (${noticeOf(cleo)})`);
  await ben.giveBack('drill');
  expectFields(await drillFor('cleo'), { status: 'on-hold' }, `the drill after Ben returned it (${noticeOf(ben)})`);
  await dev.borrow('drill');
  expectFields(await drillFor('dev'), { status: 'on-hold' }, `the drill after Dev tried to borrow it (${noticeOf(dev)})`);
  await cleo.borrow('drill');
  expectFields(await drillFor('cleo'), { mine: true, waiting: 0 }, `the drill after Cleo borrowed it (${noticeOf(cleo)})`);
});
