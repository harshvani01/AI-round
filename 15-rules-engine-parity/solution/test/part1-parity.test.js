import test from 'node:test';
import { createRuleSet } from '../src/load.js';
import { parityReport } from '../src/parity.js';
import {
  REDACTED, check, differs, makeRule, makeTicket, replay, reproducible, same, summary, text, wentToPilot,
} from './helpers.js';

// The old service made these decisions, so the recording is right by definition. Two groups are left
// out here: tickets with a redacted field, and tickets that the engine gives to a pilot rule (a rule
// with a percentage). Pilots are part 2, which compares all tickets without a redacted field.
const TEAMS = {
  'security and outages': ['security', 'outages'],
  'refunds, claims and billing': ['refunds', 'claims', 'billing'],
  'access and payroll': ['access', 'payroll'],
  'integrations, onboarding and analytics': ['integrations', 'onboarding', 'analytics'],
  logistics: ['logistics'],
  'success, partners and feedback': ['success', 'partners', 'feedback'],
  triage: ['triage'],
};

for (const [team, queues] of Object.entries(TEAMS)) {
  test(`tickets recorded for ${team} get the recorded queue, rule and score`, () => {
    const members = replay(reproducible.filter(({ queue }) => queues.includes(queue)));
    const wrong = members.filter((entry) => differs(entry) && !wentToPilot(entry));
    check(wrong.length === 0, () => summary(wrong, members.length));
  });
}

test('a ticket that gets the recorded rule also gets the recorded score', () => {
  const sameRule = replay(reproducible).filter(({ actual, expected }) => actual.ruleId === expected.ruleId);
  const wrong = sameRule.filter(differs);
  check(sameRule.length > 100, `only ${sameRule.length} tickets get the recorded rule`);
  check(wrong.length === 0, () => summary(wrong, sameRule.length));
});

const smallRules = createRuleSet([
  makeRule('1', { products: ['mobile'] }, { queue: 'mobile', score: 20 }),
  makeRule('2', { subject: 'refund' }, { queue: 'refunds', score: 40 }),
]);

test('the parity report counts the matches and lists every mismatch with both decisions', () => {
  const tickets = [makeTicket({ id: 'T-1', product: 'mobile' }), makeTicket({ id: 'T-2' }), makeTicket({ id: 'T-3' })];
  const report = parityReport([
    { ticketId: 'T-1', queue: 'mobile', ruleId: '1', score: 20 },
    { ticketId: 'T-2', queue: 'triage', ruleId: null, score: 5 },
    { ticketId: 'T-3', queue: 'refunds', ruleId: '2', score: 40 },
  ], tickets, smallRules);
  same([report.total, report.matched, report.mismatches.length], [3, 1, 2], 'total, matched, number of mismatches');
  same(report.mismatches.map(({ ticketId }) => ticketId), ['T-2', 'T-3'], 'mismatched tickets');
  same(text(report.mismatches[1].expected), 'refunds/2/40', 'expected decision of T-3');
  same(text(report.mismatches[1].actual), 'triage/no rule/0', 'actual decision of T-3');
});

test('a mismatch has a note that names the redacted fields of the ticket, and only then', () => {
  const tickets = [
    makeTicket({ id: 'T-1', subject: REDACTED }),
    makeTicket({ id: 'T-2', channel: REDACTED, subject: REDACTED }),
    makeTicket({ id: 'T-3' }),
  ];
  const decision = { queue: 'refunds', ruleId: '2', score: 40 };
  const { mismatches } = parityReport(tickets.map(({ id }) => ({ ticketId: id, ...decision })), tickets, smallRules);
  same(mismatches.map(({ ticketId }) => ticketId), ['T-1', 'T-2', 'T-3'], 'mismatched tickets');
  const [one, two, three] = mismatches.map(({ note }) => note);
  check(/subject/.test(one) && !/channel/.test(one), `the note of T-1 should name the field subject and no other, got ${one}`);
  check(/subject/.test(two) && /channel/.test(two), `the note of T-2 should name the fields channel and subject, got ${two}`);
  check(three === undefined, `T-3 has no redacted field, so it should have no note, got ${three}`);
});

test('a redacted ticket that still gets the recorded decision is a match', () => {
  const tickets = [makeTicket({ id: 'T-1', product: 'mobile', subject: REDACTED })];
  const report = parityReport([{ ticketId: 'T-1', queue: 'mobile', ruleId: '1', score: 20 }], tickets, smallRules);
  same([report.total, report.matched, report.mismatches.length], [1, 1, 0], 'total, matched, number of mismatches');
});
