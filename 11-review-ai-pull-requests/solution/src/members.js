import { badRequest, forbidden } from './errors.js';

/** From least to most powerful. */
export const ROLES = ['viewer', 'editor', 'admin'];

/** Who may do what in a workspace. */
export class Members {
  #store;

  constructor(store) {
    this.#store = store;
  }

  /** The user's role in this workspace, or null for people who are not members. */
  async roleOf(workspaceId, userId) {
    return this.#store.getRole(workspaceId, userId);
  }

  /** Resolves to the user's role, or throws a 403 if it is lower than `minimum`. */
  async require(workspaceId, userId, minimum) {
    const role = await this.roleOf(workspaceId, userId);
    if (ROLES.indexOf(role) < ROLES.indexOf(minimum)) {
      throw forbidden(`this needs the ${minimum} role in workspace ${workspaceId}`);
    }
    return role;
  }

  async setRole(actorId, workspaceId, userId, role) {
    await this.require(workspaceId, actorId, 'admin');
    if (!ROLES.includes(role)) throw badRequest(`unknown role: ${role}`);
    await this.#store.putRole(workspaceId, userId, role);
  }

  async remove(actorId, workspaceId, userId) {
    await this.require(workspaceId, actorId, 'admin');
    await this.#store.deleteRole(workspaceId, userId);
  }
}
