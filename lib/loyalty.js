// Loyalty: digital stamp card, staff stamping, comeback reminders and the owner's numbers.
// Every key starts with ly:<shop>: so shops never see each other's customers.
import { rx } from './workspace.js';
import { LOYALTY_SHOPS } from '../clients/loyalty.js';

export const DAY = 86400000;
const HOUR = 3600000;
const DEMO_TTL = 3 * 86400;             // demo shops delete themselves after 3 days
export const STAMP_GAP = 4 * HOUR;      // one stamp per customer per visit
export const UNDO_WINDOW = 10 * 60000;  // staff can undo their own slip; after that only the owner can
const QUIET_AFTER_MSG = 14 * DAY;       // never remind the same person twice inside two weeks

export const COUNTRIES = {
  ID: { cur: 'IDR', cc: '62', tz: 'Asia/Jakarta', langs: ['id', 'en'], prices: [80000, 90000, 120000, 50000] },
  MY: { cur: 'MYR', cc: '60', tz: 'Asia/Kuala_Lumpur', langs: ['en', 'id'], prices: [35, 40, 55, 20] },
  AE: { cur: 'AED', cc: '971', tz: 'Asia/Dubai', langs: ['en'], prices: [60, 70, 100, 40] },
  MT: { cur: 'EUR', cc: '356', tz: 'Europe/Malta', langs: ['en'], prices: [15, 18, 25, 10] },
  GB: { cur: 'GBP', cc: '44', tz: 'Europe/London', langs: ['en'], prices: [18, 22, 30, 12] },
  US: { cur: 'USD', cc: '1', tz: 'America/New_York', langs: ['en'], prices: [30, 35, 45, 20] },
};
const DEMO_SERVICES = [['cut', 'Potong rambut', 'Haircut'], ['fade', 'Skin fade', 'Skin fade'], ['cutbeard', 'Potong + jenggot', 'Cut and beard'], ['beard', 'Rapikan jenggot', 'Beard trim']];
export const INKS = ['#1256A8', '#B4232A', '#14594A', '#23272B', '#5A2E91', '#8F4310'];

const parse = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const rid = n => { // unbiased: bytes past the last full multiple of 31 are thrown away
  let s = '';
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && s.length < n) s += ABC[b % 31];
  return s;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fail = code => { throw Object.assign(new Error(code), { known: true }); };
const K = (s, k) => `ly:${s}:${k}`;
export const isDemo = id => /^demo-[a-z2-9]{12}$/.test(id || '');

// ---------- shops ----------
function shape(id, c) {
  const co = COUNTRIES[c.country] || COUNTRIES.ID;
  return { id, demo: isDemo(id), name: c.name, country: c.country, lang: c.lang || co.langs[0], langs: co.langs, cur: co.cur, cc: co.cc, tz: co.tz,
    ink: c.ink, every: c.every || 10, services: c.services, google: c.google || null, remindDays: c.remindDays || 21, quietDays: c.quietDays || 45 };
}
export async function getShop(env, id) {
  id = String(id || '');
  if (Object.prototype.hasOwnProperty.call(LOYALTY_SHOPS, id)) return shape(id, LOYALTY_SHOPS[id]);
  if (!isDemo(id)) return null;
  const c = parse((await rx(env, [['GET', K(id, 'cfg')]]))[0]);
  return c ? shape(id, c) : null;
}
export const publicShop = s => ({ id: s.id, demo: s.demo, name: s.name, lang: s.lang, langs: s.langs, cur: s.cur, cc: s.cc, tz: s.tz, ink: s.ink, every: s.every, google: googleUrl(s) });

