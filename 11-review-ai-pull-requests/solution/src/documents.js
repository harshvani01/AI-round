import { badRequest, notFound } from './errors.js';
import { paginate } from './pagination.js';

const MAX_IMPORT = 500;

export class Documents {
  #store;
  #members;
  #notifier;
  #clock;
  #log;

  constructor({ store, members, notifier, clock, log }) {
    this.#store = store;
    this.#members = members;
    this.#notifier = notifier;
    this.#clock = clock;
    this.#log = log;
  }

  /**
   * One page of what the user may see in a workspace, most recently updated first. Send `nextCursor`
   * back as `cursor` to get the next page; it is null on the last page.
   */
  async list(userId, workspaceId, { limit, cursor } = {}) {
    const role = await this.#members.require(workspaceId, userId, 'viewer');
    const rows = await this.#store.documentsIn(workspaceId);
    const visible = rows.filter((row) => !row.archived && canSee(role, userId, row));
    const { page, nextCursor } = paginate(visible, { limit, cursor });
    return { items: page.map(toSummary), nextCursor };
  }

  /** One document. People who may not see it get the same 404 as for a document that does not exist. */
  async get(userId, id) {
    const row = await this.#store.getDocument(id);
    const role = row && (await this.#members.roleOf(row.workspaceId, userId));
    if (!row || !canSee(role, userId, row)) throw notFound(`no document ${id}`);
    return row;
  }

  async create(userId, workspaceId, { title, body = '', private: isPrivate = false }) {
    await this.#members.require(workspaceId, userId, 'editor');
    const row = await this.#store.insertDocument({
      workspaceId,
      ownerId: userId,
      title: cleanTitle(title),
      body,
      private: isPrivate,
      archived: false,
      updatedAt: this.#clock.now(),
    });
    await this.#notify({ type: 'document.created', workspaceId, documentId: row.id });
    return row;
  }

  /** Creates many documents in one go: one timestamp and one event for the whole batch. */
  async importMany(userId, workspaceId, { documents }) {
    await this.#members.require(workspaceId, userId, 'editor');
    if (!Array.isArray(documents) || documents.length === 0 || documents.length > MAX_IMPORT) {
      throw badRequest(`send between 1 and ${MAX_IMPORT} documents`);
    }
    const updatedAt = this.#clock.now();
    const drafts = documents.map((draft) => ({ title: cleanTitle(draft?.title), body: draft.body ?? '' }));
    const ids = [];
    for (const draft of drafts) {
      const fields = { ...draft, workspaceId, ownerId: userId, private: false, archived: false, updatedAt };
      ids.push((await this.#store.insertDocument(fields)).id);
    }
    await this.#notify({ type: 'documents.imported', workspaceId, count: ids.length });
    return { ids };
  }

  /** Saves an edit. `version` is the version the editor started from; a stale one is a 409. */
  async update(userId, id, { title, body, version }) {
    const row = await this.get(userId, id);
    await this.#members.require(row.workspaceId, userId, 'editor');
    if (!Number.isInteger(version)) throw badRequest('version is required');
    const changes = { updatedAt: this.#clock.now() };
    if (title !== undefined) changes.title = cleanTitle(title);
    if (body !== undefined) changes.body = body;
    const saved = await this.#store.updateDocument(id, version, changes);
    await this.#notify({ type: 'document.updated', workspaceId: saved.workspaceId, documentId: id });
    return saved;
  }

  /** Hides a document from lists. It can still be opened by its id. */
  async archive(userId, id) {
    const row = await this.get(userId, id);
    await this.#members.require(row.workspaceId, userId, 'editor');
    const saved = await this.#store.updateDocument(id, row.version, { archived: true });
    await this.#notify({ type: 'document.archived', workspaceId: saved.workspaceId, documentId: id });
    return saved;
  }

  /** Runs after the data is saved, so a webhook problem is logged and never changes the answer. */
  async #notify(event) {
    try {
      await this.#notifier.sendWithRetry(event);
    } catch (error) {
      this.#log.warn(`could not notify: ${error.message}`);
    }
  }
}

/** Private documents are visible to their owner and to the admins of the workspace. */
function canSee(role, userId, row) {
  if (role === null) return false;
  return !row.private || row.ownerId === userId || role === 'admin';
}

function cleanTitle(title) {
  const clean = typeof title === 'string' ? title.trim() : '';
  if (clean === '') throw badRequest('title is required');
  return clean;
}

function toSummary({ id, title, ownerId, updatedAt, version }) {
  return { id, title, ownerId, updatedAt, version };
}
