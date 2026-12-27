import { readFileSync } from 'node:fs';
import { CONDITION_NAMES } from './conditions.js';

function readJson(name) {
  return JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
}

function validateRule(rule) {
  for (const name of Object.keys(rule.when)) {
    if (!CONDITION_NAMES.includes(name)) throw new Error(`rule ${rule.id} has an unknown condition: ${name}`);
  }
  if (rule.percent !== undefined && !(rule.percent >= 0 && rule.percent <= 100)) {
    throw new Error(`rule ${rule.id} needs a percent between 0 and 100, got ${rule.percent}`);
  }
}

/**
 * Turns the list from the rules file into the rule set that the engine works with: a Map from rule id
 * to rule, in the order of the list (a plain object would sort ids that look like numbers).
 * Throws if two rules have the same id or if a rule has a typo in its conditions.
 */
export function createRuleSet(list) {
  const rules = new Map();
  for (const rule of list) {
    validateRule(rule);
    if (rules.has(rule.id)) throw new Error(`rule ${rule.id} is defined twice`);
    rules.set(rule.id, rule);
  }
  return rules;
}

/** The rules of the old service, see docs/wiki-ticket-routing.md for the fields. */
export function loadRules() {
  return createRuleSet(readJson('rules.json'));
}

/** All tickets of the export. */
export function loadTickets() {
  return readJson('tickets.json');
}

/** What the old service decided for some of the tickets: [{ ticketId, queue, ruleId, score }]. */
export function loadRecorded() {
  return readJson('recorded.json');
}
