const STYLE = { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' };

/** Writes a calendar day from the API the way the cards show it: '2026-03-14' becomes 'Sat, Mar 14'. */
export function formatDay(day) {
  return new Date(day).toLocaleDateString('en-US', STYLE);
}
