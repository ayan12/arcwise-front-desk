// Loyalty API. Three kinds of caller: the customer (holds a secret card link), staff and the owner (signed in with a PIN).
import { json } from '../lib/engine.js';
import { clientIp, sameOrigin } from '../lib/auth.js';
import { hit, storeEnabled } from '../lib/store.js';
import * as L from '../lib/loyalty.js';

export const config = { runtime: 'edge' };

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cname = shop => 'ly_' + shop.id.replace(/[^a-z0-9]/g, '_');
const hmac = async (env, shop) => { const p = L.pinsFor(env, shop); return crypto.subtle.importKey('raw', enc.encode(`${await L.shopSecret(env, shop)}|${p.staff}|${p.owner}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); };

async function session(req, env, shop) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + cname(shop) + '=([^;]+)'));
  if (!m || !m[1].includes('.') || !L.pinsFor(env, shop)) return null;
  const [body, sig] = m[1].split('.');
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmac(env, shop), unb64u(sig), enc.encode(body)))) return null;
    const d = JSON.parse(new TextDecoder().decode(unb64u(body)));
    return d.exp > Date.now() ? d : null;
  } catch { return null; }
}
async function cookie(env, shop, d) {
  const days = d.role === 'owner' ? 30 : 14, body = b64u(enc.encode(JSON.stringify({ ...d, exp: Date.now() + days * L.DAY })));
  return `${cname(shop)}=${body}.${b64u(await crypto.subtle.sign('HMAC', await hmac(env, shop), enc.encode(body)))}; Path=/; Max-Age=${days * 86400}; HttpOnly; Secure; SameSite=Strict`;
}
const hourKey = () => Math.floor(Date.now() / 3600000);
const STATUS = { not_found: 404, busy: 409, already_member: 409, just_stamped: 409, too_late: 409, opted_out: 409, nothing_to_undo: 409 };

export default async function handler(req) {
  const env = globalThis.process?.env || {};
  if (!storeEnabled(env)) return json({ error: 'no_store' }, 503);
  if (!sameOrigin(req)) return json({ error: 'bad_origin' }, 403);
  const url = new URL(req.url), q = url.searchParams, ip = clientIp(req);
  const base = `${url.protocol}//${req.headers.get('host') || url.host}`;
  try {
    let b = {};
    if (req.method === 'POST') {
      const raw = await req.text(); if (raw.length > 8000) return json({ error: 'too_long' }, 413);
      try { b = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }
      if (!b || typeof b !== 'object') return json({ error: 'bad_json' }, 400);
    } else if (req.method !== 'GET') return json({ error: 'method' }, 405);
    const a = req.method === 'POST' ? b.action : q.get('action');

    if (req.method === 'POST' && a === 'demo') {
      if ((await hit(env, `ly:rl:demo:${ip}:${hourKey()}`, 3700)) > 12) return json({ error: 'slow_down' }, 429);
      const s = await L.makeDemo(env, b);
      return json({ ok: true, shop: L.publicShop(s), pins: L.pinsFor(env, s) });
    }

    const shop = await L.getShop(env, req.method === 'POST' ? b.s : q.get('s'));
    if (!shop) return json({ error: 'no_shop' }, 404);

    // ----- customer -----
    if (req.method === 'GET' && a === 'shop') return json({ shop: L.publicShop(shop) });
    if (req.method === 'GET' && a === 'card') {
      const m = await L.load(env, shop, q.get('c'));
      return m ? json({ shop: L.publicShop(shop), card: L.cardView(shop, m) }) : json({ error: 'not_found' }, 404);
    }
    if (req.method === 'POST') {
      if (a === 'join') {
        // Customers share the shop's wifi, so this limit is per shop and connection, and roomy.
        if ((await hit(env, `ly:rl:join:${shop.id}:${ip}:${hourKey()}`, 3700)) > 60) return json({ error: 'slow_down' }, 429);
        const m = await L.join(env, shop, b); return json({ ok: true, c: m.id });
      }
      if (a === 'rate') return json({ ok: true, card: L.cardView(shop, await L.rate(env, shop, b.c, b)) });
      if (a === 'pause') return json({ ok: true, card: L.cardView(shop, await L.setPause(env, shop, b.c, b.off)) });
      if (a === 'lang') return json({ ok: true, card: L.cardView(shop, await L.setLang(env, shop, b.c, b.lang)) });
      if (a === 'forget' && b.c) { await L.forget(env, shop, b.c, 'customer'); return json({ ok: true }); }
      if (a === 'login') {
        const pins = L.pinsFor(env, shop); if (!pins) return json({ error: 'pins_not_set' }, 503);
        const slot = Math.floor(Date.now() / 900000);
        if ((await hit(env, `ly:rl:pin:${shop.id}:${ip}:${slot}`, 1000)) > 10 || (await hit(env, `ly:rl:pins:${shop.id}:${slot}`, 1000)) > 60) return json({ error: 'locked' }, 429);
        const pin = String(b.pin || ''), role = pin === pins.owner ? 'owner' : pin === pins.staff ? 'staff' : null;
        if (!role) { await new Promise(r => setTimeout(r, 500)); return json({ error: 'wrong_pin' }, 401); }
        if (b.want === 'owner' && role !== 'owner') return json({ error: 'owner_only' }, 403);
        const by = String(b.by || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 30) || (role === 'owner' ? 'Owner' : 'Staff');
        return json({ ok: true, role, by }, 200, { 'set-cookie': await cookie(env, shop, { role, by }) });
      }
    }

    // ----- staff and owner -----
    const me = await session(req, env, shop);
    if (!me) return json({ error: 'signed_out', shop: L.publicShop(shop) }, 401);
    const owner = me.role === 'owner';
    const member = async code => (await L.byCode(env, shop, code)) || Promise.reject(Object.assign(new Error('not_found'), { known: true }));
    if (req.method === 'GET') {
      if (a === 'me') return json({ me: { role: me.role, by: me.by }, shop: { ...L.publicShop(shop), services: shop.services } });
      if (a === 'find') return json({ list: await L.find(env, shop, q.get('q')) });
      if (a === 'member') return json({ member: L.staffView(shop, await member(q.get('code'))) });
      if (a === 'owner') return owner ? json({ shop: { ...L.publicShop(shop), services: shop.services }, ...(await L.ownerView(env, shop, base)) }) : json({ error: 'owner_only' }, 403);
      return json({ error: 'unknown_action' }, 400);
    }
    if (a === 'logout') return json({ ok: true }, 200, { 'set-cookie': `${cname(shop)}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });
    if (a === 'stamp') {
      const m = await member(b.code), r = await L.stamp(env, shop, m.id, { service: b.service, price: b.price, by: me.by, role: me.role, force: b.force });
      return json({ ok: true, free: r.v.free, member: L.staffView(shop, r.m) });
    }
    if (a === 'undo') return json({ ok: true, member: L.staffView(shop, await L.undo(env, shop, (await member(b.code)).id, me)) });
    if (a === 'send-card') { const m = await member(b.code); return json(L.message(base, shop, m, 'card')); }
    if (!owner) return json({ error: 'owner_only' }, 403);
    if (a === 'contacted') { await L.contacted(env, shop, (await member(b.code)).id, b.kind, me.by); return json({ ok: true }); }
    if (a === 'paper') return json({ ok: true, member: L.staffView(shop, await L.paper(env, shop, (await member(b.code)).id, b.n, me.by)) });
    if (a === 'remove') { await L.forget(env, shop, (await member(b.code)).id, me.by); return json({ ok: true }); }
    return json({ error: 'unknown_action' }, 400);
  } catch (e) {
    if (e.known) return json({ error: e.message }, STATUS[e.message] || 400);
    console.error('loyalty error', e); return json({ error: 'server_error' }, 500);
  }
}
