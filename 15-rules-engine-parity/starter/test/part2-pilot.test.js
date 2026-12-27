import test from 'node:test';
import { parityReport } from '../src/parity.js';
import {
  check, decidingRule, differs, makeRule, makeTicket, recorded, redactedFields, replay, reproducible, rules, same, summary,
  ticketById, tickets,
} from './helpers.js';

const pilotTakes = (ruleId, ticketId, percent) =>
  decidingRule(makeTicket({ id: ticketId }), [makeRule(ruleId, {}, { percent })]) === ruleId;

test('a pilot takes exactly the tickets whose number is below the percentage', () => {
  // rule id, ticket id, int(md5(rule_id + ":" + ticket_id).hexdigest(), 16) % 100 as Python computes it
  const numbers = [
    ['744', 'T-1', 88], ['744', 'T-3', 61], ['744', 'T-5', 25], ['744', 'T-8', 45], ['731', 'T-3', 94], ['731', 'T-7', 19],
    ['731', 'T-9', 10], ['731', 'T-12', 23], ['9', 'T-4', 27], ['9', 'T-9', 35], ['744', 'T-10233', 50], ['731', 'T-10001', 22],
  ];
  for (const [ruleId, ticketId, number] of numbers) {
    const label = `rule ${ruleId} and ${ticketId} have the number ${number}`;
    check(!pilotTakes(ruleId, ticketId, number), `${label}, so ${number} percent must not take the ticket`);
    check(pilotTakes(ruleId, ticketId, number + 1), `${label}, so ${number + 1} percent must take the ticket`);
  }
});

test('a pilot with 100 percent takes every ticket and a pilot with 0 percent takes none', () => {
  const ids = Array.from({ length: 200 }, (_, n) => `T-${n + 1}`);
  same(ids.filter((id) => pilotTakes('5', id, 100)).length, 200, 'tickets out of 200 that 100 percent takes');
  same(ids.filter((id) => pilotTakes('5', id, 0)).length, 0, 'tickets out of 200 that 0 percent takes');
});

test('a ticket outside the pilot goes on to the next rule', () => {
  const list = [makeRule('744', {}, { percent: 25 }), makeRule('800')];
  same(decidingRule(makeTicket({ id: 'T-5' }), list), '800', 'rule for T-5, whose number is 25');
  same(decidingRule(makeTicket({ id: 'T-10233' }), list), '800', 'rule for T-10233, whose number is 50');
});

test('a pilot does not take a ticket that fails one of its conditions', () => {
  const list = [makeRule('5', { products: ['mobile'] }, { percent: 100 }), makeRule('6')];
  same(decidingRule(makeTicket({ product: 'mobile' }), list), '5', 'rule for a mobile ticket');
  same(decidingRule(makeTicket({ product: 'payroll' }), list), '6', 'rule for a payroll ticket');
});

test('every recorded ticket without a redacted field gets the recorded decision, pilots included', () => {
  const wrong = replay(reproducible).filter(differs);
  check(wrong.length === 0, () => summary(wrong, reproducible.length));
});

test('the parity report for the recording lists exactly the redacted tickets, each with a note', () => {
  const { mismatches } = parityReport(recorded, tickets, rules);
  const redacted = recorded.map(({ ticketId }) => ticketId).filter((id) => redactedFields(ticketById.get(id)).length > 0);
  const listed = mismatches.map(({ ticketId }) => ticketId);
  const extra = listed.filter((id) => !redacted.includes(id));
  const missing = redacted.filter((id) => !listed.includes(id));
  check(missing.length === 0, `${missing.join(', ')} cannot be reproduced any more, but the report does not list it`);
  check(extra.length === 0, `${extra.length} complete tickets are listed as mismatches, for example ${extra.slice(0, 3).join(', ')}`);
  for (const { ticketId, note } of mismatches) {
    const [field] = redactedFields(ticketById.get(ticketId));
    check(String(note).includes(field), `the note of ${ticketId} should name the field ${field}, got ${note}`);
  }
});
