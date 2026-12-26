/** True when the car has no active rental that overlaps [start, end). */
export function isCarAvailable(db, carId, start, end) {
  const clashes = db.rentals.filter((rental) => {
    if (rental.carId !== carId || rental.status !== 'active') return false;
    // Half-open ranges overlap exactly when each one starts before the other ends.
    return rental.startDate < end && start < rental.endDate;
  });
  return clashes.length === 0;
}
