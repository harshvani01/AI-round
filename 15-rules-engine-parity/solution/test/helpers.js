import { readFileSync } from 'node:fs';
import { routeTicket } from '../src/engine.js';
import { createRuleSet, loadRecorded, loadRules, loadTickets } from '../src/load.js';

// Failure reports stay short: the frames of Node itself say nothing about the engine.
Error.stackTraceLimit = 4;

export const REDACTED = '[redacted]';

export const tickets = loadTickets();
export const recorded = loadRecorded();
export const rules = loadRules();
export const ticketById = new Map(tickets.map((ticket) => [ticket.id, ticket]));

const ruleList = JSON.parse(readFileSync(new URL('../data/rules.json', import.meta.url), 'utf8'));
const pilotIds = new Set(ruleList.filter((rule) => rule.percent !== undefined).map((rule) => rule.id));

/** Names of the fields that were replaced after the recording. */
export function redactedFields(ticket) {
  return Object.keys(ticket).filter((name) => ticket[name] === REDACTED);
}

/** Recorded decisions whose ticket is still complete. */
export const reproducible = recorded.filter(({ ticketId }) => redactedFields(ticketById.get(ticketId)).length === 0);

/** Fails the test with one line and the place in the test file. The message can be a function. */
export function check(ok, message) {
  if (ok) return;
  const error = new Error(typeof message === 'function' ? message() : message);
  const frames = error.stack.split('\n').filter((line) => /\.test\.js/.test(line));
  error.stack = [`Error: ${error.message}`, ...frames.slice(0, 1)].join('\n');
  throw error;
}

const sortKeys = (_, value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort()) : value;

const json = (value) => JSON.stringify(value, sortKeys) ?? String(value);

const short = (value) => (json(value).length > 160 ? `${json(value).slice(0, 157)}...` : json(value));

/** Compares two JSON-like values. The order of the keys in an object does not matter. */
export function same(actual, expected, label) {
  check(json(actual) === json(expected), () => `${label}: got ${short(actual)}, expected ${short(expected)}`);
}

/** Checks that fn throws an error. */
export function throws(fn, label) {
  let thrown = false;
  try {
    fn();
  } catch {
    thrown = true;
  }
  check(thrown, `${label}: nothing was thrown`);
}

export function makeTicket(fields = {}) {
  return {
    id: 'T-1',
    subject: 'Question about user roles',
    product: 'reports',
    channel: 'email',
    plan: 'team',
    from: 'user1@example.com',
    tags: [],
    waitHours: 0,
    ...fields,
  };
}

export function makeRule(id, when = {}, fields = {}) {
  return { id, name: `Rule ${id}`, queue: `queue-${id}`, when, score: 10, hourly: 0, ...fields };
}

/** Id of the rule that decides the ticket, or null. */
export function decidingRule(ticket, list) {
  return routeTicket(ticket, createRuleSet(list)).ruleId;
}

/** True if a rule with these conditions applies to the ticket. */
export function applies(when, ticket) {
  return decidingRule(ticket, [makeRule('1', when)]) === '1';
}

export const text = ({ queue, ruleId, score }) => `${queue}/${ruleId ?? 'no rule'}/${score}`;

/** Only the three fields that were recorded. */
export const pick = ({ queue, ruleId, score }) => ({ queue, ruleId, score });

/**
 * One line about the tickets that differ: how many, three ids and one example.
 * `wrong` holds { ticketId, actual, expected }.
 */
export function summary(wrong, total) {
  const [first] = wrong;
  const ids = wrong.slice(0, 3).map(({ ticketId }) => ticketId).join(', ');
  return `${wrong.length} of ${total} tickets differ, for example ${ids} ` +
    `(${first.ticketId}: got ${text(first.actual)}, recorded ${text(first.expected)})`;
}

/** Decides recorded tickets with the engine and returns [{ ticketId, actual, expected }]. */
export function replay(decisions) {
  return decisions.map((expected) => ({
    ticketId: expected.ticketId,
    actual: pick(routeTicket(ticketById.get(expected.ticketId), rules)),
    expected: pick(expected),
  }));
}

export const differs = ({ actual, expected }) => text(actual) !== text(expected);

/** True if the engine gives the ticket to a rule with a percentage. */
export const wentToPilot = ({ actual }) => pilotIds.has(actual.ruleId);

/** Small seeded generator (mulberry32): the same seed always gives the same numbers. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ('backup border button calendar camera coupon cursor delivery editor filter folder gallery header icon keyboard ' +
  'layout margin menu notice palette printer profile quota ribbon schedule sidebar table template toolbar voucher').split(' ');

/** A large seeded batch: most rules name one or two of 40 products, a few rules in between do not. */
export function makeBatch({ seed, ticketCount, ruleCount }) {
  const random = seeded(seed);
  const oneOf = (list) => list[Math.floor(random() * list.length)];
  const some = (list) => list.filter(() => random() < 0.5);
  const products = Array.from({ length: 40 }, (_, n) => `product-${n + 1}`);
  const channels = ['email', 'web', 'chat', 'phone'];
  const plans = ['free', 'team', 'business', 'enterprise'];
  const tags = ['vip', 'trial', 'renewal', 'beta', 'follow-up'];

  const ids = Array.from({ length: ruleCount }, (_, n) => String(1000 + n * 7));
  for (let n = ids.length - 1; n > 0; n--) {
    const other = Math.floor(random() * (n + 1));
    [ids[n], ids[other]] = [ids[other], ids[n]];
  }
  const list = ids.map((id) => {
    const kind = random();
    const when = { subject: `${oneOf(WORDS)}|${oneOf(WORDS)}|.*${oneOf(WORDS)} ${oneOf(WORDS)}` };
    if (kind > 0.05) when.products = random() < 0.6 ? [oneOf(products)] : [oneOf(products), oneOf(products)];
    else if (kind > 0.025) when.products = [];
    if (random() < 0.4) when.channels = some(channels);
    if (random() < 0.3) when.plans = some(plans);
    if (random() < 0.2) when.tags = [oneOf(tags), oneOf(tags)];
    if (random() < 0.3) when.minWaitHours = 1 + Math.floor(random() * 20);
    const extra = { score: 20 + Math.floor(random() * 50), hourly: oneOf([0, 0.25, 0.5, 1, 1.5]) };
    if (random() < 0.05) extra.percent = oneOf([10, 25, 50]);
    return makeRule(id, when, extra);
  });
  const batch = Array.from({ length: ticketCount }, (_, n) => makeTicket({
    id: `B-${n + 1}`,
    subject: `${oneOf(WORDS)} ${oneOf(WORDS)} ${oneOf(WORDS)}`,
    product: oneOf(products),
    channel: oneOf(channels),
    plan: oneOf(plans),
    tags: random() < 0.5 ? [oneOf(tags)] : [],
    waitHours: Math.floor(random() * 40),
  }));
  return { list, batch };
}
