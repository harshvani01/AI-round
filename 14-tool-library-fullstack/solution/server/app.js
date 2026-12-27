import { listTools } from './catalog.js';
import { HttpError, readJson, sendJson } from './http.js';
import { createLoans } from './loans.js';
import { createWaitlist } from './waitlist.js';

/** The JSON API as a listener for `http.createServer`. `clock()` returns the time in milliseconds. */
export function createApp({ db, clock = Date.now }) {
  const waitlist = createWaitlist({ db, clock });
  const loans = createLoans({ db, clock, waitlist });

  const routes = [
    route('GET', '/api/members', listMembers),
    route('GET', '/api/me', showAccount),
    route('GET', '/api/tools', showTools),
    route('POST', '/api/loans', borrowTool),
    route('POST', '/api/tools/:id/return', returnTool),
    route('POST', '/api/tools/:id/waitlist', joinLine),
    route('DELETE', '/api/tools/:id/waitlist', leaveLine),
  ];

  async function listMembers() {
    return [200, { members: await db.find('members') }];
  }

  async function showAccount({ me }) {
    return [200, { ...me, ...(await loans.eligibility(me.id)) }];
  }

  async function showTools({ me, url }) {
    return [200, { tools: await listTools(db, url.searchParams.get('q') ?? '', me, clock()) }];
  }

  async function borrowTool({ me, body }) {
    const tool = await lookUp('tool', body.toolId);
    const borrower = body.memberId ? await lookUp('member', body.memberId) : me;
    if (borrower.id !== me.id && me.role !== 'volunteer') {
      throw new HttpError(403, 'not-allowed', 'Only volunteers can borrow for someone else');
    }
    const loan = await loans.borrow(tool, borrower);
    return [201, { loan, receipt: `${tool.name} for ${borrower.name}, due back on ${loan.dueDate}` }];
  }

  async function returnTool({ me, id }) {
    const tool = await lookUp('tool', id);
    await loans.giveBack(tool, me);
    return [200, { receipt: `${tool.name} is back, thank you` }];
  }

  async function joinLine({ me, id }) {
    return [200, await waitlist.join(await lookUp('tool', id), me)];
  }

  async function leaveLine({ me, id }) {
    return [200, await waitlist.leave(await lookUp('tool', id), me)];
  }

  async function lookUp(kind, id) {
    const row = await db.get(`${kind}s`, { id });
    if (!row) throw new HttpError(404, `unknown-${kind}`, `There is no ${kind} "${id}"`);
    return row;
  }

  async function answer(request) {
    const url = new URL(request.url, 'http://localhost');
    const found = routes.find(({ method, path }) => method === request.method && path.test(url.pathname));
    if (!found) throw new HttpError(404, 'unknown-address', `There is no ${request.method} ${url.pathname}`);
    const me = await db.get('members', { id: request.headers['x-member-id'] });
    if (!me && found.handler !== listMembers) throw new HttpError(401, 'not-signed-in', 'Choose a member first');
    const [, id] = found.path.exec(url.pathname);
    return found.handler({ me, id, url, body: await readJson(request) });
  }

  return async (request, response) => {
    try {
      sendJson(response, ...(await answer(request)));
    } catch (error) {
      const refusal = error instanceof HttpError ? error : new HttpError(500, 'unexpected', 'The server failed');
      if (refusal !== error) console.error(error);
      sendJson(response, refusal.status, { error: { code: refusal.code, message: refusal.message } });
    }
  };
}

function route(method, path, handler) {
  return { method, path: new RegExp(`^${path.replace(':id', '([\\w-]+)')}$`), handler };
}
