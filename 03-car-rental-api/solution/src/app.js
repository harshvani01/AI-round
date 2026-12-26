import path from 'node:path';
import express from 'express';
import { HttpError } from './errors.js';
import { carsRouter } from './routes/cars.js';
import { rentalsRouter } from './routes/rentals.js';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');

/** Builds the Express app around a database. Nothing listens until the caller says so. */
export function createApp({ db }) {
  const app = express();
  app.use(express.json());
  app.use(express.static(PUBLIC_DIR));
  app.use('/cars', carsRouter(db));
  app.use(rentalsRouter(db));

  app.use((req, res) => {
    res.status(404).json({ error: 'not_found', message: `No route for ${req.method} ${req.path}` });
  });

  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.code, message: err.message });
    } else if (err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ error: 'invalid_request', message: err.message });
    } else {
      console.error(err);
      res.status(500).json({ error: 'internal_error', message: 'Unexpected server error' });
    }
  });

  return app;
}
