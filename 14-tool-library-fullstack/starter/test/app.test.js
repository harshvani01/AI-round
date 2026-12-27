import test from 'node:test';
import { noticeLine } from '../web/views.js';
import {
  expect, expectAnswer, expectFields, expectText, noticeOf, openFakePage, readCard, readHtml, startApp,
} from './helpers.js';

const THREE_FOR_BEN = { drill: 'ben', saw: 'ben', sander: 'ben' };

test('the list shows every tool with its status, borrower and due date', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  const { data } = await app.as('cleo').send('GET', '/api/tools');
  const names = data.tools.map((tool) => tool.name);
  expect(names, ['Belt sander', 'Circular saw', 'Cordless drill', 'Extension ladder', 'Pressure washer'], 'the list');
  const onLoan = { status: 'on-loan', holder: 'Ben Castro', dueDate: '2026-03-12' };
  expectFields(data.tools[2], { ...onLoan, mine: false }, 'the drill for Cleo');
  expectFields(await app.as('ben').tool('drill'), { ...onLoan, mine: true }, 'the drill for Ben');
  expectFields(data.tools[0], { status: 'available', holder: null, dueDate: null, mine: false }, 'the sander');
});

test('a search finds tools by name or by category, in upper or lower case', async (t) => {
  const app = await startApp(t);
  const search = async (text) => {
    const { data } = await app.as('ben').send('GET', `/api/tools?q=${encodeURIComponent(text)}`);
    return data.tools.map((tool) => tool.id);
  };
  expect(await search('SAND'), ['sander'], 'tools for "SAND"');
  expect(await search('power tools'), ['sander', 'saw', 'drill'], 'tools for "power tools"');
  expect(await search('submarine'), [], 'tools for "submarine"');
});

test('only the member list is open to somebody who is not signed in', async (t) => {
  const app = await startApp(t);
  const stranger = app.as('nobody');
  expectAnswer(await stranger.send('GET', '/api/tools'), '401 not-signed-in');
  expectAnswer(await stranger.borrow('drill'), '401 not-signed-in');
  const members = await stranger.send('GET', '/api/members');
  expectAnswer(members, 200);
  expect(members.data.members.length, 5, 'number of members');
});

test('a loan runs for 14 days and the receipt names tool, borrower and due date', async (t) => {
  const app = await startApp(t);
  const answer = await app.as('ben').borrow('drill');
  expectAnswer(answer, 201, { receipt: 'Cordless drill for Ben Castro, due back on 2026-03-16' });
  expectFields(answer.data.loan, { toolId: 'drill', memberId: 'ben', dueDate: '2026-03-16' }, 'the loan');
});

test('a request that names no borrower lends to the member who is signed in', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('rosa').borrow('drill'), 201);
  expectFields(await app.as('rosa').account(), { id: 'rosa', role: 'volunteer', activeLoans: 1 }, "Rosa's account");
});

test('a tool that is on loan cannot be borrowed', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  expectAnswer(await app.as('cleo').borrow('drill'), '409 on-loan');
  expectAnswer(await app.as('ben').borrow('drill'), '409 on-loan');
});

test('members who want the same tool at the same moment get one loan between them', async (t) => {
  const app = await startApp(t);
  const sends = ['okafor', 'ben', 'cleo', 'dev'].map((member) => () => app.as(member).borrow('drill'));
  const answers = await app.atOnce(...sends);
  expect(answers.map(({ status }) => status).sort(), [201, 409, 409, 409], 'the four answers');
});

test('a member with three tools cannot borrow a fourth', async (t) => {
  const app = await startApp(t, { loans: THREE_FOR_BEN });
  expectFields(await app.as('ben').account(), { activeLoans: 3, limit: 3, canBorrow: false }, "Ben's account");
  expectAnswer(await app.as('ben').borrow('ladder'), '409 limit-reached');
  expectAnswer(await app.as('cleo').borrow('ladder'), 201);
});

test('a member cannot borrow in the name of somebody else', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('ben').borrow('drill', 'cleo'), '403 not-allowed');
  expectFields(await app.as('ben').tool('drill'), { status: 'available' }, 'the drill');
});

test('the API lends to the member that a volunteer names', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('rosa').borrow('ladder', 'okafor'), 201);
  expectFields(await app.as('okafor').tool('ladder'), { holder: 'Ama Okafor', mine: true }, 'the ladder');
});

test('only the borrower or a volunteer can return a tool', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben', saw: 'ben' } });
  expectAnswer(await app.as('cleo').giveBack('drill'), '403 not-allowed');
  expectAnswer(await app.as('ben').giveBack('drill'), 200, { receipt: 'Cordless drill is back, thank you' });
  expectAnswer(await app.as('rosa').giveBack('saw'), 200);
  expectFields(await app.as('cleo').tool('drill'), { status: 'available' }, 'the drill');
});

test('a tool that is not on loan cannot be returned', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('ben').giveBack('drill'), '409 not-on-loan');
});

test('unknown tools, members and addresses answer 404', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('ben').borrow('anvil'), '404 unknown-tool');
  expectAnswer(await app.as('ben').giveBack('anvil'), '404 unknown-tool');
  expectAnswer(await app.as('rosa').borrow('drill', 'nobody'), '404 unknown-member');
  expectAnswer(await app.as('ben').send('GET', '/api/toolbox'), '404 unknown-address');
});

test('a request body that is not JSON answers 400', async (t) => {
  const app = await startApp(t);
  expectAnswer(await app.as('ben').send('POST', '/api/loans', '{ toolId: drill }'), '400 bad-json');
});

test('the page shows the account and the tools of the member who is signed in', async (t) => {
  const app = await startApp(t, { loans: { drill: 'ben' } });
  const page = await app.page('ben');
  expectFields(page.state.me, { name: 'Ben Castro', activeLoans: 1 }, 'the account on the page');
  await page.search('drill');
  const { text, actions } = readCard(page.state);
  expectText(text, 'You have it', 'the card');
  expect(actions, 'giveBack', 'buttons on the card');
});

test('a member borrows and returns a tool on the page', async (t) => {
  const app = await startApp(t);
  const page = await app.page('ben');
  await page.search('drill');
  expect(readCard(page.state).actions, 'borrow', 'buttons before the loan');
  await page.borrow('drill');
  expectFields(await app.as('ben').tool('drill'), { status: 'on-loan', mine: true }, `the drill after the loan (${noticeOf(page)})`);
  expect(readCard(page.state).actions, 'giveBack', `buttons during the loan (${noticeOf(page)})`);
  await page.giveBack('drill');
  expect(readCard(page.state).actions, 'borrow', `buttons after the return (${noticeOf(page)})`);
});

test('the page shows why the server refused', async (t) => {
  const app = await startApp(t, { loans: { drill: 'cleo' } });
  const page = await app.page('ben');
  await page.borrow('drill');
  expect(readHtml(noticeLine(page.state)).text, 'Cordless drill is on loan', 'the notice');
});

test('a search that fails shows the reason and keeps the list', async () => {
  const page = await openFakePage();
  page.store.search('saw');
  await page.failSearch(1);
  expect(readHtml(noticeLine(page.store.state)).text, 'Failed to fetch', 'the notice');
  expect(page.names(), 'Cordless drill, Circular saw', 'the list');
});

test('a search sends the text the way it was typed', async () => {
  const page = await openFakePage();
  page.store.search('nuts & bolts 100%');
  expect(await page.textOfSearch(1), 'nuts & bolts 100%', 'the text that was sent');
});
