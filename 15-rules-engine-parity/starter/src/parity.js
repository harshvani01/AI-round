import { routeTicket } from './engine.js';

const FIELDS = ['queue', 'ruleId', 'score'];

/**
 * Compares the engine with recorded decisions. Returns { total, matched, mismatches }, where a
 * mismatch is { ticketId, expected, actual }.
 */
export function parityReport(recorded, tickets, rules) {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const mismatches = [];
  for (const { ticketId, ...expected } of recorded) {
    const actual = routeTicket(byId.get(ticketId), rules);
    if (FIELDS.every((name) => actual[name] === expected[name])) continue;
    mismatches.push({ ticketId, expected, actual });
  }
  return { total: recorded.length, matched: recorded.length - mismatches.length, mismatches };
}
