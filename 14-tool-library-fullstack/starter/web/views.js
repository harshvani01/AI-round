/** Every function here turns state into a string of HTML and has no other effect. */
import { formatDay } from './dates.js';

/** Who is signed in and how many tools they have. */
export function accountLine({ me }) {
  if (!me) return '';
  const limit = me.canBorrow ? '' : ' You are at your limit: return a tool to borrow another one.';
  return `${me.name} has ${me.activeLoans} of ${me.limit} tools.${limit}`;
}

/** The last receipt or refusal, and the reason when the list could not be loaded. */
export function noticeLine({ message, error }) {
  return [message, error].filter(Boolean).join(' · ');
}

/** The choices of a member picker. */
export function memberOptions(members) {
  return members.map((member) => `<option value="${member.id}">${member.name}</option>`).join('');
}

/** One card per tool. A click on a button runs the store action named in `data-action`. */
export function toolList({ me, tools }) {
  if (!me) return '';
  if (tools.length === 0) return '<li>No tools found</li>';
  return tools.map((tool) => card(tool, me)).join('');
}

function card(tool, me) {
  return `<li>
    <h2>${tool.name}</h2>
    <p>${tool.category} · ${statusText(tool)}</p>
    ${buttons(tool, me).join(' ')}
  </li>`;
}

function statusText(tool) {
  if (tool.status === 'available') return 'Available';
  return `${tool.mine ? 'You have it' : `On loan to ${tool.holder}`} · Due ${formatDay(tool.dueDate)}`;
}

function buttons(tool, me) {
  if (tool.status === 'available') return [button('borrow', 'Borrow', tool)];
  if (tool.mine || me.role === 'volunteer') return [button('giveBack', 'Return', tool)];
  return [];
}

function button(action, label, { id, name }) {
  const attributes = `data-action="${action}" data-tool="${id}" aria-label="${label}: ${name}"`;
  return `<button ${attributes}>${label}</button>`;
}
