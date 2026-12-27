import { failedCondition, isSet } from './conditions.js';

export const DEFAULT_QUEUE = 'triage';

/** Work counter: every rule whose conditions are evaluated for a ticket adds one. It only goes up. */
export const stats = { rulesChecked: 0 };

function checkRule(ticket, rule) {
  stats.rulesChecked += 1;
  return failedCondition(ticket, rule);
}

/** Same as round() in Python: a value half-way between two whole numbers goes to the even one. */
function roundHalfEven(value) {
  const rounded = Math.round(value);
  const isTie = Math.abs(value % 1) === 0.5;
  return isTie && rounded % 2 !== 0 ? rounded - 1 : rounded;
}

/** Urgency of the ticket under this rule, as a whole number. */
function scoreOf(ticket, rule) {
  return roundHalfEven(rule.score + rule.hourly * ticket.waitHours);
}

/** The first candidate that applies decides. */
function decide(ticket, candidates) {
  for (const rule of candidates) {
    if (checkRule(ticket, rule) === null) {
      return { queue: rule.queue, ruleId: rule.id, score: scoreOf(ticket, rule) };
    }
  }
  return { queue: DEFAULT_QUEUE, ruleId: null, score: 0 };
}

/**
 * Decides one ticket. `rules` comes from createRuleSet().
 * Returns { queue, ruleId, score }; a ticket that no rule takes goes to the default queue.
 */
export function routeTicket(ticket, rules) {
  return decide(ticket, rules.values());
}

/**
 * Shows why a ticket is decided the way it is: one { ruleId, failed } for every rule that is checked,
 * in that order. `failed` is the first condition that does not hold, null for the rule that decides.
 */
export function explainTicket(ticket, rules) {
  const checked = [];
  for (const rule of rules.values()) {
    const failed = checkRule(ticket, rule);
    checked.push({ ruleId: rule.id, failed });
    if (failed === null) break;
  }
  return checked;
}

/** For every product the rules that can apply to it, in the order of the rule set. */
function groupByProduct(rules) {
  const all = [...rules.values()];
  const named = new Set(all.flatMap((rule) => rule.when.products ?? []));
  const rulesFor = (product) =>
    all.filter((rule) => !isSet(rule.when.products) || rule.when.products.includes(product));
  const groups = new Map([...named].map((product) => [product, rulesFor(product)]));
  const others = rulesFor(undefined);
  return (product) => groups.get(product) ?? others;
}

/** Decides many tickets, with the same results as routeTicket. Returns them in the order of the tickets. */
export function routeAll(tickets, rules) {
  const candidatesFor = groupByProduct(rules);
  return tickets.map((ticket) => decide(ticket, candidatesFor(ticket.product)));
}
