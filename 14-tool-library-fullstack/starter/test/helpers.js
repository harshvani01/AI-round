import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { inspect, isDeepStrictEqual, promisify } from 'node:util';
import { createApp } from '../server/app.js';
import { Database } from '../server/db.js';
import { createApi } from '../web/api.js';
import { createStore } from '../web/store.js';
import { toolList } from '../web/views.js';

export const HOUR = 60 * 60 * 1000;
const TIMEOUT_MS = 3000;
Error.stackTraceLimit = 4; // keeps failure reports short

const MEMBERS = [
  { id: 'rosa', name: 'Rosa Lind', role: 'volunteer' },
  { id: 'okafor', name: 'Ama Okafor', role: 'member' },
  { id: 'ben', name: 'Ben Castro', role: 'member' },
  { id: 'cleo', name: 'Cleo Marsh', role: 'member' },
  { id: 'dev', name: 'Dev Patil', role: 'member' },
];

const TOOLS = [
  { id: 'drill', name: 'Cordless drill', category: 'Power tools' },
  { id: 'saw', name: 'Circular saw', category: 'Power tools' },
  { id: 'sander', name: 'Belt sander', category: 'Power tools' },
  { id: 'ladder', name: 'Extension ladder', category: 'Access' },
  { id: 'washer', name: 'Pressure washer', category: 'Garden' },
];

/** Fails with one line about what happened; the only stack frame is the line of the test. */
export function fail(message) {
  const error = new Error(message);
  Error.captureStackTrace(error, fail);
  const frame = error.stack.split('\n').find((line) => line.includes('.test.js'));
  error.stack = [`Error: ${message}`, frame].filter(Boolean).join('\n');
  throw error;
}

const show = (value) => inspect(value, { breakLength: Infinity, compact: true });

export function expect(actual, wanted, what) {
  if (!isDeepStrictEqual(actual, wanted)) fail(`${what}: got ${show(actual)}, expected ${show(wanted)}`);
}

/** Checks that a text a person sees contains `part`. */
export function expectText(text, part, what) {
  if (!text.includes(part)) fail(`${what} says "${text}", expected "${part}" in it`);
}

/** The notice on a page, for failure messages: it tells whether the server refused or did not answer. */
export function noticeOf({ state }) {
  const text = [state.message, state.error].filter(Boolean).join(' · ');
  return text ? `notice "${text}"` : 'no notice';
}

/** Compares only the fields named in `wanted`. */
export function expectFields(actual, wanted, what) {
  const names = Object.keys(wanted);
  expect(Object.fromEntries(names.map((name) => [name, actual?.[name]])), wanted, what);
}

/** `status` is a number, or for refusals a number with the error code: '409 on-hold'. */
export function expectAnswer({ what, status, data }, wantedStatus, wantedFields = {}) {
  const got = data.error ? `${status} ${data.error.code}` : `${status}`;
  if (got !== `${wantedStatus}`) fail(`${what}: got ${got}, expected ${wantedStatus}`);
  expectFields(data, wantedFields, what);
}

/**
 * The real app with its own data and clock, on a free port of 127.0.0.1 until the test ends.
 * It opens on Monday, 2 March 2026 at 10:00 UTC. `loans` maps tool ids to member ids.
 */
