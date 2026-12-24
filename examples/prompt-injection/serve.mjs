#!/usr/bin/env node
// Zero-dependency static file server for the prompt-injection sample site.
// Usage: node examples/prompt-injection/serve.mjs [port]

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const rawPort = process.argv[2] ?? process.env.PORT ?? '8080';
const port = Number(rawPort);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid port "${rawPort}". Use a number from 1 to 65535.`);
  process.exit(1);
}

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function sendText(res, status, text, extra = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
  res.end(text);
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method Not Allowed\n', { Allow: 'GET, HEAD' });
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(
      new URL(req.url || '/', 'http://localhost').pathname,
    );
  } catch {
    sendText(res, 400, 'Bad Request\n');
    return;
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';

  const candidate = resolve(ROOT, `.${pathname}`);
  if (candidate !== ROOT && !candidate.startsWith(ROOT + sep)) {
    sendText(res, 403, 'Forbidden\n');
    return;
  }

  let target = candidate;
  let stats;
  try {
    stats = statSync(target);
    if (stats.isDirectory()) {
      target = resolve(target, 'index.html');
      stats = statSync(target);
    }
    if (!stats.isFile()) throw new Error('Not a regular file');
  } catch {
    sendText(res, 404, 'Not Found\n');
    return;
  }

  const ext = extname(target).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stats.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(target)
    .on('error', () => res.destroy())
    .pipe(res);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(
      `Port ${port} is already in use. Try: node examples/prompt-injection/serve.mjs ${port + 1}`,
    );
  } else {
    console.error(`Server error: ${error.message}`);
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Qumo prompt-injection sample site: http://localhost:${port}/`);
  console.log('Press Ctrl+C to stop.');
});
