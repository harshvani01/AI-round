/** Every function here turns state into a string of HTML and has no other effect. */
import { formatDay } from './dates.js';

/** Who is signed in and how many tools they have. */
export function accountLine({ me }) {
  if (!me) return '';
  const limit = me.canBorrow ? '' : ' You are at your limit: return a tool to borrow another one.';
  return `${escapeHtml(me.name)} has ${me.activeLoans} of ${me.limit} tools.${limit}`;
}

/** The last receipt or refusal, and the reason when the list could not be loaded. */
export function noticeLine({ message, error }) {
  return escapeHtml([message, error].filter(Boolean).join(' · '));
}

/** The choices of a member picker. */
export function memberOptions(members) {
  return members.map((member) => `<option value="${member.id}">${escapeHtml(member.name)}</option>`).join('');
}

/** One card per tool. A click on a button runs the store action named in `data-action`. */
export function toolList({ me, tools }) {
  if (!me) return '';
  if (tools.length === 0) return '<li>No tools found</li>';
  return tools.map((tool) => card(tool, me)).join('');
}

function card(tool, me) {
  return `<li>
    <h2>${escapeHtml(tool.name)}</h2>
    <p>${escapeHtml(tool.category)} · ${statusText(tool)}</p>
    ${lineText(tool)}
    ${buttons(tool, me).join(' ')}
  </li>`;
}

function statusText(tool) {
  if (tool.status === 'available') return 'Available';
  if (tool.status === 'on-hold') return tool.myPosition === 1 ? 'On hold for you' : 'On hold for another member';
  return `${tool.mine ? 'You have it' : `On loan to ${escapeHtml(tool.holder)}`} · Due ${formatDay(tool.dueDate)}`;
}

function lineText({ waiting, myPosition }) {
  if (waiting === 0) return '';
  return `<p>Waiting: ${waiting}${myPosition ? ` · You are number ${myPosition} in line` : ''}</p>`;
}

function buttons(tool, me) {
  const { status, mine, myPosition } = tool;
  const atDesk = me.role === 'volunteer';
  const mayBorrow = status === 'available' || (status === 'on-hold' && (myPosition === 1 || atDesk));
  const list = [];
  if (mayBorrow) list.push(button('borrow', 'Borrow', tool));
  if (status === 'on-loan' && (mine || atDesk)) list.push(button('giveBack', 'Return', tool));
  if (myPosition) list.push(button('leave', 'Leave the line', tool));
  else if (status !== 'available' && !mine) list.push(button('join', 'Join the line', tool));
  return list;
}

function button(action, label, { id, name }) {
  const attributes = `data-action="${action}" data-tool="${id}" aria-label="${label}: ${escapeHtml(name)}"`;
  return `<button ${attributes}>${label}</button>`;
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** HTML that shows exactly this text, between tags and inside quoted attributes. */
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => ENTITIES[character]);
}
