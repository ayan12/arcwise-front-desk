// Kembalo on Cloudflare Workers + D1.
import * as K from './core.js';
import { TYPES, COUNTRIES, INKS } from './types.js';

const enc = new TextEncoder(), DAYS = 86400000;
const json = (b, status = 200, h = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h } });
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const key = env => crypto.subtle.importKey('raw', enc.encode(env.SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const mac = async (env, t) => b64u(await crypto.subtle.sign('HMAC', await key(env), enc.encode(t)));
const same = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return d === 0; };
// PINs are stored only as a keyed hash: a leaked database without the secret can't be used to work them out.
const pinHash = (env, s, role, pin) => mac(env, `pin|${s.id}|${role}|${pin}`);
const DEMO_PIN = { staff: '111111', owner: '222222' };

async function sealed(env, d, days) { const body = b64u(enc.encode(JSON.stringify({ ...d, exp: Date.now() + days * DAYS }))); return `${body}.${await mac(env, 'cookie|' + body)}`; }
async function opened(req, env, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)); if (!m) return null;
  const [body, sig] = m[1].split('.');
  try { if (!(await crypto.subtle.verify('HMAC', await key(env), unb(sig), enc.encode('cookie|' + body)))) return null; const d = JSON.parse(new TextDecoder().decode(unb(body))); return d.exp > Date.now() ? d : null; } catch { return null; }
}
const cookie = (n, v, days) => `${n}=${v}; Path=/; Max-Age=${days * 86400}; HttpOnly; Secure; SameSite=Strict`;
async function limit(db, k, max, mins) {
  const t = Date.now(), slot = Math.floor(t / (mins * 60000));
  const r = await db.prepare('INSERT INTO limits (k, n, until) VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(`${k}:${slot}`, (slot + 1) * mins * 60000).all();
  if (r.results[0].n > max) K.fail('slow_down');
}
const STATUS = { signed_out: 401, wrong_pin: 401, wrong_password: 401, owner_only: 403, no_shop: 404, not_found: 404, just_visited: 409, already_member: 409, address_taken: 409, paused: 402, slow_down: 429, not_ready: 503, pins_not_set: 503 };

async function api(req, env, url) {
  const db = env.DB, q = url.searchParams, post = req.method === 'POST', ip = req.headers.get('cf-connecting-ip') || 'local', base = url.origin;
  if (!env.SECRET || env.SECRET.length < 24) K.fail('not_ready');
  const o = req.headers.get('origin'); if (post ? o !== url.origin : o && o !== url.origin) return json({ error: 'bad_origin' }, 403);
  let b = {}; if (post) { const raw = await req.text(); if (raw.length > 30000) return json({ error: 'too_long' }, 413); try { b = JSON.parse(raw); } catch {} if (!b || typeof b !== 'object' || !b.do) return json({ error: 'bad_request' }, 400); }
  const a = (post ? 'post:' + b.do : 'get:' + q.get('do')), arg = k => post ? b[k] : q.get(k);

  if (a === 'get:options') return json({ types: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, { en: v.en, id: v.id, needed: v.needed, reward: v.s.find(x => x[4]).slice(0, 2) }])), countries: Object.fromEntries(Object.entries(COUNTRIES).map(([k, v]) => [k, { cur: v.cur }])), inks: INKS });
  if (a === 'post:demo') { await limit(db, 'demo:' + ip, 12, 60); const s = await K.makeDemo(db, b); return json({ shop: K.publicShop(s), pins: DEMO_PIN }); }

  // ----- the customer: the card link itself is the key -----
  if (arg('k')) {
    const s = await K.secretShop(db, arg('k')), c = s && await K.byId(db, s, arg('k')); if (!c) K.fail('not_found');
    if (a === 'post:rate') await K.rate(db, s, c, b); else if (a === 'post:pause') await K.setCustomer(db, c, 'no_msg', b.off ? 1 : 0);
    else if (a === 'post:lang') { if (s.langs.includes(b.lang)) await K.setCustomer(db, c, 'lang', b.lang); } else if (a === 'post:forget') { await K.forget(db, s, c, 'customer'); return json({ ok: true }); } else if (a !== 'get:card') K.fail('bad_request');
    return json({ shop: K.publicShop(s), card: await K.cardView(db, s, post ? await K.byId(db, s, c.id) : c) });
  }

  // ----- you -----
  if (a.includes(':admin')) {
    if (a === 'post:admin-in') {
      if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 10) K.fail('not_ready');
      await limit(db, 'admin:' + ip, 8, 15); await limit(db, 'admin', 40, 15);
      if (!same(await mac(env, 'pw|' + b.password), await mac(env, 'pw|' + env.ADMIN_PASSWORD))) K.fail('wrong_password');
      return json({ ok: true }, 200, { 'set-cookie': cookie('k_admin', await sealed(env, { admin: await mac(env, 'pw|' + env.ADMIN_PASSWORD) }, 7), 7) });
    }
    const me = await opened(req, env, 'k_admin'); if (!me || !env.ADMIN_PASSWORD || !same(me.admin, await mac(env, 'pw|' + env.ADMIN_PASSWORD))) K.fail('signed_out');
    if (a === 'post:admin-out') return json({ ok: true }, 200, { 'set-cookie': cookie('k_admin', '', 0) });
    if (a === 'get:admin') return json({ shops: await K.adminList(db) });
    if (a === 'post:admin-add') {
      const s = await K.createShop(db, b), pins = await newPins(env, db, s); return json({ shop: K.publicShop(s), id: s.id, pins });
    }
    const s = await K.shopBy(db, 'id', b.id || q.get('id')) || K.fail('no_shop'); if (s.demo) K.fail('no_shop');
    if (a === 'get:admin-shop') return json({ shop: K.publicShop(s), needed: s.needed, services: await K.services(db, s), branches: await K.branches(db, s) });
    if (a === 'post:admin-save') { await K.saveSettings(db, s, b, 'admin'); return json({ ok: true }); }
    if (a === 'post:admin-pins') return json({ pins: await newPins(env, db, s) });
    if (a === 'post:admin-status') { await db.prepare('UPDATE shops SET status = ? WHERE id = ?').bind(b.status === 'paused' ? 'paused' : 'active', s.id).run(); return json({ ok: true }); }
    if (a === 'post:admin-bill') {
      if (b.paid_until && !/^\d{4}-\d\d-\d\d$/.test(b.paid_until)) K.fail('bad_request'); const fee = b.fee === '' || b.fee == null ? null : Number(b.fee); if (fee != null && !(fee >= 0 && fee < 1e9)) K.fail('bad_price');
      await db.prepare('UPDATE shops SET paid_until = ?, fee = ?, note = ? WHERE id = ?').bind(b.paid_until || null, fee, K.clean(b.note, 300) || null, s.id).run(); return json({ ok: true });
    }
    K.fail('bad_request');
  }

  const s = await K.shopBy(db, 'slug', arg('s')) || K.fail('no_shop');
  if (a === 'get:shop') return json({ shop: K.publicShop(s), rule: await K.rule(db, s) });
  if (a === 'post:join') { if (s.status === 'paused') K.fail('paused'); await limit(db, `join:${s.id}:${ip}`, 60, 60); return json({ k: await K.join(db, s, b) }); }
  const name = 'k_' + s.id;
  if (a === 'post:login') {
    if (!s.demo && !(s.staff_pin && s.owner_pin)) K.fail('pins_not_set');
    await limit(db, `pin:${s.id}:${ip}`, 8, 15); await limit(db, `pin:${s.id}`, 50, 15);
    const pin = String(b.pin || ''), is = async r => s.demo ? pin === DEMO_PIN[r] : same(await pinHash(env, s, r, pin), s[r + '_pin']);
    const role = await is('owner') ? 'owner' : await is('staff') ? 'staff' : K.fail('wrong_pin'); if (b.want === 'owner' && role !== 'owner') K.fail('owner_only');
    const days = role === 'owner' ? 30 : 60; return json({ role }, 200, { 'set-cookie': cookie(name, await sealed(env, { s: s.id, role, v: s.pin_v }, days), days) });
  }
  const me = await opened(req, env, name);
  if (!me || me.s !== s.id || me.v !== s.pin_v) return json({ error: 'signed_out', shop: K.publicShop(s) }, 401);
  if (a === 'post:logout') return json({ ok: true }, 200, { 'set-cookie': cookie(name, '', 0) });
  const owner = me.role === 'owner', own = () => owner || K.fail('owner_only');
  const cust = async () => await K.byCode(db, s, arg('code')) || K.fail('not_found');
  // A paused shop can still download its own customer list. Everything else waits.
  if (a === 'get:export') { own(); return json({ people: (await K.people(db, s, '', 20000, 0)).filter(p => !p.sample) }); }
  if (s.status === 'paused') K.fail('paused');
  const brs = await K.branches(db, s), branch = brs.some(x => x.id === arg('b')) ? arg('b') : brs.length === 1 ? brs[0].id : null, who = { role: me.role, branch };

  switch (a) {
    case 'get:me': return json({ role: me.role, shop: K.publicShop(s), services: await K.services(db, s), branches: brs });
    case 'get:find': return json({ list: await K.find(db, s, q.get('q')) });
    case 'get:customer': return json({ c: await K.staffView(db, s, await cust()) });
    case 'post:visit': { if (!branch) K.fail('need_branch'); const c = await cust(), r = await K.visit(db, s, c, b, who); return json({ ...r, c: await K.staffView(db, s, await K.byId(db, s, c.id)) }); }
    case 'post:undo': { const c = await cust(); await K.undo(db, s, c, who); return json({ c: await K.staffView(db, s, await K.byId(db, s, c.id)) }); }
    case 'post:send-card': return json(K.message(base, s, await cust(), 'card'));
  }
  own();
  switch (a) {
    case 'get:owner': return json({ shop: K.publicShop(s), ...(await K.ownerView(db, s, base)) });
    case 'get:people': return json({ list: await K.people(db, s, q.get('q'), 30, Math.max(0, Number(q.get('off')) || 0)) });
    case 'get:settings': return json({ shop: K.publicShop(s), google: s.google, needed: s.needed, services: await K.services(db, s), branches: brs });
    case 'post:save': await K.saveSettings(db, s, b, 'owner'); return json({ ok: true });
    case 'post:staff-pin': { if (s.demo) K.fail('demo_only'); const p = pin6(); await db.prepare('UPDATE shops SET staff_pin = ?, pin_v = pin_v + 1 WHERE id = ?').bind(await pinHash(env, s, 'staff', p), s.id).run(); return json({ pin: p }, 200, { 'set-cookie': cookie(name, await sealed(env, { s: s.id, role: 'owner', v: s.pin_v + 1 }, 30), 30) }); }
    case 'post:contacted': await K.contacted(db, s, await cust(), b.kind); return json({ ok: true });
    case 'post:paper': await K.paper(db, s, await cust(), b.n); return json({ ok: true });
    case 'post:remove': await K.forget(db, s, await cust(), 'owner'); return json({ ok: true });
  }
  K.fail('bad_request');
}
const pin6 = () => { const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000; return String(n).padStart(6, '0'); };
async function newPins(env, db, s) {
  const staff = pin6(); let owner = pin6(); while (owner === staff) owner = pin6();
  await db.prepare('UPDATE shops SET staff_pin = ?, owner_pin = ?, pin_v = pin_v + 1 WHERE id = ?').bind(await pinHash(env, s, 'staff', staff), await pinHash(env, s, 'owner', owner), s.id).run(); return { staff, owner };
}

