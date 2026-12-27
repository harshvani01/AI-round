import test from 'node:test';
import { explainTicket, routeTicket } from '../src/engine.js';
import { createRuleSet } from '../src/load.js';
import { check, makeRule, makeTicket, rules, same, tickets } from './helpers.js';

const explain = (ticket, ...list) => explainTicket(ticket, createRuleSet(list));

test('the explanation lists every checked rule with the first condition that failed', () => {
  const ticket = makeTicket({ product: 'mobile', channel: 'chat', tags: ['beta'], waitHours: 3 });
  const result = explain(
    ticket,
    makeRule('1', { products: ['payroll'] }),
    makeRule('2', { products: ['mobile'], channels: ['email'] }),
    makeRule('3', { tags: ['vip'] }),
    makeRule('4', { subject: 'refund' }),
    makeRule('5', { minWaitHours: 4 }),
    makeRule('6', { plans: ['free'] }),
    makeRule('7', { domains: ['example.org'] }),
  );
  same(result, [
    { ruleId: '1', failed: 'products' },
    { ruleId: '2', failed: 'channels' },
    { ruleId: '3', failed: 'tags' },
    { ruleId: '4', failed: 'subject' },
    { ruleId: '5', failed: 'minWaitHours' },
    { ruleId: '6', failed: 'plans' },
    { ruleId: '7', failed: 'domains' },
  ], 'explanation');
});

test('the explanation ends with the rule that decides, whose failed condition is null', () => {
  const result = explain(
    makeTicket({ product: 'mobile' }),
    makeRule('1', { products: ['payroll'] }),
    makeRule('2', { products: ['mobile'] }),
    makeRule('3'),
  );
  same(result, [{ ruleId: '1', failed: 'products' }, { ruleId: '2', failed: null }], 'explanation');
});

test('if several conditions fail, the first one in the order of the wiki table is named', () => {
  const when = { minWaitHours: 9, subject: 'refund', tags: ['vip'], domains: ['example.org'], plans: ['free'], channels: ['phone'], products: ['mobile'] };
  const fields = { product: 'mobile', channel: 'phone', plan: 'free', from: 'user1@example.org', tags: ['vip'], subject: 'Refund', waitHours: 9 };
  const names = ['products', 'channels', 'plans', 'domains', 'tags', 'subject', 'minWaitHours'];
  const failedFor = (count) => {
    const met = Object.fromEntries(Object.entries(fields).slice(0, count));
    return explain(makeTicket(met), makeRule('1', when, { percent: 0 }))[0].failed;
  };
  same(names.map((_, count) => failedFor(count)), names, 'failed condition while the conditions are met one after the other');
});

test('the explanation says percent if only the pilot keeps the ticket out', () => {
  const list = [makeRule('744', { channels: ['email'] }, { percent: 25 }), makeRule('800')];
  same(explain(makeTicket({ id: 'T-5' }), ...list), [{ ruleId: '744', failed: 'percent' }, { ruleId: '800', failed: null }], 'explanation');
  same(explain(makeTicket({ id: 'T-5', channel: 'web' }), ...list)[0].failed, 'channels', 'failed condition of rule 744 for a web ticket');
});

test('the explanation of a ticket that no rule takes has one entry for every rule', () => {
  const result = explain(makeTicket(), makeRule('1', { products: ['mobile'] }), makeRule('2', { tags: ['vip'] }));
  same(result, [{ ruleId: '1', failed: 'products' }, { ruleId: '2', failed: 'tags' }], 'explanation');
});

test('the explanation and the decision agree for every ticket in the file', () => {
  const wrong = tickets.filter((ticket) => {
    const last = explainTicket(ticket, rules).at(-1);
    return routeTicket(ticket, rules).ruleId !== (last.failed === null ? last.ruleId : null);
  });
  check(wrong.length === 0, `${wrong.length} of ${tickets.length} tickets differ, for example ${wrong.slice(0, 3).map(({ id }) => id).join(', ')}`);
});
