import { createApi } from './api.js';
import { createStore } from './store.js';
import { accountLine, memberOptions, noticeLine, toolList } from './views.js';

const element = (id) => document.getElementById(id);
const api = createApi({ fetch });
const store = createStore(api);

store.subscribe((state) => {
  element('desk').hidden = state.me?.role !== 'volunteer';
  element('borrower').value = state.borrowerId;
  element('account').innerHTML = accountLine(state);
  element('notice').innerHTML = noticeLine(state);
  element('tools').innerHTML = toolList(state);
});

element('me').addEventListener('change', (event) => store.signIn(event.target.value));
element('borrower').addEventListener('change', (event) => store.borrowFor(event.target.value));
element('search').addEventListener('input', (event) => store.search(event.target.value));
element('tools').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button) store[button.dataset.action](button.dataset.tool);
});

const { members } = await api.members();
element('me').innerHTML = memberOptions(members);
element('borrower').innerHTML = memberOptions(members);
await store.signIn(members[0].id);