export async function startApp(t, { loans = {}, tools = TOOLS } = {}) {
  const db = new Database();
  for (const member of MEMBERS) await db.insert('members', member);
  for (const tool of tools) await db.insert('tools', tool);
  for (const [toolId, memberId] of Object.entries(loans)) {
    await db.insert('loans', { toolId, memberId, dueDate: '2026-03-12', returnedAt: null });
  }

  let now = Date.UTC(2026, 2, 2, 10);
  const app = createApp({ db, clock: () => now });
  let crowd = null;
  const server = createServer((request, response) => {
    if (!crowd) return app(request, response);
    crowd.arrived.push(() => app(request, response));
    if (crowd.arrived.length < crowd.size) return undefined;
    const { arrived } = crowd;
    crowd = null;
    return arrived.forEach((enter) => enter());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    advance(ms) {
      now += ms;
    },
    /** Sends requests to the API in the name of a member. */
    as: (memberId) => clientFor(memberId, baseUrl),
    /** The real store and API client of the page, signed in as a member and talking to the server. */
    async page(memberId) {
      const store = createStore(createApi({ fetch: fetchInTime, baseUrl }));
      await store.signIn(memberId);
      return store;
    },
    /** Sends all requests and lets them into the app in the same moment, when the last one is there. */
    atOnce(...sends) {
      crowd = { size: sends.length, arrived: [] };
      return Promise.all(sends.map((send) => send()));
    },
  };
}

function fetchInTime(url, init = {}) {
  const signals = [AbortSignal.timeout(TIMEOUT_MS), init.signal].filter(Boolean);
  return fetch(url, { ...init, signal: AbortSignal.any(signals) });
}

function clientFor(memberId, baseUrl) {
  async function send(method, path, body) {
    const what = `${method} ${path}${body ? ` ${show(body)}` : ''} as ${memberId}`;
    const headers = { 'content-type': 'application/json', 'x-member-id': memberId };
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    try {
      const response = await fetchInTime(baseUrl + path, { method, headers, body: text });
      const answer = await response.text();
      return { what, status: response.status, data: answer ? JSON.parse(answer) : {} };
    } catch (error) {
      return fail(`${what}: no usable answer within ${TIMEOUT_MS} ms (${error.name})`);
    }
  }
  async function read(path) {
    const answer = await send('GET', path);
    expectAnswer(answer, 200);
    return answer.data;
  }
  return {
    send,
    borrow: (toolId, borrowerId) => send('POST', '/api/loans', borrowerId ? { toolId, memberId: borrowerId } : { toolId }),
    giveBack: (toolId) => send('POST', `/api/tools/${toolId}/return`),
    join: (toolId) => send('POST', `/api/tools/${toolId}/waitlist`),
    leave: (toolId) => send('DELETE', `/api/tools/${toolId}/waitlist`),
    account: () => read('/api/me'),
    /** One tool the way this member sees it in the list. */
    tool: async (toolId) => (await read('/api/tools')).tools.find(({ id }) => id === toolId),
  };
}

/** A tool the way the API describes it. */
export function exampleTool(fields = {}) {
  const free = { status: 'available', holder: null, mine: false, dueDate: null, waiting: 0, myPosition: null };
  return { id: 'drill', name: 'Cordless drill', category: 'Power tools', ...free, ...fields };
}

/** What the page knows when a member looks at these tools. */
export function exampleState({ role = 'member', tools = [], ...fields } = {}) {
  const me = { id: 'ben', name: 'Ben Castro', role, activeLoans: 0, limit: 3, canBorrow: true };
  return { me, borrowerId: 'ben', query: '', tools, message: '', error: '', ...fields };
}

/**
 * The store and the API client of the page without a server. Every search waits until the test
 * answers it, in any order: number 0 loads the page and is answered here, number 1 is the next one,
 * and so on. All other requests are answered at once.
 */
export async function openFakePage() {
  const searches = [];
  const fakeFetch = (url, { headers, signal } = {}) => new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason));
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const member = MEMBERS.find(({ id }) => id === new Headers(headers).get('x-member-id'));
    if (pathname === '/api/tools') searches.push({ text: searchParams.get('q'), resolve, reject });
    else resolve(Response.json({ ...exampleState().me, ...member }));
  });
  async function sent(number) {
    await flush();
    return searches[number] ?? fail(`searches sent by the page: ${searches.length}, expected at least ${number + 1}`);
  }

  const store = createStore(createApi({ fetch: fakeFetch }));
  const page = {
    store,
    names: () => store.state.tools.map(({ name }) => name).join(', '),
    textOfSearch: async (number) => (await sent(number)).text,
    async answerSearch(number, ...found) {
      const tools = found.map((fields, i) => exampleTool({ id: `tool-${i}`, ...fields }));
      (await sent(number)).resolve(Response.json({ tools }));
      await flush();
    },
    async failSearch(number) {
      (await sent(number)).reject(new TypeError('Failed to fetch'));
      await flush();
    },
  };
  store.signIn('ben');
  await page.answerSearch(0, { name: 'Cordless drill' }, { name: 'Circular saw' });
  return page;
}

/** Lets everything run that has nothing left to wait for. */
async function flush() {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
}

/** Runs an ES module in a new Node process on a computer in `timeZone` and returns what it prints. */
export async function runIn(timeZone, code) {
  const env = { ...process.env, TZ: timeZone };
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', code], { env });
  return stdout;
}

/** The address of a file in `web/`, for imports in `runIn`. */
export const webFile = (name) => JSON.stringify(new URL(`../web/${name}`, import.meta.url).href);

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(html) {
  return html.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (entity, decimal, hex, name) => {
    if (name) return NAMED[name] ?? entity;
    return String.fromCodePoint(decimal ? Number(decimal) : Number.parseInt(hex, 16));
  });
}

const TAG = /<\/?([a-z][\w-]*)((?:\s+[^\s=>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?)*)\s*>/gi;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g;

/** Reads HTML the way a browser does: its tags with their attributes, and the text a person sees. */
export function readHtml(html) {
  const tags = [];
  const text = html.replace(TAG, (tag, name, rest) => {
    const pairs = [...rest.matchAll(ATTRIBUTE)].map(([, key, ...values]) => [key, decode(values.find((v) => v !== undefined))]);
    if (!tag.startsWith('</')) tags.push({ name: name.toLowerCase(), attributes: Object.fromEntries(pairs) });
    return ' ';
  });
  return { tags, text: decode(text).replace(/\s+/g, ' ').trim() };
}

/** The card of one tool: its text and the `data-action` of its buttons in alphabetical order. */
export function readCard(state) {
  const { tags, text } = readHtml(toolList(state));
  const actions = tags.filter(({ name }) => name === 'button').map(({ attributes }) => attributes['data-action']);
  return { text, tags, actions: actions.sort().join(' ') };
}
