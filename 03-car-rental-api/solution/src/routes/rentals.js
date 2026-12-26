import { Router } from 'express';
import { isValidDay } from '../dates.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { isCarAvailable } from '../services/availability.js';
import { lateFee, quote } from '../services/pricing.js';

const STATUSES = ['active', 'returned'];

export function rentalsRouter(db) {
  const router = Router();

  router.post('/rentals', (req, res) => {
    const { carId, customerId, startDate, endDate } = req.body ?? {};
    if (typeof carId !== 'string' || typeof customerId !== 'string') {
      throw badRequest('carId and customerId are required');
    }
    if (!isValidDay(startDate) || !isValidDay(endDate)) {
      throw badRequest('startDate and endDate must be dates written as YYYY-MM-DD');
    }
    if (endDate <= startDate) throw badRequest('endDate must be after startDate');

    const car = db.cars.get(carId);
    if (!car) throw notFound(`Car ${carId} not found`);
    if (!db.customers.get(customerId)) throw notFound(`Customer ${customerId} not found`);
    if (!isCarAvailable(db, carId, startDate, endDate)) {
      throw conflict('car_unavailable', `${carId} is not free from ${startDate} to ${endDate}`);
    }

    const rental = db.rentals.insert({
      id: db.nextRentalId(),
      carId,
      customerId,
      startDate,
      endDate,
      dailyRateCents: car.dailyRateCents,
      totalPriceCents: quote(car, startDate, endDate),
      status: 'active',
    });
    res.status(201).json(rental);
  });

  router.post('/rentals/:id/return', (req, res) => {
    const rental = db.rentals.get(req.params.id);
    if (!rental) throw notFound(`Rental ${req.params.id} not found`);

    const { returnedOn } = req.body ?? {};
    if (!isValidDay(returnedOn) || returnedOn < rental.startDate) {
      throw badRequest('returnedOn must be a YYYY-MM-DD date on or after the start date');
    }
    if (rental.status === 'returned') {
      throw conflict('already_returned', `Rental ${rental.id} has already been returned`);
    }

    const fee = lateFee(rental, returnedOn);
    const returned = {
      ...rental,
      status: 'returned',
      returnedOn,
      lateFeeCents: fee,
      totalChargedCents: rental.totalPriceCents + fee,
    };
    db.rentals.update(returned);
    res.json(returned);
  });

  router.get('/customers/:id/rentals', (req, res) => {
    const { status } = req.query;
    if (status !== undefined && !STATUSES.includes(status)) {
      throw badRequest(`status must be one of: ${STATUSES.join(', ')}`);
    }
    if (!db.customers.get(req.params.id)) throw notFound(`Customer ${req.params.id} not found`);

    const rentals = db.rentals
      .filter((rental) => rental.customerId === req.params.id)
      .filter((rental) => !status || rental.status === status)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    res.json(rentals);
  });

  return router;
}
