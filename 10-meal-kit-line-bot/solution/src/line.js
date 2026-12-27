import { findBox } from './finder.js';

/** The three lanes of the line. A box takes exactly one item from each of them. */
export const LANES = ['main', 'side', 'dessert'];

/** Thrown when a line is set up with bad data or is asked for a box that it has to refuse. */
export class LineError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LineError';
  }
}

function assertPositiveInteger(value, name) {
  if (!Number.isInteger(value) || value < 1) {
    throw new LineError(`${name} must be a positive whole number, got ${String(value)}`);
  }
}

/**
 * The packing line of one shift. An item is described by its points.
 *
 * Every lane shows items in `visible` numbered slots, starting at 0, and holds the rest back in a
 * hidden queue. A slot keeps its number for the whole shift: after a box is packed it gets the
 * next item of its own lane, or stays empty (null) once the queue of that lane has run out.
 */
export class Line {
  #target;
  #slots = {};
  #queues = {};
  #packed = 0;

  /**
   * @param {object} options
   * @param {number} options.target Points that every box must have.
   * @param {number} options.visible Number of slots per lane.
   * @param {{main: number[], side: number[], dessert: number[]}} options.lanes The points of
   *   every item, in the order in which the items reach the line.
   */
  constructor({ target, visible, lanes }) {
    assertPositiveInteger(target, 'target');
    assertPositiveInteger(visible, 'visible');
    this.#target = target;
    for (const lane of LANES) {
      const items = lanes?.[lane];
      if (!Array.isArray(items)) throw new LineError(`the ${lane} lane needs an array of items`);
      for (const points of items) assertPositiveInteger(points, `every ${lane} item`);
      this.#slots[lane] = Array.from({ length: visible }, (_, slot) => items[slot] ?? null);
      this.#queues[lane] = items.slice(visible);
    }
  }

  /** Points that every box must have. */
  get target() {
    return this.#target;
  }

  /** Boxes packed so far, which is the score of the shift. */
  get packed() {
    return this.#packed;
  }

  /** What the lanes show now, as new arrays: points per slot, null for an empty slot. */
  view() {
    return Object.fromEntries(LANES.map((lane) => [lane, [...this.#slots[lane]]]));
  }

  /**
   * Packs the items in the slots { main, side, dessert } and refills these slots.
   *
   * Returns the points of the three packed items. Throws a LineError, and leaves the line as it
   * was, if a slot does not exist or is empty, or if the box does not have `target` points.
   */
  pack(box) {
    const items = {};
    for (const lane of LANES) items[lane] = this.#itemAt(lane, box?.[lane]);
    const total = items.main + items.side + items.dessert;
    if (total !== this.#target) {
      throw new LineError(`this box has ${total} points, the target is ${this.#target}`);
    }
    for (const lane of LANES) this.#refill(lane, box[lane]);
    this.#packed++;
    return items;
  }

  /** True when no box can be made from the items that are visible now. */
  isStuck() {
    return findBox(this.view(), this.#target) === null;
  }

  #itemAt(lane, slot) {
    if (slot === undefined) throw new LineError(`the box names no ${lane} slot`);
    const points = Number.isInteger(slot) ? this.#slots[lane][slot] : undefined;
    if (points === undefined) throw new LineError(`the ${lane} lane has no slot ${slot}`);
    if (points === null) throw new LineError(`${lane} slot ${slot} is empty`);
    return points;
  }

  #refill(lane, slot) {
    this.#slots[lane][slot] = this.#queues[lane].shift() ?? null;
  }
}
