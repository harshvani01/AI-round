import test from 'node:test';
import { routeAll, routeTicket, stats } from '../src/engine.js';
import { createRuleSet } from '../src/load.js';
import { check, makeBatch, makeRule, makeTicket, pick, rules, same, summary, text, tickets } from './helpers.js';

/** Runs fn and returns how many rule checks it added to the counter. */
function countChecks(fn) {
  const before = stats.rulesChecked;
  fn();
  return stats.rulesChecked - before;
}

/** Runs fn and returns how many regular expressions were built with RegExp(). */
function countPatterns(fn) {
  const Original = globalThis.RegExp;
  let built = 0;
  globalThis.RegExp = new Proxy(Original, {
    construct(target, args) {
      built += 1;
      return new target(...args);
    },
    apply(target, _, args) {
      built += 1;
      return target(...args);
    },
  });
  try {
    fn();
  } finally {
    globalThis.RegExp = Original;
  }
  return built;
}

function compareWithSingle(batch, ruleSet) {
  const decisions = routeAll(batch, ruleSet);
  same(decisions.length, batch.length, 'number of decisions');
  const wrong = batch
    .map((ticket, n) => ({ ticketId: ticket.id, actual: pick(decisions[n]), expected: pick(routeTicket(ticket, ruleSet)) }))
    .filter(({ actual, expected }) => text(actual) !== text(expected));
  check(wrong.length === 0, () => summary(wrong, batch.length).replace('recorded', 'routeTicket says'));
}

const LARGE = { seed: 15, ticketCount: 5000, ruleCount: 400 };
const CHECK_LIMIT = 200_000;

test('routeTicket counts every rule that it checks', () => {
  const ruleSet = createRuleSet([makeRule('1', { channels: ['phone'] }), makeRule('2', { tags: ['vip'] }), makeRule('3')]);
  same(countChecks(() => routeTicket(makeTicket({ tags: ['vip'] }), ruleSet)), 2, 'checks if the second rule decides');
  same(countChecks(() => routeTicket(makeTicket(), ruleSet)), 3, 'checks if the third rule decides');
});

test('routeAll returns one decision for every ticket, in the order of the tickets', () => {
  const ruleSet = createRuleSet([
    makeRule('1', { products: ['mobile'] }, { queue: 'mobile', score: 20 }),
    makeRule('2', { products: ['payroll'] }, { queue: 'payroll', score: 40 }),
  ]);
  const batch = ['payroll', 'reports', 'mobile', 'payroll'].map((product, n) => makeTicket({ id: `T-${n}`, product }));
  same(routeAll(batch, ruleSet).map(text), ['payroll/2/40', 'triage/no rule/0', 'mobile/1/20', 'payroll/2/40'], 'decisions');
  same(routeAll([], ruleSet), [], 'decisions for an empty batch');
});

test('routeAll decides all tickets in the file like routeTicket', () => {
  compareWithSingle(tickets, rules);
});

test('a general rule between two product rules keeps its place', () => {
  const list = [
    makeRule('1', { products: ['mobile'], tags: ['vip'] }),
    makeRule('2', { channels: ['chat'] }),
    makeRule('3', { products: ['mobile', 'payroll'] }),
    makeRule('4', { minWaitHours: 10 }),
    makeRule('5', { products: ['reports'] }),
  ];
  const ticketsAndRules = [
    [{ product: 'mobile', channel: 'chat', tags: ['vip'] }, '1'],
    [{ product: 'mobile', channel: 'chat' }, '2'],
    [{ product: 'payroll', waitHours: 20 }, '3'],
    [{ product: 'reports', waitHours: 20 }, '4'],
    [{ product: 'reports' }, '5'],
  ];
  const decisions = routeAll(ticketsAndRules.map(([fields]) => makeTicket(fields)), createRuleSet(list));
  same(decisions.map(({ ruleId }) => ruleId), ticketsAndRules.map(([, ruleId]) => ruleId), 'deciding rules');
});

test('a ticket about a product that no rule names can still get a general rule', () => {
  const ruleSet = createRuleSet([
    makeRule('1', { products: ['mobile'] }),
    makeRule('2', { tags: ['vip'] }),
    makeRule('3', { products: ['payroll'] }),
  ]);
  const batch = [makeTicket({ product: 'archive', tags: ['vip'] }), makeTicket({ product: 'archive' })];
  same(routeAll(batch, ruleSet).map(({ ruleId }) => ruleId), ['2', null], 'deciding rules');
});

test('a batch compiles the pattern of a rule at most once', () => {
  const list = Array.from({ length: 30 }, (_, n) => makeRule(String(n + 1), { subject: `topic ${n + 1} |theme ${n + 1} ` }));
  const batch = Array.from({ length: 300 }, (_, n) => makeTicket({ id: `T-${n}`, subject: `Topic ${(n % 40) + 1} is open` }));
  const built = countPatterns(() => {
    const decisions = routeAll(batch, createRuleSet(list));
    same(decisions.filter(({ ruleId }) => ruleId !== null).length, 230, 'tickets that a rule takes');
  });
  check(built <= list.length, `${built} patterns were compiled for ${list.length} rules and ${batch.length} tickets`);
});

test('5,000 tickets and 400 rules need at most 200,000 rule checks', () => {
  const { list, batch } = makeBatch(LARGE);
  const ruleSet = createRuleSet(list);
  let decisions;
  const checks = countChecks(() => {
    decisions = routeAll(batch, ruleSet);
  });
  const decided = decisions.filter(({ ruleId }) => ruleId !== null).length;
  check(checks >= decided, `rules decided ${decided} tickets, but stats.rulesChecked went up by only ${checks}`);
  check(checks <= CHECK_LIMIT, `${checks} rule checks, the limit is ${CHECK_LIMIT}`);
});

test('5,000 tickets and 400 rules give the same decisions as one ticket at a time', () => {
  const { list, batch } = makeBatch(LARGE);
  compareWithSingle(batch, createRuleSet(list));
});
