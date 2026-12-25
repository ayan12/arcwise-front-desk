// Run: node --test test/loyalty.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../api/loyalty.js';
import { fakeRedis } from './fake-redis.mjs';
import { LOYALTY_SHOPS } from '../clients/loyalty.js';
import * as L from '../lib/loyalty.js';

let R; const O = 'https://x.app';
globalThis.fetch = (...a) => R.fetch(...a);
const env = { KV_REST_API_URL: 'https://db', KV_REST_API_TOKEN: 't' };
const call = async (method, body, cookie, h = {}) => {
  const u = O + '/api/loyalty' + (method === 'GET' ? '?' + new URLSearchParams(body) : '');
  const r = await api(new Request(u, { method, headers: { origin: O, host: 'x.app', 'x-real-ip': '1.1.1.1', ...(cookie ? { cookie } : {}), ...h }, body: method === 'POST' ? JSON.stringify(body) : undefined }));
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) };
};
const post = (b, c, h) => call('POST', b, c, h), get = (b, c) => call('GET', b, c);
async function setup() {
  R = fakeRedis(); process.env = { ...env };
  const s = (await post({ action: 'demo', name: 'Potluck', country: 'ID' })).shop.id;
  const staff = (await post({ action: 'login', s, pin: '1111', by: 'Agus' })).cookie, owner = (await post({ action: 'login', s, pin: '2222' })).cookie;
  const c = (await post({ action: 'join', s, name: 'Ayan', phone: '0812 3456 7890', consent: true })).c;
  const code = (await get({ action: 'card', s, c })).card.code;
  return { s, staff, owner, c, code };
}
const age = async (s, c, ms) => { const k = `ly:${s}:m`, m = JSON.parse(R.db.get(k).get(c)); m.visits.forEach(v => { v.t -= ms; }); (m.msgs || []).forEach(v => { v.t -= ms; }); R.db.get(k).set(c, JSON.stringify(m)); };

