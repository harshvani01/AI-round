// Prints how well the engine agrees with the recorded decisions: npm run parity
// Every mismatch instead of the first ten: node src/cli.js --all
import { loadRecorded, loadRules, loadTickets } from './load.js';
import { parityReport } from './parity.js';

const SAMPLE_SIZE = 10;

function show({ queue, ruleId, score }) {
  return `${queue}, ${ruleId === null ? 'no rule' : `rule ${ruleId}`}, score ${score}`;
}

const { total, matched, mismatches } = parityReport(loadRecorded(), loadTickets(), loadRules());
console.log(`${total} recorded decisions: ${matched} matched, ${mismatches.length} mismatched`);

const shown = process.argv.includes('--all') ? mismatches : mismatches.slice(0, SAMPLE_SIZE);
if (shown.length > 0) console.log(`\n${'ticket'.padEnd(10)}${'recorded'.padEnd(36)}port`);
for (const { ticketId, expected, actual, note } of shown) {
  console.log(`${ticketId.padEnd(10)}${show(expected).padEnd(36)}${show(actual)}${note ? `  (${note})` : ''}`);
}
if (shown.length < mismatches.length) {
  console.log(`... and ${mismatches.length - shown.length} more (node src/cli.js --all)`);
}
