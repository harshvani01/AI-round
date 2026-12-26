/** True when the car has no active rental that overlaps [start, end). */
export function isCarAvailable(db, carId, start, end) {
  const clashes = db.rentals.filter((rental) => {
    if (rental.carId !== carId || rental.status !== 'active') return false;
    const startsDuring = start >= rental.startDate && start < rental.endDate;
    const endsDuring = end > rental.startDate && end <= rental.endDate;
    return startsDuring || endsDuring;
  });
  return clashes.length === 0;
}
