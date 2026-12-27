import { Documents } from './documents.js';
import { badRequest, HttpError, notFound } from './errors.js';
import { Members } from './members.js';
import { Notifier } from './notifier.js';
import { VersionConflict } from './store.js';

const ok = (body) => ({ status: 200, body });
const created = (body) => ({ status: 201, body });
const noContent = () => ({ status: 204, body: null });
const methodNotAllowed = (method, path) => new HttpError(405, `${method} is not supported on ${path}`);

/**
 * Builds the API. The result is a plain function, the HTTP server around it lives in another repo:
 * `handle({ method, path, query, user, body })` resolves to `{ status, body }` and never rejects.
 * `user` is the id of the signed-in user, or undefined.
 */
export function createApp({ store, post, clock = Date, log = console }) {
  const members = new Members(store);
  const notifier = new Notifier(post);
  const documents = new Documents({ store, members, notifier, clock });

  async function route({ method, path, user, body = {} }) {
    if (typeof body !== 'object' || body === null) throw badRequest('the body must be a JSON object');
    const parts = path.split('/').filter(Boolean);

    if (parts[0] === 'workspaces' && parts[2] === 'documents' && parts.length === 3) {
      if (method === 'GET') return ok(await documents.list(user, parts[1]));
      if (method === 'POST') return created(await documents.create(user, parts[1], body));
      throw methodNotAllowed(method, path);
    }

    if (parts[0] === 'workspaces' && parts[2] === 'import' && parts.length === 3) {
      if (method === 'POST') return created(await documents.importMany(user, parts[1], body));
      throw methodNotAllowed(method, path);
    }

    if (parts[0] === 'workspaces' && parts[2] === 'members' && parts.length === 4) {
      if (method === 'PUT') {
        await members.setRole(user, parts[1], parts[3], body.role);
        return noContent();
      }
      if (method === 'DELETE') {
        await members.remove(user, parts[1], parts[3]);
        return noContent();
      }
      throw methodNotAllowed(method, path);
    }

    if (parts[0] === 'documents' && parts.length === 2) {
      if (method === 'GET') return ok(await documents.get(user, parts[1]));
      if (method === 'PATCH') return ok(await documents.update(user, parts[1], body));
      throw methodNotAllowed(method, path);
    }

    if (parts[0] === 'documents' && parts[2] === 'archive' && parts.length === 3) {
      if (method === 'POST') return ok(await documents.archive(user, parts[1]));
      throw methodNotAllowed(method, path);
    }

    throw notFound(`no route for ${path}`);
  }

  return async function handle(request) {
    if (!request.user) return { status: 401, body: { error: 'sign in first' } };
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof HttpError) return { status: error.status, body: { error: error.message } };
      if (error instanceof VersionConflict) return { status: 409, body: { error: error.message } };
      log.error(error);
      return { status: 500, body: { error: 'something went wrong on our side' } };
    }
  };
}