const HEAD = { 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'", 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=()', 'strict-transport-security': 'max-age=31536000' };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const letter = n => (n.normalize('NFKD').toLowerCase().match(/[a-z0-9]/) || ['k'])[0];
const page = (app, { title, desc = '', ink = '#1256A8', extra = '', index = false, lang = 'en' }) => new Response(`<!DOCTYPE html>
<html lang="${lang}" style="--ink:${ink}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)}</title>${desc ? `<meta name="description" content="${esc(desc)}">` : ''}${index ? '' : '<meta name="robots" content="noindex, nofollow">'}<meta name="theme-color" content="${ink}">
<link rel="preload" href="/a/fonts/barlow-condensed-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/a/style.css">${extra}</head>
<body><div id="app"></div><script type="module" src="/a/${app}.js"></script></body></html>`, { headers: { ...HEAD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(index ? {} : { 'x-robots-tag': 'noindex, nofollow' }) } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, '') || '/', seg = p.slice(1).split('/');
    try {
      if (p === '/api') return await api(req, env, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'method' }, 405);
      const icon = s => `<link rel="icon" href="/a/i/${INKS.indexOf(s.ink)}${letter(s.name)}.png"><link rel="apple-touch-icon" href="/a/i/${INKS.indexOf(s.ink)}${letter(s.name)}.png"><meta name="apple-mobile-web-app-title" content="${esc(s.name)}">`;
      const og = (s, d) => `<meta property="og:title" content="${esc(s.name)}"><meta property="og:description" content="${esc(d)}"><meta property="og:image" content="${url.origin}/a/i/${INKS.indexOf(s.ink)}${letter(s.name)}.png">`;
      if (p === '/') return page('home', { title: 'Kembalo: turn customers into regulars', desc: 'A loyalty card on your customer’s phone, and a daily list of who to invite back. For salons, barbers, spas and every shop with regulars.', index: true, extra: '<link rel="icon" href="/a/i/0k.png">' });
      if (p === '/admin') return page('admin', { title: 'Kembalo admin', extra: '<link rel="icon" href="/a/i/3k.png">' });
      if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /c/\nDisallow: /admin\n');
      if (seg[0] === 'c' && seg[1]) {
        const s = await K.secretShop(env.DB, seg[1]);
        if (seg[2] === 'app.webmanifest' && s) { const i = `/a/i/${INKS.indexOf(s.ink)}${letter(s.name)}.png`; return new Response(JSON.stringify({ name: s.name, short_name: s.name.slice(0, 14), start_url: '/c/' + seg[1], scope: '/c/', display: 'standalone', background_color: s.ink, theme_color: s.ink, icons: [{ src: i, sizes: '512x512', type: 'image/png', purpose: 'any' }] }), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' } }); }
        if (!seg[2]) return s ? page('card', { title: s.name, ink: s.ink, lang: s.lang, extra: `<link rel="manifest" href="/c/${seg[1]}/app.webmanifest">${icon(s)}` }) : page('gone', { title: 'Card not found' });
      }
      if (seg.length <= 2 && /^[a-z0-9-]{3,40}$/.test(seg[0]) && [undefined, 'staff', 'owner', 'sign'].includes(seg[1])) {
        const s = await K.shopBy(env.DB, 'slug', seg[0]);
        if (s) return page(seg[1] || 'join', { title: s.name, ink: s.ink, lang: s.lang, extra: icon(s) + og(s, s.lang === 'id' ? 'Ambil kartu loyalti kamu' : 'Get your loyalty card') });
      }
      const r = page('gone', { title: 'Page not found' }); return new Response(r.body, { status: 404, headers: r.headers });
    } catch (e) {
      if (e.known) return json({ error: e.message }, STATUS[e.message] || 400);
      console.error('kembalo', e.stack || e); return p === '/api' ? json({ error: 'server_error' }, 500) : new Response('Something went wrong. Try again in a minute.', { status: 500 });
    }
  },
  async scheduled(_, env, ctx) { ctx.waitUntil(K.wipeOldDemos(env.DB)); },
};