// Only Google's own addresses are accepted, so the review button can't be pointed somewhere else.
export function cleanGoogle(u) {
  try {
    const x = new URL(String(u || '').trim());
    if (x.protocol !== 'https:') return null;
    const h = x.hostname;
    if (h === 'g.page' || h === 'maps.app.goo.gl' || h === 'google.com' || h.endsWith('.google.com')) return x.href.slice(0, 500);
  } catch {}
  return null;
}
const googleUrl = s => s.google || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name)}`;

export function pinsFor(env, shop) {
  if (shop.demo) return { staff: '1111', owner: '2222' };
  const [staff, owner] = String(env['LY_PINS_' + shop.id.toUpperCase().replace(/[^A-Z0-9]/g, '_')] || '').split(':');
  return staff?.length >= 4 && owner?.length >= 4 && staff !== owner ? { staff, owner } : null;
}
// A signing secret of its own for each shop, made on first use.
export async function shopSecret(env, shop) {
  const k = K(shop.id, 'secret');
  let [v] = await rx(env, [['GET', k]]);
  if (!v) {
    await rx(env, [['SET', k, rid(40), 'NX', ...(shop.demo ? ['EX', String(DEMO_TTL)] : [])]]);
    [v] = await rx(env, [['GET', k]]);
  }
  return v;
}
const keep = shop => shop.demo ? ['cfg', 'secret', 'm', 'phone', 'code', 'log'].map(k => ['EXPIRE', K(shop.id, k), String(DEMO_TTL)]) : [];

// ---------- members ----------
export function normPhone(shop, p) {
  const raw = String(p || '').trim();
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) { /* already international */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = shop.cc + d.slice(1);
  else if (!d.startsWith(shop.cc) || d.length <= 9) d = shop.cc + d;
  return d.length >= 9 && d.length <= 15 ? d : null;
}
export const load = async (env, shop, id) => /^[a-z2-9]{20}$/.test(id || '') ? parse((await rx(env, [['HGET', K(shop.id, 'm'), id]]))[0]) : null;
export const byCode = async (env, shop, code) => {
  const c = String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (c.length !== 7) return null;
  return load(env, shop, (await rx(env, [['HGET', K(shop.id, 'code'), c]]))[0]);
};
export async function all(env, shop) {
  const [flat] = await rx(env, [['HGETALL', K(shop.id, 'm')]]);
  const out = []; for (let i = 1; i < (flat || []).length; i += 2) { const m = parse(flat[i]); if (m) out.push(m); }
  return out;
}
const put = (shop, m) => ['HSET', K(shop.id, 'm'), m.id, JSON.stringify(m)];
const logCmd = (shop, e) => [['LPUSH', K(shop.id, 'log'), JSON.stringify({ t: Date.now(), ...e })], ['LTRIM', K(shop.id, 'log'), '0', '299'], ...(shop.demo ? [['EXPIRE', K(shop.id, 'log'), String(DEMO_TTL)]] : [])];

// Two phones changing the same card at once: the second one waits its turn or is told to retry.
async function locked(env, shop, id, fn) {
  const k = K(shop.id, 'lock:' + id), mine = rid(10);
  let got = null;
  for (let i = 0; i < 6 && !got; i++) { [got] = await rx(env, [['SET', k, mine, 'NX', 'EX', '8']]); if (!got) await new Promise(r => setTimeout(r, 150)); }
  if (!got) fail('busy');
  try {
    const m = await load(env, shop, id);
    if (!m) fail('not_found');
    return await fn(m);
  } finally { try { if ((await rx(env, [['GET', k]]))[0] === mine) await rx(env, [['DEL', k]]); } catch {} }
}

export async function join(env, shop, b) {
  const name = clean(b.name, 40), phone = normPhone(shop, b.phone);
  if (!name) fail('name_required');
  if (!phone) fail('bad_phone');
  if (b.consent !== true) fail('consent_required');
  const bday = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b.bday || '') ? b.bday : null;
  const m = { id: rid(20), code: rid(7), name, phone, bday, lang: shop.langs.includes(b.lang) ? b.lang : shop.lang, joined: Date.now(), consentAt: Date.now(), noMsg: false, stamps: 0, visits: [], total: 0, msgs: [] };
  // The phone number is claimed first, so the same number can't get two cards.
  const [fresh] = await rx(env, [['HSETNX', K(shop.id, 'phone'), phone, m.id]]);
  if (!Number(fresh)) fail('already_member'); // never hand over an existing card to whoever types the number
  await rx(env, [put(shop, m), ['HSET', K(shop.id, 'code'), m.code, m.id], ...logCmd(shop, { act: 'join', who: name }), ...keep(shop)]);
  return m;
}

export const isFree = (shop, m) => m.stamps >= shop.every - 1; // the next visit is the free one

export async function stamp(env, shop, id, { service, price, by, role, force }) {
  const sv = shop.services.find(s => s.k === service) || fail('bad_service');
  return locked(env, shop, id, async m => {
    const now = Date.now(), last = m.visits[0];
    if (last && now - last.t < STAMP_GAP && !(role === 'owner' && force === true)) fail('just_stamped');
    const free = isFree(shop, m);
    const p = free ? 0 : Math.max(0, Math.min(1e8, Math.round((price == null || price === '' ? sv.price : Number(price)) * 100) / 100 || 0));
    const v = { id: rid(8), t: now, s: sv.k, p, by: clean(by, 30), free, was: m.stamps };
    m.stamps = free ? 0 : m.stamps + 1;
    m.visits.unshift(v); m.visits = m.visits.slice(0, 120); m.total = (m.total || 0) + 1;
    await rx(env, [put(shop, m), ...logCmd(shop, { act: free ? 'free' : 'stamp', who: m.name, by: v.by }), ...keep(shop)]);
    return { m, v };
  });
}
export async function undo(env, shop, id, { by, role }) {
  return locked(env, shop, id, async m => {
    const v = m.visits[0];
    if (!v || v.paper) fail('nothing_to_undo');
    if (role !== 'owner' && Date.now() - v.t > UNDO_WINDOW) fail('too_late');
    m.visits.shift(); m.stamps = v.was; m.total = Math.max(0, m.total - 1);
    await rx(env, [put(shop, m), ...logCmd(shop, { act: 'undo', who: m.name, by: clean(by, 30) })]);
    return m;
  });
}
// Moving a paper card over. Owner only, because it hands out stamps without a visit.
export const paper = (env, shop, id, n, by) => locked(env, shop, id, async m => {
  n = Math.round(Number(n)); if (!(n >= 0 && n < shop.every)) fail('bad_number');
  const from = m.stamps; m.stamps = n;
  await rx(env, [put(shop, m), ...logCmd(shop, { act: 'paper', who: m.name, by: clean(by, 30), note: `${from} > ${n}` })]);
  return m;
});
export const rate = (env, shop, id, { visit, stars, note }) => locked(env, shop, id, async m => {
  const v = m.visits.find(x => x.id === visit) || fail('not_found');
  if (Date.now() - v.t > 14 * DAY) fail('too_late');
  const n = Math.round(Number(stars)); if (!(n >= 1 && n <= 5)) fail('bad_number');
  v.stars = n; if (note != null) v.note = clean(note, 500) || undefined;
  await rx(env, [put(shop, m)]); return m;
});
export const setPause = (env, shop, id, off) => locked(env, shop, id, async m => { m.noMsg = off === true; await rx(env, [put(shop, m)]); return m; });
export const setLang = (env, shop, id, lang) => locked(env, shop, id, async m => { if (shop.langs.includes(lang)) m.lang = lang; await rx(env, [put(shop, m)]); return m; });
export const contacted = (env, shop, id, kind, by) => locked(env, shop, id, async m => {
  if (m.noMsg) fail('opted_out');
  m.msgs = [{ t: Date.now(), k: clean(kind, 12) }, ...(m.msgs || [])].slice(0, 30);
  await rx(env, [put(shop, m), ...logCmd(shop, { act: 'message', who: m.name, by: clean(by, 30) })]); return m;
});
export const forget = (env, shop, id, by) => locked(env, shop, id, async m => {
  await rx(env, [['HDEL', K(shop.id, 'm'), m.id], ['HDEL', K(shop.id, 'code'), m.code], ...(m.phone ? [['HDEL', K(shop.id, 'phone'), m.phone]] : [])]);
  // Take the name out of the activity log as well: "delete" has to mean delete.
  const [log] = await rx(env, [['LRANGE', K(shop.id, 'log'), '0', '-1']]);
  const kept = (log || []).map(parse).filter(e => e && e.who !== m.name);
  await rx(env, [['DEL', K(shop.id, 'log')], ...(kept.length ? [['RPUSH', K(shop.id, 'log'), ...kept.map(e => JSON.stringify(e))]] : []), ...logCmd(shop, { act: 'deleted', by }), ...keep(shop)]);
});

// ---------- what each side may see ----------
export function cardView(shop, m) {
  const sv = k => { const s = shop.services.find(x => x.k === k); return s ? { id: s.id, en: s.en } : { id: k, en: k }; };
  // Stamps on the current card, oldest first: the visits since the last free one.
  const cur = []; for (const v of m.visits) { if (v.free) break; cur.unshift(v.t); }
  const got = m.stamps ? cur.slice(-m.stamps) : [];                    // stamps moved over from paper have no date
  const dates = [...Array(m.stamps - got.length).fill(null), ...got];
  const last = m.visits[0];
  return { name: m.name, code: m.code, lang: m.lang, stamps: m.stamps, every: shop.every, free: isFree(shop, m), dates, noMsg: m.noMsg, total: m.total,
    rev: `${m.total}:${m.stamps}:${last?.id || ''}`,
    ask: last && !last.stars && Date.now() - last.t < 3 * DAY ? { visit: last.id } : null,
    visits: m.visits.slice(0, 8).map(v => ({ t: v.t, s: sv(v.s), free: v.free })) };
}
export const staffView = (shop, m) => ({ code: m.code, name: m.name, phoneEnd: m.phone ? m.phone.slice(-4) : null, stamps: m.stamps, every: shop.every, free: isFree(shop, m), total: m.total,
  last: m.visits[0] ? { t: m.visits[0].t, s: m.visits[0].s, by: m.visits[0].by, canUndo: !m.visits[0].paper && Date.now() - m.visits[0].t < UNDO_WINDOW } : null });

export async function find(env, shop, q) {
  q = clean(q, 40).toLowerCase(); const digits = q.replace(/\D/g, '');
  if (q.length < 2) return [];
  return (await all(env, shop)).filter(m => m.name.toLowerCase().includes(q) || (digits.length >= 4 && (m.phone || '').includes(digits.replace(/^0/, ''))) || m.code === q.replace(/\s/g, ''))
    .sort((a, b) => (b.visits[0]?.t || b.joined) - (a.visits[0]?.t || a.joined)).slice(0, 12).map(m => staffView(shop, m));
}

// ---------- who to bring back ----------
const median = a => { a = [...a].sort((x, y) => x - y); const i = a.length >> 1; return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2; };
// How often this person normally comes. Needs 3 visits; until then the shop's default is used.
export function rhythm(shop, m) {
  const t = m.visits.map(v => v.t); if (t.length < 3) return shop.remindDays;
  return Math.max(10, Math.min(60, Math.round(median(t.slice(0, -1).map((x, i) => (x - t[i + 1]) / DAY).slice(0, 6)))));
}
const MSG = {
  id: {
    due: (m, s, d) => `Halo ${m.name}, sudah ${d} hari sejak potong terakhir di ${s.name}. Mau dirapikan minggu ini? Balas pesan ini untuk pilih jam.`,
    quiet: (m, s) => `Halo ${m.name}, sudah lama tidak mampir ke ${s.name}. ${m.stamps ? `Kartu kamu masih ada, sudah ${m.stamps} cap. ` : ''}Mau datang minggu ini?`,
    free: (m, s) => `Halo ${m.name}, kartu kamu di ${s.name} sudah penuh. Kunjungan berikutnya gratis! Kapan mau datang?`,
    bday: (m, s) => `Selamat ulang tahun, ${m.name}! Salam dari ${s.name}. Mau tampil rapi untuk hari spesialnya? Balas untuk pilih jam.`,
    stop: 'Kartu kamu (pengingat bisa dimatikan di sini):', card: (m, s) => `Halo ${m.name}, ini kartu loyalti kamu di ${s.name}:`,
  },
  en: {
    due: (m, s, d) => `Hi ${m.name}, it's been ${d} days since your last visit to ${s.name}. Want to come in this week? Reply here to pick a time.`,
    quiet: (m, s) => `Hi ${m.name}, we haven't seen you at ${s.name} for a while. ${m.stamps ? `Your card is still here with ${m.stamps} ${m.stamps === 1 ? 'stamp' : 'stamps'} on it. ` : ''}Want to come in this week?`,
    free: (m, s) => `Hi ${m.name}, your card at ${s.name} is full. Your next visit is free! When would you like to come in?`,
    bday: (m, s) => `Happy birthday, ${m.name}! From all of us at ${s.name}. Want to look sharp for it? Reply to pick a time.`,
    stop: 'Your card (you can turn reminders off here):', card: (m, s) => `Hi ${m.name}, here is your loyalty card at ${s.name}:`,
  },
};
const cardUrl = (base, shop, m) => `${base}/loyalty/card?s=${shop.id}&c=${m.id}`;
export function message(base, shop, m, kind) {
  const T = MSG[m.lang] || MSG.en, d = m.visits[0] ? Math.floor((Date.now() - m.visits[0].t) / DAY) : 0;
  const text = kind === 'card' ? `${T.card(m, shop)} ${cardUrl(base, shop, m)}` : `${T[kind](m, shop, d)}\n\n${T.stop} ${cardUrl(base, shop, m)}`;
  return { text, url: m.phone ? `https://wa.me/${m.phone}?text=${encodeURIComponent(text)}` : null };
}
function daysToBirthday(shop, m, now) {
  if (!m.bday) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: shop.tz }).format(new Date(now)); // yyyy-mm-dd at the shop
  const t0 = Date.parse(today), y = Number(today.slice(0, 4));
  for (const yy of [y, y + 1]) { const t = Date.parse(`${yy}-${m.bday}`); if (t >= t0) return Math.round((t - t0) / DAY); }
  return null;
}
export function comeback(base, shop, members, now = Date.now()) {
  const out = { free: [], due: [], quiet: [], bday: [] };
  for (const m of members) {
    if (m.noMsg || (m.msgs?.[0] && now - m.msgs[0].t < QUIET_AFTER_MSG)) continue;
    const row = (k, extra) => out[k].push({ code: m.code, name: m.name, stamps: m.stamps, sample: !!m.sample, days: m.visits[0] ? Math.floor((now - m.visits[0].t) / DAY) : null, usual: m.visits.length >= 3 ? rhythm(shop, m) : null, ...extra, ...message(base, shop, m, k) });
    const b = daysToBirthday(shop, m, now);
    if (b != null && b <= 7) { row('bday', { in: b }); continue; } // one message per person, whichever matters most
    if (!m.visits[0]) continue;
    const d = (now - m.visits[0].t) / DAY, usual = rhythm(shop, m);
    if (isFree(shop, m) && d >= 7) row('free');
    else if (d >= Math.max(shop.quietDays, usual * 2)) row('quiet');
    else if (d >= usual) row('due');
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.in ?? 0) - (b.in ?? 0) || (a.days ?? 0) - (b.days ?? 0));
  return out;
}

