// Kembalo's rules. Talks to the database through D1's interface: prepare().bind(), first(), all(), run(), batch().
import { TYPES, COUNTRIES, INKS, starter } from './types.js';

export const DAY = 86400000;
export const GAP = 3 * 3600000;          // one visit per customer in 3 hours (stops double taps and double stamps)
export const UNDO = 10 * 60000;          // staff can undo their own slip; later, only the owner
export const REST = 14 * DAY;            // no second reminder inside two weeks
export const DEMO_LIFE = 3 * DAY;
const RESERVED = new Set(['a', 'c', 'api', 'admin', 'demo', 'app', 'www', 'help', 'login', 'about', 'pricing', 'terms', 'privacy', 'kembalo', 'staff', 'owner', 'sign', 'robots.txt', 'favicon.ico']);

const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const rid = n => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && s.length < n) s += ABC[b % 31]; return s; };
export const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const fail = code => { throw Object.assign(new Error(code), { known: true }); };
const money = v => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n >= 0 && n <= 1e9 ? n : fail('bad_price'); };
const whole = (v, a, b, code) => { const n = Number(v); return Number.isInteger(n) && n >= a && n <= b ? n : fail(code); };

export function cleanGoogle(u) { // the review button may only ever point at Google
  if (!u) return null;
  try { const x = new URL(String(u).trim()), h = x.hostname; if (x.protocol === 'https:' && (h === 'g.page' || h === 'maps.app.goo.gl' || h === 'google.com' || h.endsWith('.google.com'))) return x.href.slice(0, 500); } catch {}
  return fail('bad_google');
}
export function normPhone(country, p) {
  const raw = String(p || '').trim(), cc = COUNTRIES[country].cc; let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) { /* already international */ } else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = cc + d.slice(1); else if (!d.startsWith(cc) || d.length <= 9) d = cc + d;
  return d.length >= 9 && d.length <= 15 ? d : null;
}
export const slugify = s => clean(s, 60).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');

