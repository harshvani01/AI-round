import { HttpError } from './http.js';

const HOLD_MS = 48 * 60 * 60 * 1000;

/**
 * The line for one tool at the time `now`, made from its waitlist rows, oldest first. A hold that
 * has ended takes its member out and starts the next one at the moment it ended, so the result
 * does not depend on when somebody looks.
 */
export function lineAt(rows, now) {
  const line = [...rows];
  while (line.length > 0 && line[0].holdUntil !== null && line[0].holdUntil <= now) {
    const { holdUntil } = line.shift();
    if (line.length > 0) line[0] = { ...line[0], holdUntil: holdUntil + HOLD_MS };
  }
  return line;
}

/** What a member may know about a line: its length and their own place, or null. */
export function lineFor(memberId, line) {
  const index = line.findIndex((row) => row.memberId === memberId);
  return { waiting: line.length, myPosition: index < 0 ? null : index + 1 };
}

/** The waiting lists. A row has a `holdUntil` time while the tool is on hold for its member. */
export function createWaitlist({ db, clock }) {
  /** Stores what `lineAt` says about ended holds and returns the line. Only for exclusive work. */
  async function settle(tool) {
    const rows = await db.find('waitlist', { toolId: tool.id });
    const line = lineAt(rows, clock());
    if (line.length < rows.length) {
      const ended = rows.slice(0, rows.length - line.length);
      await db.remove('waitlist', { id: ended.map((row) => row.id) });
      if (line.length > 0) await db.update('waitlist', { id: line[0].id }, { holdUntil: line[0].holdUntil });
    }
    return line;
  }

  /** Keeps the tool for the first member in line, if there is one. Only for exclusive work. */
  async function startHold(line) {
    if (line.length > 0) await db.update('waitlist', { id: line[0].id }, { holdUntil: clock() + HOLD_MS });
  }

  /** Puts a member at the end of the line. Joining again changes nothing. */
  function join(tool, member) {
    return db.exclusive(async () => {
      const line = await settle(tool);
      if (!line.some((row) => row.memberId === member.id)) {
        const loan = await db.get('loans', { toolId: tool.id, returnedAt: null });
        if (loan?.memberId === member.id) throw new HttpError(409, 'already-yours', `You have it: ${tool.name}`);
        if (!loan && line.length === 0) throw new HttpError(409, 'tool-available', `You can borrow it now: ${tool.name}`);
        line.push(await db.insert('waitlist', { toolId: tool.id, memberId: member.id, holdUntil: null }));
      }
      return lineFor(member.id, line);
    });
  }

  /** Takes a member out of the line. Whoever gives up a hold passes it on. */
  function leave(tool, member) {
    return db.exclusive(async () => {
      const line = await settle(tool);
      const row = line.find(({ memberId }) => memberId === member.id);
      if (row) {
        await db.remove('waitlist', { id: row.id });
        line.splice(line.indexOf(row), 1);
        if (row.holdUntil !== null) await startHold(line);
      }
      return lineFor(member.id, line);
    });
  }

  return { settle, startHold, join, leave };
}
