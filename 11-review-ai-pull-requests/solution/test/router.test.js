import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRouter } from '../src/router.js';

const match = createRouter([
  ['GET', '/shelves/:shelf', 'read shelf'],
  ['PUT', '/shelves/:shelf', 'write shelf'],
  ['GET', '/shelves/:shelf/books/:book', 'read book'],
]);

const statusOf = (method, path) => {
  try {
    match(method, path);
    return 200;
  } catch (error) {
    return error.status;
  }
};

test('a route is chosen by method and path', () => {
  assert.equal(match('GET', '/shelves/7').handler, 'read shelf');
  assert.equal(match('PUT', '/shelves/7').handler, 'write shelf');
});

test('parameters are taken from the path', () => {
  assert.deepEqual(match('GET', '/shelves/7/books/ulysses').params, { shelf: '7', book: 'ulysses' });
});

test('trailing and double slashes are accepted', () => {
  assert.deepEqual(match('GET', '/shelves//7/').params, { shelf: '7' });
});

test('an unknown path is a 404', () => {
  assert.equal(statusOf('GET', '/shelves'), 404);
  assert.equal(statusOf('GET', '/shelves/7/books'), 404);
});

test('a known path with another method is a 405', () => {
  assert.equal(statusOf('DELETE', '/shelves/7'), 405);
  assert.equal(statusOf('PUT', '/shelves/7/books/ulysses'), 405);
});