// ---------- shops ----------
const rows = async st => (await st.all()).results;
export async function shopBy(db, col, v) {
  if (!v) return null;
  const s = await db.prepare(`SELECT * FROM shops WHERE ${col === 'id' ? 'id' : 'slug'} = ?`).bind(String(v)).first();
  if (!s) return null;
  if (s.status === 'demo' && Date.now() - s.touched > DEMO_LIFE) return null;
  const c = COUNTRIES[s.country]; return { ...s, demo: s.status === 'demo', cur: c.cur, cc: c.cc, tz: c.tz, langs: c.langs };
}
export const publicShop = s => ({ slug: s.slug, name: s.name, demo: s.demo, paused: s.status === 'paused', lang: s.lang, langs: s.langs, cur: s.cur, tz: s.tz, ink: s.ink, whatsapp: s.whatsapp,
  google: s.google || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name)}` });
export const services = (db, s, all) => rows(db.prepare(`SELECT id, name, price, earns, reward, remind, active FROM services WHERE shop_id = ? ${all ? '' : 'AND active = 1'} ORDER BY sort, name`).bind(s.id));
export const branches = (db, s) => rows(db.prepare('SELECT id, name FROM branches WHERE shop_id = ? AND active = 1 ORDER BY sort, name').bind(s.id));
export async function rule(db, s) { const r = (await services(db, s)).find(x => x.reward); return { needed: s.needed, reward: r?.name || null }; }

const logSt = (db, s, e) => db.prepare('INSERT INTO log (id, shop_id, t, role, branch, act, customer_id, detail) VALUES (?,?,?,?,?,?,?,?)').bind(rid(12), s.id, Date.now(), e.role, e.branch || null, e.act, e.who || null, e.detail || null);

export async function createShop(db, b, status = 'active') {
  const name = clean(b.name, 40) || fail('name_required');
  const country = COUNTRIES[b.country] ? b.country : fail('bad_country'), type = TYPES[b.type] ? b.type : 'other', lang = COUNTRIES[country].langs[0];
  const slug = status === 'demo' ? 'demo-' + rid(10) : slugify(b.slug || name);
  if (slug.length < 3 || RESERVED.has(slug) || (status !== 'demo' && slug.startsWith('demo-'))) fail('bad_address');
  const id = rid(16), t = Date.now(), sv = starter(type, country, lang).map(x => ({ ...x, id: rid(10) }));
  if (await db.prepare('SELECT 1 x FROM shops WHERE slug = ?').bind(slug).first()) fail('address_taken');
  await db.batch([
    db.prepare('INSERT INTO shops (id, slug, name, type, country, lang, ink, google, whatsapp, needed, status, fee, created, touched) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, slug, name, type, country, lang, INKS.includes(b.ink) ? b.ink : INKS[0], cleanGoogle(b.google), b.whatsapp ? normPhone(country, b.whatsapp) || fail('bad_phone') : null, b.needed ? whole(b.needed, 2, 20, 'bad_number') : TYPES[type].needed, status, b.fee ? money(b.fee) : null, t, t),
    db.prepare("INSERT INTO services (id, shop_id, name, price, earns, reward, remind, sort) SELECT j.value->>'id', ?1, j.value->>'name', j.value->>'price', j.value->>'earns', j.value->>'reward', j.value->>'remind', j.value->>'sort' FROM json_each(?2) j").bind(id, JSON.stringify(sv)),
    db.prepare('INSERT INTO branches (id, shop_id, name) VALUES (?,?,?)').bind(rid(10), id, clean(b.branch, 40) || name),
  ]);
  return shopBy(db, 'id', id);
}

export async function saveSettings(db, s, b, role) {
  const st = [], set = (k, v) => st.push(db.prepare(`UPDATE shops SET ${k} = ? WHERE id = ?`).bind(v, s.id));
  if (b.name !== undefined) set('name', clean(b.name, 40) || fail('name_required'));
  if (b.ink !== undefined) set('ink', INKS.includes(b.ink) ? b.ink : fail('bad_colour'));
  if (b.google !== undefined) set('google', cleanGoogle(b.google));
  if (b.whatsapp !== undefined) set('whatsapp', b.whatsapp ? normPhone(s.country, b.whatsapp) || fail('bad_phone') : null);
  if (b.needed !== undefined) set('needed', whole(b.needed, 2, 20, 'bad_number'));
  if (b.services !== undefined) {
    if (!Array.isArray(b.services) || !b.services.length || b.services.length > 40) fail('need_service');
    const mine = new Set((await services(db, s, true)).map(x => x.id)), seen = new Set();
    const list = b.services.map((x, i) => {
      const id = mine.has(x.id) && !seen.has(x.id) ? x.id : rid(10); seen.add(id);
      return { id, name: clean(x.name, 40) || fail('name_required'), price: money(x.price), earns: x.earns ? 1 : 0, reward: x.reward ? 1 : 0, remind: x.remind ? whole(x.remind, 3, 365, 'bad_days') : null, sort: i };
    });
    if (list.filter(x => x.reward).length !== 1) fail('one_reward');
    if (!list.some(x => x.earns)) fail('need_earning');
    st.push(db.prepare('UPDATE services SET active = 0, reward = 0 WHERE shop_id = ?').bind(s.id),
      db.prepare("INSERT INTO services (id, shop_id, name, price, earns, reward, remind, active, sort) SELECT j.value->>'id', ?1, j.value->>'name', j.value->>'price', j.value->>'earns', j.value->>'reward', j.value->>'remind', 1, j.value->>'sort' FROM json_each(?2) j WHERE true ON CONFLICT(id) DO UPDATE SET name=excluded.name, price=excluded.price, earns=excluded.earns, reward=excluded.reward, remind=excluded.remind, active=1, sort=excluded.sort").bind(s.id, JSON.stringify(list)));
  }
  if (b.branches !== undefined) {
    if (!Array.isArray(b.branches) || !b.branches.length || b.branches.length > 50) fail('need_branch');
    const mine = new Set((await rows(db.prepare('SELECT id FROM branches WHERE shop_id = ?').bind(s.id))).map(x => x.id)), seen = new Set();
    const list = b.branches.map((x, i) => { const id = mine.has(x.id) && !seen.has(x.id) ? x.id : rid(10); seen.add(id); return { id, name: clean(x.name, 40) || fail('name_required'), sort: i }; });
    st.push(db.prepare('UPDATE branches SET active = 0 WHERE shop_id = ?').bind(s.id),
      db.prepare("INSERT INTO branches (id, shop_id, name, active, sort) SELECT j.value->>'id', ?1, j.value->>'name', 1, j.value->>'sort' FROM json_each(?2) j WHERE true ON CONFLICT(id) DO UPDATE SET name=excluded.name, active=1, sort=excluded.sort").bind(s.id, JSON.stringify(list)));
  }
  if (st.length) await db.batch([...st, logSt(db, s, { role, act: 'settings' })]);
}

// ---------- customers and cards ----------
export const byId = (db, s, id) => /^[a-z2-9]{22}$/.test(id || '') ? db.prepare('SELECT * FROM customers WHERE id = ? AND shop_id = ?').bind(id, s.id).first() : null;
export const byCode = (db, s, code) => { const c = String(code || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return c.length === 7 ? db.prepare('SELECT * FROM customers WHERE shop_id = ? AND code = ?').bind(s.id, c).first() : null; };
export const secretShop = async (db, id) => { const c = /^[a-z2-9]{22}$/.test(id || '') && await db.prepare('SELECT shop_id FROM customers WHERE id = ?').bind(id).first(); return c ? shopBy(db, 'id', c.shop_id) : null; };

export async function join(db, s, b) {
  const name = clean(b.name, 40) || fail('name_required'), phone = normPhone(s.country, b.phone) || fail('bad_phone');
  if (b.consent !== true) fail('consent_required');
  const bday = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b.bday || '') ? b.bday : null, id = rid(22), t = Date.now();
  const r = await db.prepare('INSERT INTO customers (id, shop_id, code, name, phone, bday, lang, joined, consent) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
    .bind(id, s.id, rid(7), name, phone, bday, s.langs.includes(b.lang) ? b.lang : s.lang, t, t).run();
  if (!r.meta.changes) fail('already_member'); // never hand an existing card to whoever types the number
  await db.batch([logSt(db, s, { role: 'customer', act: 'join', who: id }), db.prepare('UPDATE shops SET touched = ? WHERE id = ?').bind(t, s.id)]);
  return id;
}
const cardsOf = (db, c) => rows(db.prepare("SELECT * FROM cards WHERE customer_id = ? AND status IN ('open','full') ORDER BY opened").bind(c.id));
const lastVisit = (db, c) => db.prepare('SELECT v.*, b.name branch FROM visits v LEFT JOIN branches b ON b.id = v.branch_id WHERE v.customer_id = ? AND v.undone IS NULL ORDER BY v.t DESC LIMIT 1').bind(c.id).first();

export async function cardView(db, s, c) {
  const [cards, r, vis] = [await cardsOf(db, c), await rule(db, s), await rows(db.prepare("SELECT v.id, v.t, v.stars, v.stamp_card, group_concat(i.name, ' + ') what, max(i.free) free FROM visits v JOIN items i ON i.visit_id = v.id WHERE v.customer_id = ? AND v.undone IS NULL GROUP BY v.id ORDER BY v.t DESC LIMIT 40").bind(c.id))];
  const open = cards.find(x => x.status === 'open'), full = cards.filter(x => x.status === 'full'), show = open && open.stamps ? open : full[0] && !open?.stamps ? full[0] : open;
  const dates = show ? [...Array(show.paper).fill(null), ...vis.filter(v => v.stamp_card === show.id).map(v => v.t).reverse()].slice(0, show.stamps) : [];
  while (show && dates.length < show.stamps) dates.unshift(null);
  const l = vis[0];
  return { name: c.name, code: c.code, lang: c.lang, noMsg: !!c.no_msg, stamps: show?.stamps || 0, needed: show?.needed || r.needed, reward: show?.reward_name || r.reward, dates,
    ready: full.map(x => x.reward_name), full: show?.status === 'full', visits: vis.slice(0, 8).map(v => ({ t: v.t, what: v.what, free: !!v.free })), n: c.visits,
    rev: `${l?.id || ''}:${show?.id || ''}:${show?.stamps || 0}:${full.length}`, ask: l && !l.stars && Date.now() - l.t < 3 * DAY ? l.id : null };
}
export async function staffView(db, s, c) {
  const cards = await cardsOf(db, c), l = await lastVisit(db, c), open = cards.find(x => x.status === 'open'), full = cards.find(x => x.status === 'full');
  return { code: c.code, name: c.name, tail: c.phone ? c.phone.slice(-4) : null, stamps: open?.stamps || 0, needed: open?.needed || s.needed, earns: open ? JSON.parse(open.earns) : [], free: full ? { id: full.reward_id, name: full.reward_name } : null,
    visits: c.visits, last: l ? { t: l.t, branch: l.branch, undo: Date.now() - l.t < UNDO } : null };
}

// One visit: any mix of services, at most one stamp, at most one free service.
export async function visit(db, s, c, b, who) {
  const sv = new Map((await services(db, s)).map(x => [x.id, x])), picked = Array.isArray(b.items) ? b.items : [];
  if (!picked.length || picked.length > 12 || new Set(picked.map(x => x.id)).size !== picked.length) fail('need_service');
  const cards = await cardsOf(db, c); let open = cards.find(x => x.status === 'open');
  const full = b.useFree ? cards.find(x => x.status === 'full') || fail('no_reward') : null;
  if (full && !picked.some(x => x.id === full.reward_id)) fail('wrong_reward'); // the free one covers only the reward service
  const items = picked.map(x => { const d = sv.get(x.id) || fail('bad_service'), free = full && d.id === full.reward_id; return { id: d.id, name: d.name, price: free ? 0 : money(x.price ?? d.price), free: free ? 1 : 0 }; });
  const oldRule = open ? new Set(JSON.parse(open.earns)) : null; // a card already started keeps every service it began with
  const earns = items.some(x => !x.free && (sv.get(x.id).earns || oldRule?.has(x.id)));
  const t = Date.now(), id = rid(14), total = Math.round(items.reduce((n, x) => n + x.price, 0) * 100) / 100, st = [], ok = 'EXISTS (SELECT 1 FROM visits WHERE id = ?)';
  const owner = who.role === 'owner' && b.force === true;
  if (earns && !open) {
    const all = [...sv.values()], r = all.find(x => x.reward);
    open = { id: rid(14), needed: s.needed };
    st.push(db.prepare("INSERT INTO cards (id, shop_id, customer_id, needed, earns, reward_id, reward_name, opened) SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM cards WHERE customer_id = ? AND status = 'open')")
      .bind(open.id, s.id, c.id, s.needed, JSON.stringify(all.filter(x => x.earns).map(x => x.id)), r?.id || null, r?.name || null, t, c.id));
  }
  // Everything below runs as one transaction and does nothing unless the visit itself was accepted.
  st.push(db.prepare(`INSERT INTO visits (id, shop_id, branch_id, customer_id, t, total, first, stamp_card, free_card)
      SELECT ?1,?2,?3,?4,?5,?6, NOT EXISTS (SELECT 1 FROM visits WHERE customer_id = ?4 AND undone IS NULL), ?7, ?8
      WHERE (?9 = 1 OR NOT EXISTS (SELECT 1 FROM visits WHERE customer_id = ?4 AND undone IS NULL AND t > ?10))
        AND (?7 IS NULL OR EXISTS (SELECT 1 FROM cards WHERE id = ?7 AND status = 'open')) AND (?8 IS NULL OR EXISTS (SELECT 1 FROM cards WHERE id = ?8 AND status = 'full'))`)
      .bind(id, s.id, who.branch || null, c.id, t, total, earns ? open.id : null, full?.id || null, owner ? 1 : 0, t - GAP),
    db.prepare(`INSERT INTO items (visit_id, service_id, name, price, free) SELECT ?1, j.value->>'id', j.value->>'name', j.value->>'price', j.value->>'free' FROM json_each(?2) j WHERE EXISTS (SELECT 1 FROM visits WHERE id = ?1)`).bind(id, JSON.stringify(items)));
  if (earns) st.push(db.prepare(`UPDATE cards SET status = CASE WHEN stamps + 1 >= needed THEN 'full' ELSE 'open' END, stamps = stamps + 1 WHERE id = ? AND ${ok}`).bind(open.id, id));
  if (full) st.push(db.prepare(`UPDATE cards SET status = 'used' WHERE id = ? AND ${ok}`).bind(full.id, id));
  st.push(db.prepare(`UPDATE customers SET last = ?, visits = visits + 1 WHERE id = ? AND ${ok}`).bind(t, c.id, id), db.prepare('UPDATE shops SET touched = ? WHERE id = ?').bind(t, s.id),
    db.prepare(`INSERT INTO log (id, shop_id, t, role, branch, act, customer_id, detail) SELECT ?,?,?,?,?,?,?,? WHERE ${ok}`).bind(rid(12), s.id, t, who.role, who.branch || null, full ? 'free' : earns ? 'stamp' : 'visit', c.id, `${items.map(x => x.name).join(' + ')} = ${total}`, id));
  const res = await db.batch(st), at = earns && st.length && !cards.find(x => x.status === 'open') ? 1 : 0;
  if (!res[at].meta.changes) {
    if (await db.prepare('SELECT 1 x FROM visits WHERE customer_id = ? AND undone IS NULL AND t > ?').bind(c.id, t - GAP).first()) fail('just_visited');
    fail('try_again');
  }
  return { stamped: earns, usedFree: !!full, total };
}

export async function undo(db, s, c, who) {
  const v = await lastVisit(db, c); if (!v) fail('nothing_to_undo');
  if (who.role !== 'owner' && Date.now() - v.t > UNDO) fail('too_late');
  const k = rid(8), ok = 'EXISTS (SELECT 1 FROM visits WHERE id = ? AND undone = ?)', st = [db.prepare('UPDATE visits SET undone = ? WHERE id = ? AND undone IS NULL').bind(k, v.id)];
  if (v.stamp_card) st.push(db.prepare(`UPDATE cards SET stamps = stamps - 1, status = 'open' WHERE id = ? AND status IN ('open','full') AND ${ok}`).bind(v.stamp_card, v.id, k));
  if (v.free_card) st.push(db.prepare(`UPDATE cards SET status = 'full' WHERE id = ? AND ${ok}`).bind(v.free_card, v.id, k));
  st.push(db.prepare(`UPDATE customers SET visits = visits - 1, last = (SELECT max(t) FROM visits WHERE customer_id = ?1 AND undone IS NULL) WHERE id = ?1 AND EXISTS (SELECT 1 FROM visits WHERE id = ?2 AND undone = ?3)`).bind(c.id, v.id, k), logSt(db, s, { ...who, act: 'undo', who: c.id }));
  await db.batch(st);
}
// Moving a paper card over. Owner only: it hands out stamps without a visit.
export async function paper(db, s, c, n) {
  const open = (await cardsOf(db, c)).find(x => x.status === 'open'); n = whole(n, 0, (open?.needed || s.needed) - 1, 'bad_number');
  const all = await services(db, s), r = all.find(x => x.reward), t = Date.now();
  await db.batch([open ? db.prepare('UPDATE cards SET paper = ?, stamps = ? WHERE id = ?').bind(n, n, open.id)
    : db.prepare('INSERT INTO cards (id, shop_id, customer_id, needed, earns, reward_id, reward_name, stamps, paper, opened) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(rid(14), s.id, c.id, s.needed, JSON.stringify(all.filter(x => x.earns).map(x => x.id)), r.id, r.name, n, n, t),
  logSt(db, s, { role: 'owner', act: 'paper', who: c.id, detail: `${open?.stamps || 0} > ${n}` })]);
}
export async function rate(db, s, c, b) {
  const n = whole(b.stars, 1, 5, 'bad_number'), r = await db.prepare('UPDATE visits SET stars = ?, note = coalesce(?, note) WHERE id = ? AND customer_id = ? AND undone IS NULL AND t > ?').bind(n, b.note ? clean(b.note, 500) : null, String(b.visit || ''), c.id, Date.now() - 14 * DAY).run();
  if (!r.meta.changes) fail('too_late');
}
export const setCustomer = (db, c, k, v) => db.prepare(`UPDATE customers SET ${k === 'no_msg' ? 'no_msg' : 'lang'} = ? WHERE id = ?`).bind(v, c.id).run();
export async function contacted(db, s, c, kind) {
  if (c.no_msg) fail('opted_out');
  await db.batch([db.prepare('INSERT INTO messages (id, shop_id, customer_id, kind, t) VALUES (?,?,?,?,?)').bind(rid(12), s.id, c.id, clean(kind, 10), Date.now()), logSt(db, s, { role: 'owner', act: 'message', who: c.id })]);
}
// Delete means delete. Visit totals stay in the shop's books, with nothing left that points to the person.
export async function forget(db, s, c, role) {
  const ghost = 'x' + rid(12);
  await db.batch([db.prepare('DELETE FROM cards WHERE customer_id = ?').bind(c.id), db.prepare('DELETE FROM messages WHERE customer_id = ?').bind(c.id), db.prepare('DELETE FROM log WHERE customer_id = ?').bind(c.id),
    db.prepare('UPDATE visits SET customer_id = ?, note = NULL, stamp_card = NULL, free_card = NULL WHERE customer_id = ?').bind(ghost, c.id), db.prepare('DELETE FROM customers WHERE id = ?').bind(c.id), logSt(db, s, { role, act: 'deleted' })]);
}
export async function find(db, s, q) {
  q = clean(q, 40).toLowerCase(); if (q.length < 2) return [];
  const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%', d = q.replace(/\D/g, '').replace(/^0/, ''), code = q.replace(/\s/g, '');
  return (await rows(db.prepare(`SELECT c.code, c.name, substr(c.phone, -4) tail, c.visits, (SELECT stamps FROM cards k WHERE k.customer_id = c.id AND k.status = 'open') stamps, (SELECT needed FROM cards k WHERE k.customer_id = c.id AND k.status = 'open') needed,
      EXISTS (SELECT 1 FROM cards k WHERE k.customer_id = c.id AND k.status = 'full') free FROM customers c WHERE c.shop_id = ?1 AND (lower(c.name) LIKE ?2 ESCAPE '\\' OR (?3 <> '' AND c.phone LIKE '%' || ?3 || '%') OR c.code = ?4) ORDER BY coalesce(c.last, c.joined) DESC LIMIT 12`)
    .bind(s.id, like, d.length >= 4 ? d : '', code))).map(r => ({ ...r, stamps: r.stamps || 0, needed: r.needed || s.needed, free: !!r.free }));
}

// ---------- bring them back ----------
const T = {
  id: { due: (c, s) => `Halo ${c.name}, sudah ${c.days} hari sejak ${c.service} terakhir di ${s.name}. Mau dijadwalkan minggu ini? Balas pesan ini untuk pilih jam.`, quiet: (c, s) => `Halo ${c.name}, sudah lama tidak ketemu di ${s.name}. Kami kangen! Mau mampir minggu ini?`,
    free: (c, s) => `Halo ${c.name}, ada ${c.reward} gratis menunggu kamu di ${s.name}. Kapan mau datang?`, bday: (c, s) => `Selamat ulang tahun, ${c.name}! Salam hangat dari semua di ${s.name}.`, link: 'Kartu kamu (pengingat bisa dimatikan di sini):', card: (c, s) => `Halo ${c.name}, ini kartu kamu di ${s.name}:` },
  en: { due: (c, s) => `Hi ${c.name}, it's been ${c.days} days since your last ${c.service} at ${s.name}. Want to book in this week? Reply here to pick a time.`, quiet: (c, s) => `Hi ${c.name}, we haven't seen you at ${s.name} for a while and we'd love to have you back. Want to come in this week?`,
    free: (c, s) => `Hi ${c.name}, you have a free ${c.reward} waiting at ${s.name}. When would you like to come in?`, bday: (c, s) => `Happy birthday, ${c.name}! Warm wishes from everyone at ${s.name}.`, link: 'Your card (you can turn reminders off here):', card: (c, s) => `Hi ${c.name}, here is your card at ${s.name}:` },
};
const low = x => x ? x[0].toLowerCase() + x.slice(1) : x;
export function message(base, s, c, kind) {
  const t = T[c.lang] || T.en, d = { ...c, service: low(c.service), reward: low(c.reward) }, text = kind === 'card' ? `${t.card(d, s)} ${base}/c/${c.id}` : `${t[kind](d, s)}\n\n${t.link} ${base}/c/${c.id}`;
  return { text, url: c.phone ? `https://wa.me/${c.phone}?text=${encodeURIComponent(text)}` : null };
}
function toBirthday(s, md, now) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: s.tz }).format(new Date(now)), t0 = Date.parse(today), y = +today.slice(0, 4);
  for (const yy of [y, y + 1]) { const t = Date.parse(`${yy}-${md}`); if (t >= t0) return Math.round((t - t0) / DAY); } return 99;
}
export async function comeback(db, s, base, now = Date.now()) {
  const free = "c.shop_id = ?1 AND c.no_msg = 0 AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.customer_id = c.id AND m.t > ?2)", cols = 'c.id, c.code, c.name, c.phone, c.lang, c.sample, c.last, c.visits';
  // Skipped: anyone here in the last 5 days, and extras a customer has clearly dropped while still coming for something else.
  // For each customer and service: when they last had it and how often they usually do. Their own rhythm wins from the third time on.
  const [due, full, bd, quiet] = (await db.batch([
    db.prepare(`WITH h AS (SELECT v.customer_id cid, i.service_id sid, max(v.t) last, min(v.t) first, count(*) n FROM visits v JOIN items i ON i.visit_id = v.id WHERE v.shop_id = ?1 AND v.undone IS NULL AND v.t > ?3 GROUP BY 1, 2),
      r AS (SELECT h.*, sv.name service, CASE WHEN h.n >= 3 THEN min(120, max(7, round((h.last - h.first) / 86400000.0 / (h.n - 1)))) ELSE sv.remind END usual, h.n >= 3 own FROM h JOIN services sv ON sv.id = h.sid AND sv.active = 1 AND sv.remind IS NOT NULL)
      SELECT ${cols}, r.service, r.usual, r.own, r.last slast FROM r JOIN customers c ON c.id = r.cid WHERE ${free} AND (?4 - r.last) / 86400000.0 >= r.usual AND c.last < ?4 - 5 * 86400000 AND NOT (c.last > r.last AND (?4 - r.last) / 86400000.0 > r.usual * 2.5) ORDER BY r.last DESC LIMIT 600`).bind(s.id, now - REST, now - 400 * DAY, now),
    db.prepare(`SELECT ${cols}, k.reward_name reward FROM cards k JOIN customers c ON c.id = k.customer_id WHERE k.shop_id = ?1 AND k.status = 'full' AND ${free} AND c.last < ?3 ORDER BY c.last DESC LIMIT 200`).bind(s.id, now - REST, now - 7 * DAY),
    db.prepare(`SELECT ${cols}, c.bday FROM customers c WHERE ${free} AND c.bday IS NOT NULL LIMIT 3000`).bind(s.id, now - REST),
    db.prepare(`SELECT ${cols} FROM customers c WHERE ${free} AND c.last < ?3 ORDER BY c.last DESC LIMIT 200`).bind(s.id, now - REST, now - 75 * DAY),
  ])).map(r => r.results);
  const out = { free: [], due: [], quiet: [], bday: [] }, used = new Set(); // one message per person, whichever matters most
  const add = (k, c, x = {}) => { if (used.has(c.id)) return; used.add(c.id); const days = Math.floor((now - (c.slast || c.last || now)) / DAY), d = { ...c, days, ...x }; out[k].push({ code: c.code, name: c.name, sample: !!c.sample, days, service: c.service, usual: c.own ? c.usual : null, reward: c.reward, in: x.in, ...message(base, s, d, k) }); };
  for (const c of bd) { const n = toBirthday(s, c.bday, now); if (n <= 3) add('bday', c, { in: n }); }
  for (const c of full) add('free', c);
  for (const c of quiet) add('quiet', c);
  for (const c of due) add('due', c); // newest first, so the service that just came due is the one mentioned
  return out;
}

