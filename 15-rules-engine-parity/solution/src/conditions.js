import { createHash } from 'node:crypto';

const compiled = new Map();

/** Same as re.match in Python: the pattern has to match at the start of the text. */
function toRegExp(pattern) {
  if (!compiled.has(pattern)) compiled.set(pattern, new RegExp(`^(?:${pattern})`, 'i'));
  return compiled.get(pattern);
}

/** The conditions that a rule can have, in the order in which they are checked. */
const CONDITIONS = [
  ['products', (ticket, products) => products.includes(ticket.product)],
  ['channels', (ticket, channels) => channels.includes(ticket.channel)],
  ['plans', (ticket, plans) => plans.includes(ticket.plan)],
  ['domains', (ticket, domains) => domains.includes(ticket.from.split('@').at(-1))],
  ['tags', (ticket, tags) => tags.some((tag) => ticket.tags.includes(tag))],
  ['subject', (ticket, pattern) => toRegExp(pattern).test(ticket.subject)],
  ['minWaitHours', (ticket, hours) => ticket.waitHours >= hours],
];

export const CONDITION_NAMES = CONDITIONS.map(([name]) => name);

/** An empty list restricts nothing, like a condition that is missing. */
export function isSet(condition) {
  return Array.isArray(condition) ? condition.length > 0 : Boolean(condition);
}

/** The digest is a 128-bit number, too large for the 53 bits of a JavaScript number. */
function inPilot(ticket, rule) {
  const digest = createHash('md5').update(`${rule.id}:${ticket.id}`).digest('hex');
  return BigInt(`0x${digest}`) % 100n < rule.percent;
}

/** Name of the first condition that keeps the ticket out of the rule, or null if the rule applies. */
export function failedCondition(ticket, rule) {
  for (const [name, holds] of CONDITIONS) {
    if (isSet(rule.when[name]) && !holds(ticket, rule.when[name])) return name;
  }
  return rule.percent === undefined || inPilot(ticket, rule) ? null : 'percent';
}
