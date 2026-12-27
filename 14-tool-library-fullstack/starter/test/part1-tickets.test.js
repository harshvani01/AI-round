import test from 'node:test';
import { accountLine, memberOptions, noticeLine, toolList } from '../web/views.js';
import {
  exampleState, exampleTool, expect, expectAnswer, expectFields, expectText, fail, noticeOf, openFakePage, readCard,
  readHtml, runIn, startApp, webFile,
} from './helpers.js';

// Ticket 1

test('a tool borrowed at the desk for a member is on the account of that member', async (t) => {
  const app = await startApp(t);
  const desk = await app.page('rosa');
  desk.borrowFor('okafor');
  await desk.borrow('ladder');
  const ladder = await app.as('okafor').tool('ladder');
  expectFields(ladder, { holder: 'Ama Okafor', mine: true }, `the ladder (${noticeOf(desk)})`);
  expectFields(await app.as('rosa').account(), { activeLoans: 0 }, "Rosa's account");
});

test('a loan for a member does not count against the volunteer', async (t) => {
  const app = await startApp(t, { loans: { drill: 'rosa', saw: 'rosa', sander: 'rosa' } });
  const desk = await app.page('rosa');
  desk.borrowFor('okafor');
  await desk.borrow('ladder');
  expect(desk.state.message, 'Extension ladder for Ama Okafor, due back on 2026-03-16', 'the page says');
});

test('the desk can swap a tool for a member who is at the limit', async (t) => {
  const app = await startApp(t, { loans: { drill: 'okafor', saw: 'okafor', sander: 'okafor' } });
  const desk = await app.page('rosa');
  desk.borrowFor('okafor');
  await desk.borrow('ladder');
  expect(desk.state.message, 'Ama Okafor already has 3 tools', 'the page says before the return');
  await desk.giveBack('drill');
  await desk.borrow('ladder');
  expect(desk.state.message, 'Extension ladder for Ama Okafor, due back on 2026-03-16', 'the page says after the return');
});

// Ticket 2

test('a tool that came back no longer counts against the limit', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben', saw: 'ben', sander: 'ben' } });
  const ben = app.as('ben');
  expectFields(await ben.account(), { activeLoans: 3, canBorrow: false }, 'the account before the return');
  expectAnswer(await ben.giveBack('drill'), 200);
  expectFields(await ben.account(), { activeLoans: 2, canBorrow: true }, 'the account after the return');
  expectAnswer(await ben.borrow('ladder'), 201);
});

test('a return at the desk makes room for the member who had the tool', async (t) => {
  const app = await startApp(t, { loans: { drill: 'okafor', saw: 'okafor', sander: 'okafor' } });
  expectAnswer(await app.as('okafor').borrow('ladder'), '409 limit-reached');
  expectAnswer(await app.as('rosa').giveBack('drill'), 200);
  expectAnswer(await app.as('okafor').borrow('ladder'), 201);
});

// Ticket 3

test('the list stays on the newest search when an older answer arrives late', async () => {
  const page = await openFakePage();
  page.store.search('s');
  page.store.search('sander');
  await page.answerSearch(2, { name: 'Belt sander' });
  await page.answerSearch(1, { name: 'Belt sander' }, { name: 'Circular saw' }, { name: 'Pressure washer' });
  expect(page.names(), 'Belt sander', 'the list for "sander"');
});

test('an older list does not come back after a loan or a new sign-in', async () => {
  const page = await openFakePage();
  page.store.search('drill');
  page.store.borrow('drill');
  await page.answerSearch(2, { status: 'on-loan', mine: true });
  await page.answerSearch(1, { status: 'available' });
  expectFields(page.store.state.tools[0], { status: 'on-loan', mine: true }, 'the drill on the page after the loan');

  page.store.search('saw');
  page.store.signIn('cleo');
  await page.answerSearch(4, { name: 'Circular saw', status: 'on-loan', holder: 'Ben Castro' });
  await page.answerSearch(3, { name: 'Circular saw', status: 'on-loan', holder: 'Ben Castro', mine: true });
  expectFields(page.store.state.me, { id: 'cleo' }, 'the account on the page after Cleo signed in');
  expectFields(page.store.state.tools[0], { mine: false }, 'the saw on the page after Cleo signed in');
});