export async function ownerView(db, s, base, now = Date.now()) {
  const m = now - 30 * DAY;
  const [a, b, c, d, e, f] = (await db.batch([
    db.prepare(`SELECT coalesce(sum(CASE WHEN first = 0 THEN total END), 0) returned, coalesce(sum(first = 0), 0) rvisits, coalesce(sum(free_card IS NOT NULL), 0) free, count(*) visits FROM visits WHERE shop_id = ? AND undone IS NULL AND t > ?`).bind(s.id, m),
    db.prepare(`SELECT count(*) n, coalesce(sum(v.total), 0) sum FROM visits v WHERE v.shop_id = ?1 AND v.undone IS NULL AND v.t > ?2 AND EXISTS (SELECT 1 FROM messages g WHERE g.customer_id = v.customer_id AND g.t < v.t AND g.t > v.t - ${REST} AND NOT EXISTS (SELECT 1 FROM visits o WHERE o.customer_id = v.customer_id AND o.undone IS NULL AND o.t > g.t AND o.t < v.t))`).bind(s.id, m),
    db.prepare('SELECT count(*) n, coalesce(sum(joined > ?2), 0) fresh, coalesce(sum(sample), 0) sample FROM customers WHERE shop_id = ?1').bind(s.id, m),
    db.prepare('SELECT count(stars) n, round(avg(stars), 1) avg FROM visits WHERE shop_id = ? AND undone IS NULL AND stars IS NOT NULL').bind(s.id),
    db.prepare('SELECT v.t, v.stars, v.note, c.name, b.name branch FROM visits v LEFT JOIN customers c ON c.id = v.customer_id LEFT JOIN branches b ON b.id = v.branch_id WHERE v.shop_id = ? AND v.note IS NOT NULL AND v.undone IS NULL ORDER BY v.t DESC LIMIT 20').bind(s.id),
    db.prepare('SELECT l.t, l.role, l.act, l.detail, c.name, b.name branch FROM log l LEFT JOIN customers c ON c.id = l.customer_id LEFT JOIN branches b ON b.id = l.branch WHERE l.shop_id = ? ORDER BY l.t DESC LIMIT 25').bind(s.id),
  ])).map(r => r.results);
  return { stats: { ...a[0], back: b[0].n, backSum: b[0].sum, customers: c[0].n, fresh: c[0].fresh, sample: c[0].sample, rating: d[0].n ? d[0] : null }, notes: e, log: f, lists: await comeback(db, s, base, now) };
}
export const people = (db, s, q, limit, off) => { q = clean(q, 40).toLowerCase(); const d = q.replace(/\D/g, '').replace(/^0/, ''); return rows(db.prepare(`SELECT c.code, c.name, c.phone, c.sample, c.no_msg, c.visits, c.last, c.joined, coalesce((SELECT stamps FROM cards k WHERE k.customer_id = c.id AND k.status = 'open'), 0) stamps, coalesce((SELECT needed FROM cards k WHERE k.customer_id = c.id AND k.status = 'open'), ?6) needed, (SELECT count(*) FROM cards k WHERE k.customer_id = c.id AND k.status = 'full') ready
  FROM customers c WHERE c.shop_id = ?1 AND (?2 = '' OR lower(c.name) LIKE '%' || ?2 || '%' OR (?3 <> '' AND c.phone LIKE '%' || ?3 || '%')) ORDER BY coalesce(c.last, c.joined) DESC LIMIT ?4 OFFSET ?5`).bind(s.id, q.replace(/[%_]/g, ''), d.length >= 4 ? d : '', limit, off, s.needed)); };

