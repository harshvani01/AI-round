import { Documents } from './documents.js';
import { badRequest, HttpError } from './errors.js';
import { Members } from './members.js';
import { Notifier } from './notifier.js';
import { createRouter } from './router.js';
import { VersionConflict } from './store.js';

const ok = (body) => ({ status: 200, body });
const created = (body) => ({ status: 201, body });
const noContent = () => ({ status: 204, body: null });

/**
 * Builds the API. The result is a plain function, the HTTP server around it lives in another repo:
 * `handle({ method, path, query, user, body })` resolves to `{ status, body }` and never rejects.
 * `user` is the id of the signed-in user, or undefined.
 */
export function createApp({ store, post, clock = Date, log = console }) {
  const members = new Members(store);
  const notifier = new Notifier(post);
  const documents = new Documents({ store, members, notifier, clock, log });

  const match = createRouter([
    ['GET', '/workspaces/:workspace/documents', async ({ user, params, query }) =>
      ok(await documents.list(user, params.workspace, query))],
    ['POST', '/workspaces/:workspace/documents', async ({ user, params, body }) =>
      created(await documents.create(user, params.workspace, body))],
    ['POST', '/workspaces/:workspace/import', async ({ user, params, body }) =>
      created(await documents.importMany(user, params.workspace, body))],
    ['PUT', '/workspaces/:workspace/members/:member', async ({ user, params, body }) => {
      await members.setRole(user, params.workspace, params.member, body.role);
      return noContent();
    }],
    ['DELETE', '/workspaces/:workspace/members/:member', async ({ user, params }) => {
      await members.remove(user, params.workspace, params.member);
      return noContent();
    }],
    ['GET', '/documents/:id', async ({ user, params }) => ok(await documents.get(user, params.id))],
    ['PATCH', '/documents/:id', async ({ user, params, body }) =>
      ok(await documents.update(user, params.id, body))],
    ['POST', '/documents/:id/archive', async ({ user, params }) =>
      ok(await documents.archive(user, params.id))],
  ]);

  return async function handle({ method, path, query = {}, user, body = {} }) {
    if (!user) return { status: 401, body: { error: 'sign in first' } };
    try {
      if (typeof body !== 'object' || body === null) throw badRequest('the body must be a JSON object');
      const { handler, params } = match(method, path);
      return await handler({ user, params, query, body });
    } catch (error) {
      if (error instanceof HttpError) return { status: error.status, body: { error: error.message } };
      if (error instanceof VersionConflict) return { status: 409, body: { error: error.message } };
      log.error(error);
      return { status: 500, body: { error: 'something went wrong on our side' } };
    }
  };
}
