/**
 * In-memory tables behind an asynchronous API. They stand in for a database across the network:
 * every call of find, get, insert, update or remove is one query, and `queries` counts them.
 */
export class Database {
  queries = 0;
  #tables = { members: [], tools: [], loans: [], waitlist: [] };
  #nextId = 1;
  #lastExclusive = Promise.resolve();

  /**
   * Copies of the rows that match every field of `where`, oldest first. A list matches any of its
   * values: `find('loans', { toolId: ['drill', 'saw'] })` reads the loans of both in one query.
   */
  find(table, where = {}) {
    return this.#query(table, (rows) => rows.filter(matcher(where)).map((row) => ({ ...row })));
  }

  /** The first row that matches, or null. */
  async get(table, where) {
    const rows = await this.find(table, where);
    return rows[0] ?? null;
  }

  /** Stores a row, with a new `id` unless it brings one, and returns a copy. */
  insert(table, row) {
    return this.#query(table, (rows) => {
      const stored = { id: `${table}-${this.#nextId++}`, ...row };
      rows.push(stored);
      return { ...stored };
    });
  }

  /** Sets the fields of `changes` on every row that matches. */
  update(table, where, changes) {
    return this.#query(table, (rows) => {
      for (const row of rows.filter(matcher(where))) Object.assign(row, changes);
    });
  }

  /** Deletes every row that matches. */
  remove(table, where) {
    return this.#query(table, (rows) => {
      const matches = matcher(where);
      this.#tables[table] = rows.filter((row) => !matches(row));
    });
  }

  /**
   * Runs `work` once all earlier exclusive work has finished: for writes that depend on a read.
   * Do not call it inside `work`, the inner call would wait for the outer one forever.
   */
  exclusive(work) {
    const result = this.#lastExclusive.then(work);
    this.#lastExclusive = result.catch(() => {});
    return result;
  }

  async #query(table, run) {
    this.queries++;
    await new Promise((resolve) => setImmediate(resolve)); // the round trip: other requests get a turn
    return run(this.#tables[table]);
  }
}

function matcher(where) {
  const fields = Object.entries(where);
  return (row) =>
    fields.every(([name, wanted]) => (Array.isArray(wanted) ? wanted.includes(row[name]) : row[name] === wanted));
}
