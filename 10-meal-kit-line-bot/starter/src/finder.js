/** The items of a lane as [points, slot] pairs, lightest first. Empty slots are left out. */
function lightestFirst(slots) {
  return slots
    .map((points, slot) => [points, slot])
    .filter(([points]) => points !== null)
    .sort();
}

/** Finds a side and a dessert that have `points` together. Both lists start with the lightest. */
function findPair(sides, desserts, points) {
  let low = 0;
  let high = desserts.length - 1;
  while (low < sides.length && high >= 0) {
    const sum = sides[low][0] + desserts[high][0];
    if (sum === points) return { side: sides[low][1], dessert: desserts[high][1] };
    if (sum < points) low++;
    else high--;
  }
  return null;
}

/**
 * Finds one box in a view of the line: the slots { main, side, dessert } of three items that have
 * exactly `target` points together. Returns null if the view holds no such box.
 */
export function findBox(view, target) {
  const sides = lightestFirst(view.side);
  const desserts = lightestFirst(view.dessert);
  const mains = view.main.filter((points) => points !== null);
  for (const [main, points] of mains.entries()) {
    const pair = findPair(sides, desserts, target - points);
    if (pair) return { main, ...pair };
  }
  return null;
}
