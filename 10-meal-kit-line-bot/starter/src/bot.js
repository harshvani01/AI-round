/**
 * Packs boxes until the line is stuck, whatever the refills bring, and returns how many boxes
 * this call has packed. Of the line it uses nothing but the public API.
 */
export function runShift(line) {
  throw new Error('runShift() is not implemented');
}

/**
 * Plans as many boxes as possible from the items in `view`, without any refills. Returns an array
 * of boxes, { main, side, dessert } slots, in which no slot is used twice.
 */
export function planBoxes(view, target) {
  throw new Error('planBoxes() is not implemented');
}

/** Like runShift, but takes its boxes from planBoxes and plans again after refills. */
export function runPlannedShift(line) {
  throw new Error('runPlannedShift() is not implemented');
}