export async function ownerView(env, shop, base, now = Date.now()) {
  const members = await all(env, shop);
  const [log] = await rx(env, [['LRANGE', K(shop.id, 'log'), '0', '29']]);
  const since = now - 30 * DAY;
  let returning = 0, returnVisits = 0, first = 0, backMoney = 0, back = 0, free = 0;
  const ratings = [], notes = [];
  for (const m of members) m.visits.forEach((v, i) => {
    // A visit counts as "returning" when the same person had been in before.
    const isFirst = i === m.visits.length - 1 && m.total <= m.visits.length;
    if (v.t >= since) {
      if (v.free) free++;
      if (isFirst) first += v.p; else { returning += v.p; returnVisits++; }
      // Came in within 14 days of a reminder, and it was their first visit after it.
      const msg = (m.msgs || []).find(x => x.t < v.t && v.t - x.t <= 14 * DAY);
      if (msg && !m.visits.some(o => o.t > msg.t && o.t < v.t)) { back++; backMoney += v.p; }
    }
    if (v.stars) { ratings.push(v.stars); if (v.note) notes.push({ t: v.t, name: m.name, stars: v.stars, note: v.note, by: v.by, sample: !!m.sample }); }
  });
  return {
    members: members.length, joined30: members.filter(m => m.joined >= since).length, sample: members.filter(m => m.sample).length,
    returning, returnVisits, first, back, backMoney, free,
    sent30: members.reduce((n, m) => n + (m.msgs || []).filter(x => x.t >= since).length, 0),
    rating: ratings.length ? { avg: +(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1), n: ratings.length } : null,
    notes: notes.sort((a, b) => b.t - a.t).slice(0, 20), lists: comeback(base, shop, members, now),
    log: (log || []).map(parse).filter(Boolean),
    people: members.map(m => ({ code: m.code, name: m.name, phone: m.phone, sample: !!m.sample, stamps: m.stamps, total: m.total, joined: m.joined, last: m.visits[0]?.t || null, noMsg: m.noMsg }))
      .sort((a, b) => (b.last || b.joined) - (a.last || a.joined)),
  };
}

