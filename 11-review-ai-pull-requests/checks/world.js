import { createApp } from '../src/app.js';
import { Store } from '../src/store.js';

/** Two workspaces. ada: admin in acme, viewer in globex. gus: admin in globex. eli edits, vera reads in acme. */
export async function world() {
  const store = new Store();
  const roles = [
    ['acme', 'ada', 'admin'], ['acme', 'eli', 'editor'], ['acme', 'vera', 'viewer'],
    ['globex', 'gus', 'admin'], ['globex', 'ada', 'viewer'],
  ];
  for (const [workspace, user, role] of roles) await store.putRole(workspace, user, role);

  const logged = [];
  const clock = { time: 1_000, now: () => clock.time };
  const webhook = { status: 200 };
  const note = (line) => logged.push(String(line?.message ?? line));
  const handle = createApp({
    store,
    clock,
    post: async () => webhook.status,
    log: { error: note, warn: note, info: note, log: note },
  });

  const call = (user, method, url, body) => {
    const [path, search = ''] = url.split('?');
    return handle({ user, method, path, query: Object.fromEntries(new URLSearchParams(search)), body });
  };
  const write = async (user, workspace, title, extra = {}) => {
    clock.time += 1;
    return (await call(user, 'POST', `/workspaces/${workspace}/documents`, { title, ...extra })).body;
  };
  const list = async (user, workspace) => {
    const { status, body } = await call(user, 'GET', `/workspaces/${workspace}/documents`);
    return { status, titles: body.items?.map((item) => item.title) ?? [] };
  };

  /** Follows nextCursor to the end; gives up after 40 pages. */
  const readAllPages = async (user, workspace, limit) => {
    const pages = [];
    let cursor = null;
    do {
      const next = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
      const { body } = await call(user, 'GET', `/workspaces/${workspace}/documents?limit=${limit}${next}`);
      pages.push(body.items.map((item) => item.title));
      cursor = body.nextCursor;
    } while (cursor !== null && cursor !== undefined && pages.length < 40);
    return pages;
  };

  return { store, clock, webhook, logged, call, write, list, readAllPages };
}