// ---------- demo: a prospect's own name on a working shop ----------
const WHO = { barber: ['Rizky', 'Dimas', 'Bayu', 'Fajar', 'Andre', 'Kevin', 'Yoga', 'Galih', 'Reza', 'Arif', 'Hendra', 'Ilham', 'Bima', 'Eko', 'Raka', 'Daniel', 'Teguh', 'Farhan', 'Jason', 'Ivan'], rest: ['Sarah', 'Nadia', 'Putri', 'Maya', 'Citra', 'Dewi', 'Laras', 'Amanda', 'Tania', 'Intan', 'Clara', 'Rani', 'Sinta', 'Mega', 'Vania', 'Aulia', 'Kevin', 'Nina', 'Bella', 'Hana'] };
export async function makeDemo(db, b) {
  const s = await createShop(db, b, 'demo'), sv = await services(db, s), br = await branches(db, s), now = Date.now(), earn = sv.filter(x => x.earns), reward = sv.find(x => x.reward), C = [], K = [], V = [], I = [], M = [];
  (s.type === 'barber' ? WHO.barber : WHO.rest).forEach((name, i) => {
    const cid = rid(22), fav = earn[i % earn.length], gap = Math.max(12, (fav.remind || 25) - 3 + (i * 5) % 9), n = 2 + (i * 5) % 9, away = [2, 5, 9, 12, gap + 2, gap + 6, gap + 4, 80 + i][i % 8];
    let st = 0, kid = rid(14), last = 0; const open = () => ({ id: kid, c: cid, st, status: 'open', o: now - 200 * DAY });
    for (let j = n - 1; j >= 0; j--) {
      const id = rid(14), t = now - (away + j * gap) * DAY - ((i * 37 + j * 53) % 240) * 60000, x = j % 4 === 3 ? sv[(i + j) % sv.length] : fav, extra = !x.earns ? fav : null; let free = null;
      if (st >= s.needed) { free = kid; K.push({ ...open(), status: 'used' }); kid = rid(14); st = 0; }
      const its = free ? [{ ...reward, price: 0, free: 1 }] : [x, extra].filter(Boolean); if (!free) st++;
      V.push({ id, c: cid, t, total: its.reduce((a, y) => a + y.price, 0), first: j === n - 1 ? 1 : 0, k: free ? null : kid, f: free, stars: j === 0 && i % 3 === 0 ? [5, 5, 4, 5, 3, 5, 4][i / 3 % 7] : null, note: j === 0 && i === 12 ? (s.lang === 'id' ? 'Hasilnya bagus, tapi nunggunya hampir satu jam.' : 'Lovely result, but I waited almost an hour.') : null });
      its.forEach(y => I.push({ v: id, s: y.id, n: y.name, p: y.price, f: y.free || 0 })); last = t;
    }
    if (st) K.push({ ...open(), status: st >= s.needed ? 'full' : 'open' });
    if (i % 8 < 2 && n > 2) M.push({ id: rid(12), c: cid, t: last - 3 * DAY });
    C.push({ id: cid, code: rid(7), name, joined: V.find(v => v.c === cid).t, last, visits: n, bday: i === 9 ? new Date(now + 2 * DAY).toISOString().slice(5, 10) : null });
  });
  const J = x => JSON.stringify(x), g = k => `j.value->>'${k}'`;
  await db.batch([
    db.prepare(`INSERT INTO customers (id, shop_id, code, name, bday, lang, joined, sample, last, visits) SELECT ${g('id')}, ?1, ${g('code')}, ${g('name')}, ${g('bday')}, ?2, ${g('joined')}, 1, ${g('last')}, ${g('visits')} FROM json_each(?3) j`).bind(s.id, s.lang, J(C)),
    db.prepare(`INSERT INTO cards (id, shop_id, customer_id, needed, earns, reward_id, reward_name, stamps, status, opened) SELECT ${g('id')}, ?1, ${g('c')}, ?2, ?3, ?4, ?5, ${g('st')}, ${g('status')}, ${g('o')} FROM json_each(?6) j`).bind(s.id, s.needed, J(earn.map(x => x.id)), reward.id, reward.name, J(K)),
    db.prepare(`INSERT INTO visits (id, shop_id, branch_id, customer_id, t, total, first, stamp_card, free_card, stars, note) SELECT ${g('id')}, ?1, ?2, ${g('c')}, ${g('t')}, ${g('total')}, ${g('first')}, ${g('k')}, ${g('f')}, ${g('stars')}, ${g('note')} FROM json_each(?3) j`).bind(s.id, br[0].id, J(V)),
    db.prepare(`INSERT INTO items (visit_id, service_id, name, price, free) SELECT ${g('v')}, ${g('s')}, ${g('n')}, ${g('p')}, ${g('f')} FROM json_each(?1) j`).bind(J(I)),
    db.prepare(`INSERT INTO messages (id, shop_id, customer_id, kind, t) SELECT ${g('id')}, ?1, ${g('c')}, 'due', ${g('t')} FROM json_each(?2) j`).bind(s.id, J(M)),
  ]);
  return s;
}
export async function wipeOldDemos(db, now = Date.now()) {
  const old = "SELECT id FROM shops WHERE status = 'demo' AND touched < ?1";
  await db.batch([`DELETE FROM items WHERE visit_id IN (SELECT id FROM visits WHERE shop_id IN (${old}))`, ...['visits', 'cards', 'messages', 'log', 'customers', 'services', 'branches'].map(t => `DELETE FROM ${t} WHERE shop_id IN (${old})`), "DELETE FROM shops WHERE status = 'demo' AND touched < ?1"].map(q => db.prepare(q).bind(now - DEMO_LIFE)).concat(db.prepare('DELETE FROM limits WHERE until < ?').bind(now)));
}

// ---------- your admin page: numbers only, never customers' names ----------
export const adminList = (db, now = Date.now()) => rows(db.prepare(`SELECT s.id, s.slug, s.name, s.type, s.country, s.status, s.fee, s.paid_until, s.note, s.created, s.staff_pin IS NOT NULL AND s.owner_pin IS NOT NULL pins,
  (SELECT count(*) FROM customers c WHERE c.shop_id = s.id) customers, (SELECT count(*) FROM visits v WHERE v.shop_id = s.id AND v.undone IS NULL AND v.t > ?1) week, (SELECT count(*) FROM visits v WHERE v.shop_id = s.id AND v.undone IS NULL AND v.t > ?2 AND v.t <= ?1) before,
  (SELECT max(t) FROM visits v WHERE v.shop_id = s.id AND v.undone IS NULL) last, (SELECT count(*) FROM messages m WHERE m.shop_id = s.id AND m.t > ?3) sent FROM shops s WHERE s.status <> 'demo' ORDER BY s.name`).bind(now - 7 * DAY, now - 14 * DAY, now - 30 * DAY));
