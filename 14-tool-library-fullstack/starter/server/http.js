import { readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

/** A refusal: `code` is for programs, `message` for people. */
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The parsed JSON body of a request, or an empty object when there is none. */
export async function readJson(request) {
  let text = '';
  request.setEncoding('utf8');
  for await (const chunk of request) text += chunk;
  if (text === '') return {};
  try {
    return JSON.parse(text) ?? {};
  } catch {
    throw new HttpError(400, 'bad-json', 'The request body is not JSON');
  }
}

export function sendJson(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(data));
}

/** Answers with a file from `folder`, which has no subfolders. The address `/` means index.html. */
export async function sendFile(response, folder, address) {
  const name = basename(address.split('?')[0]) || 'index.html';
  try {
    const content = await readFile(join(folder, name));
    response.writeHead(200, { 'content-type': TYPES[extname(name)] });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}
