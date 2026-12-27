/** The tools whose name or category contains `text`, sorted by name, the way `member` sees them. */
export async function listTools(db, text, member) {
  const wanted = text.trim().toLowerCase();
  const tools = (await db.find('tools'))
    .filter((tool) => [tool.name, tool.category].some((field) => field.toLowerCase().includes(wanted)))
    .sort((a, b) => a.name.localeCompare(b.name));

  const list = [];
  for (const tool of tools) list.push(await describe(db, tool, member));
  return list;
}

async function describe(db, tool, member) {
  const loan = await db.get('loans', { toolId: tool.id, returnedAt: null });
  const holder = loan && (await db.get('members', { id: loan.memberId }));
  return {
    id: tool.id,
    name: tool.name,
    category: tool.category,
    status: loan ? 'on-loan' : 'available',
    holder: loan ? holder.name : null,
    mine: loan ? holder.id === member.id : false,
    dueDate: loan ? loan.dueDate : null,
  };
}
