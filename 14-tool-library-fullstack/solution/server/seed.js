const DAY_MS = 24 * 60 * 60 * 1000;

const members = [
  { id: 'rosa', name: 'Rosa Lind', role: 'volunteer' },
  { id: 'okafor', name: 'Ama Okafor', role: 'member' },
  { id: 'ben', name: 'Ben Castro', role: 'member' },
  { id: 'cleo', name: 'Cleo Marsh', role: 'member' },
  { id: 'dev', name: 'Dev Patil', role: 'member' },
];

const tools = [
  { id: 'drill', name: 'Cordless drill', category: 'Power tools' },
  { id: 'saw', name: 'Circular saw', category: 'Power tools' },
  { id: 'sander', name: 'Belt sander', category: 'Power tools' },
  { id: 'clamp', name: '6" bar clamp', category: 'Hand tools' },
  { id: 'stapler', name: 'Heavy-duty stapler', category: 'Hand tools' },
  { id: 'bolts', name: 'Nuts & bolts tray', category: 'Supplies' },
  { id: 'ladder', name: 'Extension ladder', category: 'Access' },
  { id: 'trestle', name: 'Folding trestle <pair>', category: 'Access' },
  { id: 'washer', name: 'Pressure washer', category: 'Garden' },
  { id: 'shears', name: 'Hedge shears', category: 'Garden' },
];

const loans = { drill: 'ben', saw: 'ben', washer: 'ben', stapler: 'cleo' };

/** Fills an empty database with the demo: four tools are out and are due in ten days. */
export async function seedDemo(db) {
  const dueDate = new Date(Date.now() + 10 * DAY_MS).toISOString().slice(0, 10);
  for (const member of members) await db.insert('members', member);
  for (const tool of tools) await db.insert('tools', tool);
  for (const [toolId, memberId] of Object.entries(loans)) {
    await db.insert('loans', { toolId, memberId, dueDate, returnedAt: null });
  }
}
