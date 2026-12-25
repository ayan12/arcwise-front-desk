// Local test server: node dev.mjs [port]. Serves the static files and runs /api/* like Vercel does.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import chat from './api/chat.js';
import config from './api/config.js';
import workspace from './api/workspace.js';
import session from './api/session.js';
import cron from './api/cron.js';
import queue from './api/queue.js';
import whatsapp from './api/whatsapp.js';
import loyalty from './api/loyalty.js';

const port = Number(process.argv[2] || 4321);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' };
const routes = { '/api/chat': chat, '/api/config': config, '/api/workspace': workspace, '/api/session': session, '/api/cron': cron, '/api/queue': queue, '/api/whatsapp': whatsapp, '/api/loyalty': loyalty };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const fn = routes[url.pathname];
  if (fn) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await fn(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (file === 'loyalty') file = 'loyalty/index.html';
  if (!extname(file)) file += '.html';
  if (file.includes('..')) { res.writeHead(400); res.end(); return; }
  try {
    const data = await readFile(join(process.cwd(), 'public', file));
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log('http://localhost:' + port));
