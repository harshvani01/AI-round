import { HttpError } from './http.js';

const LIMIT = 3;
const LOAN_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The lending rules: who may borrow, for how long, and who may bring a tool back. */
export function createLoans({ db, clock, waitlist }) {
  const eligibilityOf = new Map();

  /**
   * How many tools a member has and whether one more is allowed. The page asks for this on every
   * keystroke, so the answer is kept until the loans of the member change.
   */
  function eligibility(memberId) {
    if (!eligibilityOf.has(memberId)) eligibilityOf.set(memberId, countLoans(memberId));
    return eligibilityOf.get(memberId);
  }

  async function countLoans(memberId) {
    const open = await db.find('loans', { memberId, returnedAt: null });
    return { activeLoans: open.length, limit: LIMIT, canBorrow: open.length < LIMIT };
  }

  function openLoan(tool) {
    return db.get('loans', { toolId: tool.id, returnedAt: null });
  }

  /** Lends a free tool to a member and returns the loan. */
  function borrow(tool, member) {
    return db.exclusive(async () => {
      if (await openLoan(tool)) throw new HttpError(409, 'on-loan', `${tool.name} is on loan`);
      const [first] = await waitlist.settle(tool);
      if (first && first.memberId !== member.id) throw new HttpError(409, 'on-hold', `${tool.name} is on hold`);
      const { canBorrow } = await eligibility(member.id);
      if (!canBorrow) throw new HttpError(409, 'limit-reached', `${member.name} already has ${LIMIT} tools`);
      const dueDate = new Date(clock() + LOAN_DAYS * DAY_MS).toISOString().slice(0, 10);
      const loan = await db.insert('loans', { toolId: tool.id, memberId: member.id, dueDate, returnedAt: null });
      eligibilityOf.delete(member.id);
      if (first) await db.remove('waitlist', { id: first.id });
      return loan;
    });
  }

  /** Ends the loan of a tool. `by` brings it back: the borrower, or a volunteer for them. */
  function giveBack(tool, by) {
    return db.exclusive(async () => {
      const loan = await openLoan(tool);
      if (!loan) throw new HttpError(409, 'not-on-loan', `${tool.name} is not on loan`);
      if (loan.memberId !== by.id && by.role !== 'volunteer') {
        throw new HttpError(403, 'not-allowed', 'Only the borrower or a volunteer can return a tool');
      }
      await db.update('loans', { id: loan.id }, { returnedAt: clock() });
      eligibilityOf.delete(loan.memberId);
      await waitlist.startHold(await waitlist.settle(tool));
    });
  }

  return { eligibility, borrow, giveBack };
}
