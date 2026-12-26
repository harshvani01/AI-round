const SEED_CARS = [
  ['car-01', 'Toyota', 'Yaris', 'compact', 5, 3500],
  ['car-02', 'Honda', 'Fit', 'compact', 5, 3800],
  ['car-03', 'Volkswagen', 'Golf', 'compact', 5, 4200],
  ['car-04', 'Toyota', 'Camry', 'sedan', 5, 5000],
  ['car-05', 'Honda', 'Accord', 'sedan', 5, 5500],
  ['car-06', 'Mazda', 'CX-5', 'suv', 5, 6500],
  ['car-07', 'Ford', 'Explorer', 'suv', 7, 8500],
  ['car-08', 'Hyundai', 'Santa Fe', 'suv', 7, 8000],
  ['car-09', 'Kia', 'Carnival', 'minivan', 8, 9000],
  ['car-10', 'Chrysler', 'Pacifica', 'minivan', 7, 9500],
  ['car-11', 'Ford', 'Transit', 'van', 12, 11000],
  ['car-12', 'Mercedes-Benz', 'Sprinter', 'van', 14, 14000],
  ['car-13', 'Mazda', 'MX-5', 'convertible', 2, 7500],
].map(([id, make, model, category, seats, dailyRateCents]) => {
  return { id, make, model, category, seats, dailyRateCents };
});

const SEED_CUSTOMERS = [
  { id: 'cust-1', name: 'Ana Silva' },
  { id: 'cust-2', name: 'Ben Okafor' },
  { id: 'cust-3', name: 'Chloe Tan' },
];

/** A tiny in-memory table keyed by id. */
function createCollection(seed = []) {
  const copy = (row) => structuredClone(row);
  const rows = new Map(seed.map((row) => [row.id, copy(row)]));

  return {
    all: () => [...rows.values()].map(copy),
    get: (id) => (rows.has(id) ? copy(rows.get(id)) : null),
    filter: (predicate) => [...rows.values()].filter(predicate).map(copy),
    insert(row) {
      rows.set(row.id, copy(row));
      return copy(row);
    },
    update(row) {
      if (!rows.has(row.id)) throw new Error(`Cannot update unknown row ${row.id}`);
      rows.set(row.id, copy(row));
      return copy(row);
    },
  };
}

/** A fresh in-memory database; every call starts again from the seed data. */
export function createDb() {
  let lastRentalNumber = 0;
  return {
    cars: createCollection(SEED_CARS),
    customers: createCollection(SEED_CUSTOMERS),
    rentals: createCollection(),
    nextRentalId: () => `rental-${(lastRentalNumber += 1)}`,
  };
}
