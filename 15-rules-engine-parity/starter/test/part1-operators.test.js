import test from 'node:test';
import { routeTicket } from '../src/engine.js';
import { createRuleSet } from '../src/load.js';
import { applies, check, decidingRule, makeRule, makeTicket, pick, same, throws } from './helpers.js';

const decide = (ticket, ...list) => pick(routeTicket(ticket, createRuleSet(list)));

test('a rule without conditions applies to every ticket', () => {
  check(applies({}, makeTicket()), 'the rule should apply');
  check(applies({}, makeTicket({ product: 'mobile', tags: ['vip'], waitHours: 90 })), 'the rule should apply');
});

test('a list of products accepts each of them and no other product', () => {
  const when = { products: ['payroll', 'mobile'] };
  check(applies(when, makeTicket({ product: 'payroll' })), 'payroll is in the list');
  check(applies(when, makeTicket({ product: 'mobile' })), 'mobile is in the list');
  check(!applies(when, makeTicket({ product: 'reports' })), 'reports is not in the list');
});

test('a list of channels accepts each of them and no other channel', () => {
  const when = { channels: ['email', 'phone'] };
  check(applies(when, makeTicket({ channel: 'phone' })), 'phone is in the list');
  check(!applies(when, makeTicket({ channel: 'chat' })), 'chat is not in the list');
});

test('a list of plans accepts each of them and no other plan', () => {
  const when = { plans: ['business', 'enterprise'] };
  check(applies(when, makeTicket({ plan: 'enterprise' })), 'enterprise is in the list');
  check(!applies(when, makeTicket({ plan: 'free' })), 'free is not in the list');
});

test('a list of domains is compared with the part of the address after the @', () => {
  const when = { domains: ['example.org'] };
  check(applies(when, makeTicket({ from: 'user7@example.org' })), 'user7@example.org belongs to example.org');
  check(!applies(when, makeTicket({ from: 'example.org@example.com' })), 'the domain of this address is example.com');
});

test('one tag in common is enough', () => {
  const when = { tags: ['vip', 'legal'] };
  check(applies(when, makeTicket({ tags: ['beta', 'legal'] })), 'legal is in both lists');
  check(!applies(when, makeTicket({ tags: ['beta'] })), 'beta is not in the list of the rule');
  check(!applies(when, makeTicket({ tags: [] })), 'the ticket has no tags at all');
});

test('the subject pattern treats upper and lower case the same', () => {
  const when = { subject: 'refund|money back' };
  check(applies(when, makeTicket({ subject: 'REFUND for order 7' })), 'REFUND should match refund');
  check(applies(when, makeTicket({ subject: 'Money back for order 7' })), 'Money back should match money back');
  check(!applies(when, makeTicket({ subject: 'Reform of the menu' })), 'no part of the pattern is in this subject');
});

test('a ticket that has waited exactly the minimum number of hours qualifies', () => {
  const when = { minWaitHours: 24 };
  check(applies(when, makeTicket({ waitHours: 24 })), '24 hours are enough');
  check(!applies(when, makeTicket({ waitHours: 23 })), '23 hours are not enough');
});

test('a rule applies only if all of its conditions hold', () => {
  const when = { products: ['mobile'], tags: ['vip'], minWaitHours: 4 };
  check(applies(when, makeTicket({ product: 'mobile', tags: ['vip'], waitHours: 5 })), 'all three conditions hold');
  check(!applies(when, makeTicket({ product: 'mobile', tags: ['vip'], waitHours: 3 })), 'the ticket has not waited long enough');
  check(!applies(when, makeTicket({ product: 'mobile', waitHours: 5 })), 'the ticket is not tagged vip');
});

test('the first rule that applies decides', () => {
  const list = [
    makeRule('1', { products: ['payroll'] }),
    makeRule('2', { channels: ['email'] }),
    makeRule('3'),
  ];
  same(decidingRule(makeTicket({ product: 'payroll', channel: 'email' }), list), '1', 'payroll ticket by email');
  same(decidingRule(makeTicket({ product: 'mobile', channel: 'email' }), list), '2', 'mobile ticket by email');
  same(decidingRule(makeTicket({ product: 'mobile', channel: 'web' }), list), '3', 'mobile ticket from the web form');
});

test('a ticket that no rule takes goes to triage without a rule and with score 0', () => {
  const decision = decide(makeTicket({ waitHours: 50 }), makeRule('1', { products: ['mobile'] }));
  same(decision, { queue: 'triage', ruleId: null, score: 0 }, 'decision');
});

test('the score is the base score plus the hourly rate for every hour of waiting', () => {
  const rule = makeRule('1', {}, { queue: 'billing', score: 30, hourly: 1.5 });
  same(decide(makeTicket({ waitHours: 0 }), rule), { queue: 'billing', ruleId: '1', score: 30 }, 'after 0 hours');
  same(decide(makeTicket({ waitHours: 6 }), rule), { queue: 'billing', ruleId: '1', score: 39 }, 'after 6 hours');
});

test('the score is the whole number that is closest to the exact value', () => {
  const rule = makeRule('1', {}, { score: 60, hourly: 0.25 });
  same(decide(makeTicket({ waitHours: 5 }), rule).score, 61, 'score for 61.25');
  same(decide(makeTicket({ waitHours: 7 }), rule).score, 62, 'score for 61.75');
});

test('a rule set refuses rules with the same id, unknown conditions and impossible percentages', () => {
  throws(() => createRuleSet([makeRule('7'), makeRule('7')]), 'two rules with the id 7');
  throws(() => createRuleSet([makeRule('7', { product: ['mobile'] })]), 'a typo in the name of a condition');
  throws(() => createRuleSet([makeRule('7', {}, { percent: 250 })]), 'a pilot with 250 percent');
});
