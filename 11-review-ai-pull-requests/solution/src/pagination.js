import { badRequest } from './errors.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/** Newest first. The id breaks ties, so no two rows are equal and a cursor always points between two rows. */
function newestFirst(a, b) {
  if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * One page of `rows`, newest first. `limit` and `cursor` come straight from the query string.
 * Returns { page, nextCursor }; `nextCursor` is null on the last page.
 */
export function paginate(rows, { limit, cursor }) {
  const size = parseLimit(limit);
  const sorted = rows.toSorted(newestFirst);
  const last = cursor === undefined ? null : decodeCursor(cursor);
  const rest = last ? sorted.filter((row) => newestFirst(row, last) > 0) : sorted;
  const page = rest.slice(0, size);
  return { page, nextCursor: rest.length > size ? encodeCursor(page.at(-1)) : null };
}

function parseLimit(raw) {
  if (raw === undefined) return DEFAULT_LIMIT;
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw badRequest(`limit must be a whole number from 1 to ${MAX_LIMIT}`);
  }
  return limit;
}

/** The cursor is the sort key of the last row on the page. Callers treat it as an opaque string. */
function encodeCursor({ updatedAt, id }) {
  return Buffer.from(JSON.stringify([updatedAt, id])).toString('base64url');
}

function decodeCursor(raw) {
  try {
    const [updatedAt, id] = JSON.parse(Buffer.from(raw, 'base64url').toString());
    if (Number.isFinite(updatedAt) && typeof id === 'string') return { updatedAt, id };
  } catch {
    // Not one of ours: answered below.
  }
  throw badRequest('unknown cursor');
}
