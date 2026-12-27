import { routeTicket } from './engine.js';

const FIELDS = ['queue', 'ruleId', 'score'];
const REDACTED = '[redacted]';

function describeRedaction(ticket) {
  const fields = Object.keys(ticket).filter((name) => ticket[name] === REDACTED);
  return fields.length > 0 ? `not reproducible, redacted after the recording: ${fields.join(', ')}` : null;
}

/**
 * Compares the engine with recorded decisions. Returns { total, matched, mismatches }, where a
 * mismatch is { ticketId, expected, actual } plus a `note` if a field of the ticket was redacted.
 */
export function parityReport(recorded, tickets, rules) {
  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const mismatches = [];
  for (const { ticketId, ...expected } of recorded) {
    const ticket = byId.get(ticketId);
    const actual = routeTicket(ticket, rules);
    if (FIELDS.every((name) => actual[name] === expected[name])) continue;
    const note = describeRedaction(ticket);
    mismatches.push({ ticketId, expected, actual, ...(note && { note }) });
  }
  return { total: recorded.length, matched: recorded.length - mismatches.length, mismatches };
}
