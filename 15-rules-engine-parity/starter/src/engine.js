import { ruleApplies } from './conditions.js';

export const DEFAULT_QUEUE = 'triage';

/** Work counter: every rule whose conditions are evaluated for a ticket adds one. It only goes up. */
export const stats = { rulesChecked: 0 };

function checkRule(ticket, rule) {
  stats.rulesChecked += 1;
  return ruleApplies(ticket, rule);
}

/** Urgency of the ticket under this rule, as a whole number. */
function scoreOf(ticket, rule) {
  return Math.round(rule.score + rule.hourly * ticket.waitHours);
}

/**
 * Decides one ticket. `rules` comes from createRuleSet().
 * Returns { queue, ruleId, score }; a ticket that no rule takes goes to the default queue.
 */
export function routeTicket(ticket, rules) {
  for (const rule of Object.values(rules)) {
    if (checkRule(ticket, rule)) {
      return { queue: rule.queue, ruleId: rule.id, score: scoreOf(ticket, rule) };
    }
  }
  return { queue: DEFAULT_QUEUE, ruleId: null, score: 0 };
}

/**
 * Shows why a ticket is decided the way it is: one { ruleId, failed } for every rule that is checked,
 * in that order. `failed` is the first condition that does not hold, null for the rule that decides.
 */
export function explainTicket(ticket, rules) {
  throw new Error('explainTicket is not implemented');
}

/** Decides many tickets, with the same results as routeTicket. Returns them in the order of the tickets. */
export function routeAll(tickets, rules) {
  throw new Error('routeAll is not implemented');
}