test('an older search that fails late does not show an error', async () => {
  const page = await openFakePage();
  page.store.search('s');
  page.store.search('sander');
  await page.answerSearch(2, { name: 'Belt sander' });
  await page.failSearch(1);
  expect(page.store.state.error, '', 'the error on the page');
  expect(page.names(), 'Belt sander', 'the list for "sander"');
});

// Ticket 4

test('the card and the receipt name the same due date in Los Angeles', async (t) => {
  const app = await startApp(t);
  const page = await app.page('ben');
  await page.search('drill');
  await page.borrow('drill');
  expect(page.state.message, 'Cordless drill for Ben Castro, due back on 2026-03-16', 'the receipt');
  const code = `import { toolList } from ${webFile('views.js')}; console.log(toolList(${JSON.stringify(page.state)}));`;
  const { text } = readHtml(await runIn('America/Los_Angeles', code));
  expectText(text, 'Mon, Mar 16', 'the card in Los Angeles');
});

test('a due date is the same day of the calendar everywhere on earth', async () => {
  const days = ['2026-01-01', '2026-03-08', '2028-02-29'];
  const code = `import { formatDay } from ${webFile('dates.js')}; console.log(${JSON.stringify(days)}.map(formatDay).join(' | '));`;
  const zones = ['Pacific/Pago_Pago', 'Pacific/Kiritimati']; // the last and the first to start a day
  const printed = await Promise.all(zones.map((zone) => runIn(zone, code)));
  zones.forEach((zone, i) => expect(printed[i].trim(), 'Thu, Jan 1 | Sun, Mar 8 | Tue, Feb 29', `the cards in ${zone}`));
});

// Ticket 5

test('names that contain HTML are shown as text in every view', () => {
  const nasty = 'R&amp;D <img src=x onerror=alert(1)>';
  const tool = exampleTool({ name: nasty, category: nasty, status: 'on-loan', holder: nasty, dueDate: '2026-03-16' });
  const me = { ...exampleState().me, name: nasty };
  const views = [
    ['toolList', 3, toolList(exampleState({ tools: [tool] }))], // tool, category and borrower
    ['accountLine', 1, accountLine(exampleState({ me }))],
    ['noticeLine', 1, noticeLine(exampleState({ message: `Drill for ${nasty}` }))],
    ['memberOptions', 1, memberOptions([me])],
  ];
  for (const [view, names, html] of views) {
    const { tags, text } = readHtml(html);
    if (tags.some(({ name }) => name === 'img')) fail(`${view} creates an <img> element`);
    const shown = text.split(nasty).length - 1;
    if (shown < names) fail(`${view} shows ${shown} of ${names} names as they were typed: "${text}"`);
  }
});

test('a name with quotes stays inside its attribute', () => {
  const { tags } = readCard(exampleState({ tools: [exampleTool({ name: `6" clamp 'XL'` })] }));
  const button = tags.find(({ name }) => name === 'button');
  expectText(`${button?.attributes['aria-label']}`, `6" clamp 'XL'`, 'the aria-label of the button');
});

test('a name with an ampersand reaches the page the way it was typed', async (t) => {
  const app = await startApp(t, { tools: [{ id: 'bolts', name: 'Nuts & bolts tray', category: 'Odds & ends' }] });
  const page = await app.page('ben');
  const { text } = readCard(page.state);
  expectText(text, 'Nuts & bolts tray', `the card (${noticeOf(page)})`);
  expectText(text, 'Odds & ends', `the card (${noticeOf(page)})`);
  await page.borrow('bolts');
  expectText(readHtml(noticeLine(page.state)).text, 'Nuts & bolts tray for Ben Castro', 'the notice');
});
