import { lineAt, lineFor } from './waitlist.js';

/** The tools whose name or category contains `text`, sorted by name, the way `member` sees them. */
export async function listTools(db, text, member, now) {
  const wanted = text.trim().toLowerCase();
  const tools = (await db.find('tools'))
    .filter((tool) => [tool.name, tool.category].some((field) => field.toLowerCase().includes(wanted)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const toolId = tools.map((tool) => tool.id);
  const loans = await db.find('loans', { toolId, returnedAt: null });
  const holders = await db.find('members', { id: loans.map((loan) => loan.memberId) });
  const waitlist = await db.find('waitlist', { toolId });

  const loanOf = new Map(loans.map((loan) => [loan.toolId, loan]));
  const memberOf = new Map(holders.map((holder) => [holder.id, holder]));
  const rowsOf = Map.groupBy(waitlist, (row) => row.toolId);
  return tools.map((tool) => {
    const loan = loanOf.get(tool.id);
    const line = lineAt(rowsOf.get(tool.id) ?? [], now);
    return describe(tool, loan, memberOf.get(loan?.memberId), line, member);
  });
}

/** Everything it needs is an argument: a query in here would run once per tool. */
function describe(tool, loan, holder, line, member) {
  return {
    id: tool.id,
    name: tool.name,
    category: tool.category,
    status: loan ? 'on-loan' : line.length > 0 ? 'on-hold' : 'available',
    holder: loan ? holder.name : null,
    mine: loan ? holder.id === member.id : false,
    dueDate: loan ? loan.dueDate : null,
    ...lineFor(member.id, line),
  };
}
