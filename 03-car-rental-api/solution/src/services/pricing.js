import { daysBetween } from '../dates.js';

const DISCOUNT_THRESHOLD_DAYS = 7;
const DISCOUNT_PERCENT = 10;
const LATE_FEE_PERCENT = 150;

/** Rental price in cents; rentals of a week or longer get 10% off. */
export function quote(car, startDate, endDate) {
  const days = daysBetween(startDate, endDate);
  const subtotal = car.dailyRateCents * days;
  if (days >= DISCOUNT_THRESHOLD_DAYS) {
    return Math.round((subtotal * (100 - DISCOUNT_PERCENT)) / 100);
  }
  return subtotal;
}

/** Late fee in cents: 150% of the booked daily rate for each day past the agreed end date. */
export function lateFee(rental, returnedOn) {
  const lateDays = Math.max(0, daysBetween(rental.endDate, returnedOn));
  return Math.round((rental.dailyRateCents * LATE_FEE_PERCENT * lateDays) / 100);
}