// ---------- pitch demo: the prospect's own shop name on a working card ----------
const NAMES = ['Rizky', 'Dimas', 'Bayu', 'Fajar', 'Andre', 'Kevin', 'Yoga', 'Galih', 'Reza', 'Arif', 'Hendra', 'Ilham', 'Bima', 'Eko', 'Raka', 'Surya', 'Daniel', 'Teguh', 'Wahyu', 'Farhan', 'Aldi', 'Rama', 'Jason', 'Ivan'];
export async function makeDemo(env, b) {
  const country = COUNTRIES[b.country] ? b.country : 'ID', co = COUNTRIES[country];
  const name = clean(b.name, 40); if (!name) fail('name_required');
  const id = 'demo-' + rid(12);
  const google = b.google ? cleanGoogle(b.google) || fail('bad_google') : null;
  const cfg = { name, country, google, ink: INKS.includes(b.ink) ? b.ink : INKS[0], every: [5, 6, 8, 10].includes(Number(b.every)) ? Number(b.every) : 10,
    services: DEMO_SERVICES.map(([k, i, e], n) => ({ k, id: i, en: e, price: co.prices[n] })) };
  const shop = shape(id, cfg), now = Date.now(), ms = [];
  NAMES.forEach((nm, i) => {
    const gap = 15 + (i * 7) % 16;                                             // comes every 15 to 30 days
    const away = [2, 5, 9, 12, gap + 2, gap + 6, gap + 4, 70 + i][i % 8];      // some recent, some due, some gone quiet
    const n = 2 + (i * 5) % 9, visits = [];
    for (let j = 0; j < n; j++) {
      const sv = cfg.services[(i + j) % 7 === 0 ? 2 : (i + j) % 3 === 0 ? 1 : 0];
      visits.push({ id: rid(8), t: now - (away + j * gap) * DAY - ((i * 37 + j * 53) % 240) * 60000, s: sv.k, p: sv.price, by: ['Agus', 'Deni', 'Riko'][(i + j) % 3], free: false, was: 0 });
    }
    let st = 0; for (const v of [...visits].reverse()) { v.was = st; if (st >= cfg.every - 1) { v.free = true; v.p = 0; st = 0; } else st++; }
    if (i % 3 === 0) visits[0].stars = [5, 5, 4, 5, 3, 5, 4, 5][i / 3 % 8];
    if (i === 12) visits[0].note = shop.lang === 'id' ? 'Hasilnya bagus, tapi nunggunya hampir satu jam.' : 'Good cut, but I waited almost an hour.';
    const msgs = i % 8 < 2 && n > 2 ? [{ t: visits[0].t - 3 * DAY, k: 'due' }] : [];
    const bd = i === 9 ? new Date(now + 3 * DAY).toISOString().slice(5, 10) : null;
    ms.push({ id: rid(20), code: rid(7), name: nm, phone: null, sample: true, bday: bd, lang: shop.lang, joined: visits[n - 1].t, consentAt: null, noMsg: false, stamps: st, visits, total: n, msgs });
  });
  const flat = ms.flatMap(m => [m.id, JSON.stringify(m)]), codes = ms.flatMap(m => [m.code, m.id]);
  await rx(env, [['SET', K(id, 'cfg'), JSON.stringify(cfg), 'EX', String(DEMO_TTL)], ['HSET', K(id, 'm'), ...flat], ['HSET', K(id, 'code'), ...codes], ...keep(shop)]);
  return shop;
}
