/** The row changed since the writer read it. */
export class VersionConflict extends Error {
  constructor(id, sent, current) {
    super(`document ${id} is at version ${current}, you sent version ${sent}`);
    this.name = 'VersionConflict';
  }
}

/**
 * In-memory stand-in for the database. Every method is one query: it is async, it is counted in
 * `queries`, and it returns copies, so nobody holds a live row.
 */
export class Store {
  #documents = new Map();
  #roles = new Map();
  #nextId = 1;
  queries = 0;

  async insertDocument(fields) {
    this.queries += 1;
    const row = { ...fields, id: `d${this.#nextId++}`, version: 1 };
    this.#documents.set(row.id, row);
    return { ...row };
  }

  async getDocument(id) {
    this.queries += 1;
    const row = this.#documents.get(id);
    return row ? { ...row } : null;
  }

  async documentsIn(workspaceId) {
    this.queries += 1;
    const rows = [...this.#documents.values()].filter((row) => row.workspaceId === workspaceId);
    return rows.map((row) => ({ ...row }));
  }

  /** Writes only if the row is still at version `sent`; otherwise throws VersionConflict. */
  async updateDocument(id, sent, changes) {
    this.queries += 1;
    const row = this.#documents.get(id);
    if (row.version !== sent) throw new VersionConflict(id, sent, row.version);
    const next = { ...row, ...changes, version: row.version + 1 };
    this.#documents.set(id, next);
    return { ...next };
  }

  /** The role of a user in one workspace, or null for people who are not members. */
  async getRole(workspaceId, userId) {
    this.queries += 1;
    return this.#roles.get(`${workspaceId}/${userId}`) ?? null;
  }

  async putRole(workspaceId, userId, role) {
    this.queries += 1;
    this.#roles.set(`${workspaceId}/${userId}`, role);
  }

  async deleteRole(workspaceId, userId) {
    this.queries += 1;
    this.#roles.delete(`${workspaceId}/${userId}`);
  }
}
