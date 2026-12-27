/** The conditions that a rule can have, in the order in which they are checked. */
const CONDITIONS = [
  ['products', (ticket, products) => products.includes(ticket.product)],
  ['channels', (ticket, channels) => channels.includes(ticket.channel)],
  ['plans', (ticket, plans) => plans.includes(ticket.plan)],
  ['domains', (ticket, domains) => domains.includes(ticket.from.split('@').at(-1))],
  ['tags', (ticket, tags) => tags.some((tag) => ticket.tags.includes(tag))],
  ['subject', (ticket, pattern) => new RegExp(pattern, 'i').test(ticket.subject)],
  ['minWaitHours', (ticket, hours) => ticket.waitHours >= hours],
];

export const CONDITION_NAMES = CONDITIONS.map(([name]) => name);

/** True if the ticket meets every condition that is set in the rule. */
export function ruleApplies(ticket, rule) {
  return CONDITIONS.every(([name, holds]) => !rule.when[name] || holds(ticket, rule.when[name]));
}
