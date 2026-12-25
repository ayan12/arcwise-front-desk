// Cloudflare Workers entry (free plan). Serves public/ as static assets, runs the same /api handlers
// as Vercel, applies the headers and redirects from vercel.json, and runs the daily cron.
import vercel from './vercel.json';
import chat from './api/chat.js';
import config from './api/config.js';
import workspace from './api/workspace.js';
import session from './api/session.js';
import cron from './api/cron.js';
import queue from './api/queue.js';
import whatsapp from './api/whatsapp.js';
import loyalty from './api/loyalty.js';

const routes = { '/api/chat': chat, '/api/config': config, '/api/workspace': workspace, '/api/session': session, '/api/cron': cron, '/api/queue': queue, '/api/whatsapp': whatsapp, '/api/loyalty': loyalty };
const rx = src => new RegExp('^' + src.replace(/[.+?^${}|[\]\\]/g, '\\$&').replace(/\\?\(\.\*\)/g, '(.*)') + '$');
const HEADERS = (vercel.headers || []).map(h => ({ re: rx(h.source), headers: h.headers }));
const REDIRECTS = (vercel.redirects || []).map(r => ({ re: rx(r.source), to: r.destination, code: r.permanent ? 308 : 307 }));

// The handlers read settings from process.env, as on Vercel.
const useEnv = env => {
  const vars = {};
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string') vars[k] = v;
  globalThis.process = globalThis.process || {};
  globalThis.process.env = vars;
};

function withHeaders(res, path) {
  const out = new Response(res.body, res);
  for (const h of HEADERS) if (h.re.test(path)) for (const { key, value } of h.headers) out.headers.set(key, value);
  return out;
}

export default {
  async fetch(req, env, ctx) {
    useEnv(env);
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    for (const r of REDIRECTS) if (r.re.test(path)) return Response.redirect(new URL(r.to, url), r.code);
    const fn = routes[path];
    if (fn) {
      // Cloudflare passes through any x-real-ip a visitor sends. Replace it with the address Cloudflare saw,
      // or rate limits and the password lockout could be dodged by changing one header.
      const headers = new Headers(req.headers);
      headers.set('x-real-ip', req.headers.get('cf-connecting-ip') || 'anon');
      headers.delete('x-forwarded-for');
      return withHeaders(await fn(new Request(req, { headers })), path);
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(event, env, ctx) {
    useEnv(env);
    const headers = env.CRON_SECRET ? { authorization: `Bearer ${env.CRON_SECRET}` } : {};
    ctx.waitUntil(cron(new Request('https://local/api/cron', { headers })));
  },
};
