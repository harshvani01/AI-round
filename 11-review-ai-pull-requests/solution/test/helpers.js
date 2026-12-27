import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';

/**
 * An app with one workspace, `acme`: ada is an admin, eli an editor, vera a viewer; nina is nobody.
 * Time only moves with `clock.time`, webhook events end up in `events`, log lines in `logged`.
 */
export async function setup() {
  const store = new Store();
  await store.putRole('acme', 'ada', 'admin');
  await store.putRole('acme', 'eli', 'editor');
  await store.putRole('acme', 'vera', 'viewer');

  const events = [];
  const logged = [];
  const clock = { time: 1_000, now: () => clock.time };
  const webhook = { status: 200 };
  const handle = createApp({
    store,
    clock,
    post: async (event) => {
      events.push(event);
      return webhook.status;
    },
    log: {
      error: (error) => logged.push(`error: ${error.message ?? error}`),
      warn: (message) => logged.push(`warn: ${message}`),
    },
  });

  /** call('ada', 'GET', '/workspaces/acme/documents?key=value') resolves to { status, body }. */
  const call = (user, method, url, body) => {
    const [path, search = ''] = url.split('?');
    return handle({ user, method, path, query: Object.fromEntries(new URLSearchParams(search)), body });
  };

  /** Creates a document one tick after the previous one and returns it. */
  const write = async (user, title, extra = {}) => {
    clock.time += 1;
    const { status, body } = await call(user, 'POST', '/workspaces/acme/documents', { title, ...extra });
    if (status !== 201) throw new Error(`could not create "${title}": ${status} ${body.error}`);
    return body;
  };

  return { store, clock, webhook, events, logged, call, write };
}

export const titles = (response) => response.body.items.map((item) => item.title);