test('ten visits: nine stamps, the tenth is free, then the card restarts', async () => {
  const x = await setup(); let r;
  for (let i = 0; i < 9; i++) { r = await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff); assert.equal(r.status, 200); assert.equal(r.free, false); await age(x.s, x.c, L.DAY); }
  assert.equal(r.member.stamps, 9); assert.equal(r.member.free, true);
  assert.equal((await get({ action: 'card', s: x.s, c: x.c })).card.dates.length, 9);
  r = await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff);
  assert.equal(r.free, true); assert.equal(r.member.stamps, 0);
});
test('no double stamp in one visit; only the owner can override', async () => {
  const x = await setup(), b = { action: 'stamp', s: x.s, code: x.code, service: 'cut' };
  await post(b, x.staff);
  assert.equal((await post(b, x.staff)).error, 'just_stamped');
  assert.equal((await post({ ...b, force: true }, x.staff)).error, 'just_stamped');
  assert.equal((await post({ ...b, force: true }, x.owner)).status, 200);
});
test('two phones stamping at the same moment give one stamp', async () => {
  const x = await setup(), b = { action: 'stamp', s: x.s, code: x.code, service: 'cut' };
  const rs = await Promise.all([post(b, x.staff), post(b, x.staff), post(b, x.staff)]);
  assert.equal(rs.filter(r => r.status === 200).length, 1);
  assert.equal((await get({ action: 'member', s: x.s, code: x.code }, x.staff)).member.stamps, 1);
});
test('customers cannot stamp themselves, and staff cannot see owner numbers', async () => {
  const x = await setup();
  assert.equal((await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' })).status, 401);
  assert.equal((await get({ action: 'owner', s: x.s }, x.staff)).error, 'owner_only');
  assert.equal((await post({ action: 'paper', s: x.s, code: x.code, n: 8 }, x.staff)).error, 'owner_only');
});
test('a sign-in for one shop is useless at another', async () => {
  const x = await setup(), y = (await post({ action: 'demo', name: 'Other', country: 'MY' })).shop.id;
  const forged = x.owner.replace(/^ly_[^=]+/, 'ly_' + y.replace('-', '_'));
  assert.equal((await get({ action: 'owner', s: y }, forged)).status, 401);
});
test('joining needs consent, a real number, and never reveals an existing card', async () => {
  const x = await setup(), j = { action: 'join', s: x.s, name: 'B', phone: '081299998888' };
  assert.equal((await post(j)).error, 'consent_required');
  assert.equal((await post({ ...j, consent: true, phone: '123' })).error, 'bad_phone');
  const dup = await post({ ...j, consent: true, phone: '+62 812 3456 7890' });
  assert.equal(dup.error, 'already_member'); assert.equal(dup.c, undefined);
});
test('phone numbers land in one shape', () => {
  const id = { cc: '62' }, uk = { cc: '44' };
  for (const p of ['081234567890', '+62 812-3456-7890', '6281234567890', '81234567890', '006281234567890']) assert.equal(L.normPhone(id, p), '6281234567890');
  assert.equal(L.normPhone(uk, '07700 900123'), '447700900123');
});
test('undo gives back the exact card, including a free visit', async () => {
  const x = await setup();
  await post({ action: 'paper', s: x.s, code: x.code, n: 9 }, x.owner);
  assert.equal((await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff)).free, true);
  assert.equal((await post({ action: 'undo', s: x.s, code: x.code }, x.staff)).member.stamps, 9);
  await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff); await age(x.s, x.c, 20 * 60000);
  assert.equal((await post({ action: 'undo', s: x.s, code: x.code }, x.staff)).error, 'too_late');
  assert.equal((await post({ action: 'undo', s: x.s, code: x.code }, x.owner)).status, 200);
});
test('comeback list: due, then silent after a message, then counted when they return', async () => {
  const x = await setup(), has = async k => (await get({ action: 'owner', s: x.s }, x.owner)).lists[k].some(r => r.code === x.code);
  await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff);
  assert.equal(await has('due'), false);
  await age(x.s, x.c, 22 * L.DAY); assert.equal(await has('due'), true);
  const before = await get({ action: 'owner', s: x.s }, x.owner);
  assert.match(before.lists.due.find(r => r.code === x.code).url, /^https:\/\/wa\.me\/6281234567890\?text=/);
  await post({ action: 'contacted', s: x.s, code: x.code, kind: 'due' }, x.owner); assert.equal(await has('due'), false);
  await age(x.s, x.c, 2 * L.DAY); await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff);
  const after = await get({ action: 'owner', s: x.s }, x.owner);
  assert.equal(after.back, before.back + 1); assert.equal(after.backMoney, before.backMoney + 80000);
});
test('reminders off means off', async () => {
  const x = await setup(); await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff); await age(x.s, x.c, 80 * L.DAY);
  await post({ action: 'pause', s: x.s, c: x.c, off: true });
  const o = await get({ action: 'owner', s: x.s }, x.owner);
  assert.equal(Object.values(o.lists).flat().some(r => r.code === x.code), false);
  assert.equal((await post({ action: 'contacted', s: x.s, code: x.code, kind: 'due' }, x.owner)).error, 'opted_out');
});
test('delete removes every trace, and the number can join again', async () => {
  const x = await setup(); await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff);
  await post({ action: 'forget', s: x.s, c: x.c });
  const dump = JSON.stringify([...R.db].map(([k, v]) => [k, v instanceof Map ? [...v] : v]));
  assert.equal(dump.includes('6281234567890') || dump.includes('Ayan'), false);
  assert.equal((await post({ action: 'join', s: x.s, name: 'Ayan', phone: '081234567890', consent: true })).status, 200);
});
test('the Google button is the same for 1 star and 5 stars', async () => {
  const x = await setup(); await post({ action: 'stamp', s: x.s, code: x.code, service: 'cut' }, x.staff);
  const v = (await get({ action: 'card', s: x.s, c: x.c })).card.ask.visit, links = [];
  for (const stars of [1, 5]) { await post({ action: 'rate', s: x.s, c: x.c, visit: v, stars }); links.push((await get({ action: 'card', s: x.s, c: x.c })).shop.google); }
  assert.equal(links[0], links[1]); assert.ok(links[0]);
});
test('review link must be Google', () => {
  assert.equal(L.cleanGoogle('https://google.com.evil.io/x'), null); assert.equal(L.cleanGoogle('javascript:alert(1)'), null);
  assert.ok(L.cleanGoogle('https://search.google.com/local/writereview?placeid=abc'));
});
test('PIN guessing locks, and a real shop without PINs stays shut', async () => {
  const x = await setup(); let r; for (let i = 0; i < 12; i++) r = await post({ action: 'login', s: x.s, pin: '0000' }, null, { 'x-real-ip': '7.7.7.7' });
  assert.equal(r.error, 'locked');
  LOYALTY_SHOPS.real = { name: 'Real', country: 'ID', ink: '#1256A8', services: [{ k: 'cut', id: 'x', en: 'x', price: 1 }] };
  assert.equal((await post({ action: 'login', s: 'real', pin: '1111' })).error, 'pins_not_set');
  process.env.LY_PINS_REAL = '4821:9035'; assert.equal((await post({ action: 'login', s: 'real', pin: '9035' })).role, 'owner'); delete LOYALTY_SHOPS.real;
});
test('phone numbers and secret card links never reach the staff list', async () => {
  const x = await setup(), r = await get({ action: 'find', s: x.s, q: 'ayan' }, x.staff);
  assert.equal(r.list.length, 1); const t = JSON.stringify(r); assert.equal(t.includes('6281234567890') || t.includes(x.c), false);
});
