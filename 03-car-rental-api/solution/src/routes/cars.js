import { Router } from 'express';
import { isValidDay } from '../dates.js';
import { badRequest, notFound } from '../errors.js';
import { isCarAvailable } from '../services/availability.js';

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const POSITIVE_INT = /^[1-9]\d*$/;

function readPaging(query) {
  const { page = 1, pageSize = DEFAULT_PAGE_SIZE } = query;
  if (!POSITIVE_INT.test(page) || !POSITIVE_INT.test(pageSize) || pageSize > MAX_PAGE_SIZE) {
    throw badRequest(`page must be a positive integer and pageSize between 1 and ${MAX_PAGE_SIZE}`);
  }
  return { page: Number(page), pageSize: Number(pageSize) };
}

function readFilters(query) {
  const { category, seats, from, to } = query;
  if (category !== undefined && typeof category !== 'string') {
    throw badRequest('category may only be given once');
  }
  if (seats !== undefined && !POSITIVE_INT.test(seats)) {
    throw badRequest('seats must be a positive integer');
  }
  if ((from === undefined) !== (to === undefined)) {
    throw badRequest('from and to must be given together');
  }
  if (from !== undefined) {
    if (!isValidDay(from) || !isValidDay(to)) {
      throw badRequest('from and to must be dates written as YYYY-MM-DD');
    }
    if (to <= from) throw badRequest('to must be after from');
  }
  return { category, seats, from, to };
}

export function carsRouter(db) {
  const router = Router();

  router.get('/', (req, res) => {
    const { page, pageSize } = readPaging(req.query);
    const { category, seats, from, to } = readFilters(req.query);

    const matches = db.cars
      .all()
      .filter((car) => !category || car.category.toLowerCase() === category.toLowerCase())
      .filter((car) => !seats || car.seats >= seats)
      .filter((car) => !from || isCarAvailable(db, car.id, from, to));

    const items = matches.slice((page - 1) * pageSize, page * pageSize);
    const hasMore = page * pageSize < matches.length;
    res.json({
      items,
      page,
      pageSize,
      total: matches.length,
      nextPage: hasMore ? page + 1 : null,
    });
  });

  router.get('/:id', (req, res) => {
    const car = db.cars.get(req.params.id);
    if (!car) throw notFound(`Car ${req.params.id} not found`);
    res.json(car);
  });

  return router;
}
