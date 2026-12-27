import { HttpError, notFound } from './errors.js';

const split = (path) => path.split('/').filter(Boolean);
const isParam = (part) => part.startsWith(':');

/**
 * Builds a lookup from `[method, pattern, handler]` rows. A pattern part that starts with ":" matches
 * any single part of the path and is returned in `params`.
 */
export function createRouter(rows) {
  const routes = rows.map(([method, pattern, handler]) => ({ method, pattern: split(pattern), handler }));

  return function match(method, path) {
    const parts = split(path);
    const fitting = routes.filter(
      ({ pattern }) => pattern.length === parts.length && pattern.every((part, i) => isParam(part) || part === parts[i]),
    );
    if (fitting.length === 0) throw notFound(`no route for ${path}`);
    const route = fitting.find((candidate) => candidate.method === method);
    if (!route) throw new HttpError(405, `${method} is not supported on ${path}`);

    const params = {};
    route.pattern.forEach((part, i) => {
      if (isParam(part)) params[part.slice(1)] = parts[i];
    });
    return { handler: route.handler, params };
  };
}
