// Hidden checks. They compare your engine with the decisions of the old service that you did not get:
// the other 1,300 tickets, and a second rules file. Run them when you are done:
//   node scripts/check.mjs 15
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { routeAll, routeTicket } from '../src/engine.js';
import { createRuleSet, loadRules, loadTickets } from '../src/load.js';

const full = JSON.parse(readFileSync(new URL('./recorded-full.json', import.meta.url), 'utf8'));
const ruleList = JSON.parse(readFileSync(new URL('../data/rules.json', import.meta.url), 'utf8'));
const pilotIds = new Set(ruleList.filter((rule) => rule.percent !== undefined).map((rule) => rule.id));
const ticketById = new Map(loadTickets().map((ticket) => [ticket.id, ticket]));

const unpack = ([ticketId, queue, ruleId, score]) => ({ ticketId, queue, ruleId, score });
const text = ({ queue, ruleId, score }) => `${queue}/${ruleId ?? 'no rule'}/${score}`;

function expectSame(entries, differs, what) {
  const wrong = entries.filter(differs);
  if (wrong.length === 0) return;
  const [{ expected, actual }] = wrong;
  const ids = wrong.slice(0, 3).map((entry) => entry.expected.ticketId).join(', ');
  const error = new Error(`${wrong.length} of ${entries.length} ${what} differ, for example ${ids} ` +
    `(${expected.ticketId}: got ${text(actual)}, the old service said ${text(expected)})`);
  error.stack = `Error: ${error.message}`;
  throw error;
}

function replay(decisions, rules) {
  return decisions.map(unpack).map((expected) => ({ expected, actual: routeTicket(ticketById.get(expected.ticketId), rules) }));
}

const otherRule = ({ expected, actual }) => expected.ruleId !== actual.ruleId || expected.queue !== actual.queue;
const otherDecision = ({ expected, actual }) => text(expected) !== text(actual);

test('the other 1,300 tickets go to the queue and the rule that the old service chose', () => {
  expectSame(replay(full.decisions, loadRules()), otherRule, 'tickets');
});

test('the other 1,300 tickets get the score that the old service gave them', () => {
  expectSame(replay(full.decisions, loadRules()), ({ expected, actual }) => expected.score !== actual.score, 'scores');
});

test('the pilot rules take the tickets that they took in the old service', () => {
  const entries = replay(full.decisions, loadRules());
  const pilots = entries.filter(({ expected, actual }) => pilotIds.has(expected.ruleId) || pilotIds.has(actual.ruleId));
  expectSame(pilots, otherRule, 'tickets around the pilots');
});

test('another rules file gives the decisions that the old service made with it', () => {
  expectSame(replay(full.otherRules.decisions, createRuleSet(full.otherRules.rules)), otherDecision, 'tickets');
});

test('a batch gives the old decisions as well, whatever the order of the tickets', () => {
  const rules = loadRules();
  const expected = full.decisions.map(unpack);
  for (const order of [expected, [...expected].reverse()]) {
    const actual = routeAll(order.map(({ ticketId }) => ticketById.get(ticketId)), rules);
    expectSame(order.map((entry, n) => ({ expected: entry, actual: actual[n] })), otherDecision, 'tickets of the batch');
  }
});
