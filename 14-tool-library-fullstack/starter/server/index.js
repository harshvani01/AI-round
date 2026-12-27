import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { Database } from './db.js';
import { sendFile } from './http.js';
import { seedDemo } from './seed.js';

const port = Number(process.env.PORT ?? 3000);
const lag = Number(process.env.LAG ?? 0);
const web = fileURLToPath(new URL('../web', import.meta.url));

const db = new Database();
await seedDemo(db);
const api = createApp({ db });

/** Plays a slow network: with LAG=1500 an API answer leaves after a random time of up to 1500 ms. */
function slowDown(response) {
  const end = response.end.bind(response);
  response.end = (body) => setTimeout(end, Math.random() * lag, body);
}

createServer((request, response) => {
  if (!request.url.startsWith('/api/')) return sendFile(response, web, request.url);
  if (lag) slowDown(response);
  return api(request, response);
}).listen(port, 'localhost', () => {
  console.log(`Tool library: http://localhost:${port}${lag ? ` (answers take up to ${lag} ms)` : ''}`);
});
