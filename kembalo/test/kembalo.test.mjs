// Run: node --test test/
import test from 'node:test'; import assert from 'node:assert/strict';
import worker from '../src/worker.js'; import * as K from '../src/core.js'; import { fakeD1 } from './d1.mjs';
const O = 'https://kembalo.test'; let env;
const hit = async (m, body, ck, ip = '1.1.1.1') => { const r = await worker.fetch(new Request(O + '/api' + (m === 'GET' ? '?' + new URLSearchParams(body) : ''), { method: m, headers: { ...(m === 'POST' ? { origin: O } : {}), 'cf-connecting-ip': ip, ...(ck ? { cookie: ck } : {}) }, body: m === 'POST' ? JSON.stringify(body) : undefined }), env); return { status: r.status, ck: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) }; };
const post = (b, c, ip) => hit('POST', b, c, ip), get = (b, c) => hit('GET', b, c);
async function shop(o = {}) {
  env = { DB: fakeD1(), SECRET: 'x'.repeat(32), ADMIN_PASSWORD: 'long-enough-password' };
  const admin = (await post({ do: 'admin-in', password: 'long-enough-password' })).ck, r = await post({ do: 'admin-add', name: 'Potluck', type: 'barber', country: 'ID', needed: 3, ...o }, admin), s = r.shop.slug;
  const staff = (await post({ do: 'login', s, pin: r.pins.staff })).ck, owner = (await post({ do: 'login', s, pin: r.pins.owner })).ck;
  const k = (await post({ do: 'join', s, name: 'Ayan', phone: '081234567890', consent: true })).k, code = (await get({ do: 'card', k })).card.code;
  const sv = Object.fromEntries((await get({ do: 'me', s }, staff)).services.map(x => [x.name, x]));
  return { admin, s, id: r.id, pins: r.pins, staff, owner, k, code, cut: sv['Potong rambut'], fade: sv['Skin fade'], beard: sv['Rapikan jenggot'] };
}
const age = ms => { env.DB.raw.exec(`UPDATE visits SET t = t - ${ms}; UPDATE customers SET last = last - ${ms}; UPDATE messages SET t = t - ${ms};`); };
const go = (x, items, extra = {}, ck) => post({ do: 'visit', s: x.s, code: x.code, items: items.map(i => ({ id: i.id })), ...extra }, ck || x.staff);
const next = async (x, items, extra) => { const r = await go(x, items, extra); age(K.DAY); return r; };

test('only chosen services earn a stamp; a beard-only visit is saved without one', async () => {
  const x = await shop(); let r = await next(x, [x.beard]); assert.equal(r.stamped, false); assert.equal(r.c.stamps, 0); assert.equal(r.c.visits, 1);
  r = await next(x, [x.cut, x.beard]); assert.equal(r.stamped, true); assert.equal(r.c.stamps, 1); assert.equal(r.total, x.cut.price + x.beard.price);
});
test('the free one covers a plain haircut only', async () => {
  const x = await shop(); for (let i = 0; i < 3; i++) await next(x, [x.cut]);
  const card = (await get({ do: 'card', k: x.k })).card; assert.equal(card.full, true); assert.deepEqual(card.ready, ['Potong rambut']); assert.equal(card.dates.length, 3);
  assert.equal((await go(x, [x.fade], { useFree: true })).error, 'wrong_reward');
  let r = await next(x, [x.fade]); assert.equal(r.total, x.fade.price); assert.equal(r.stamped, true); assert.equal(r.c.free.name, 'Potong rambut'); assert.equal(r.c.stamps, 1); // pays, keeps the free one, new card starts
  r = await next(x, [x.cut, x.beard], { useFree: true }); assert.equal(r.total, x.beard.price); assert.equal(r.usedFree, true); assert.equal(r.stamped, false); assert.equal(r.c.free, null); assert.equal(r.c.stamps, 1);
  assert.equal((await go(x, [x.cut], { useFree: true })).error, 'no_reward');
});
test('changing the rule never moves the goal on a card already started', async () => {
  const x = await shop(); await next(x, [x.fade]);
  const st = await get({ do: 'settings', s: x.s }, x.owner);
  assert.equal((await post({ do: 'save', s: x.s, needed: 9, services: st.services.map(v => ({ ...v, earns: v.id === x.cut.id })) }, x.owner)).status, 200);
  let r = await next(x, [x.fade]); assert.equal(r.stamped, true); assert.equal(r.c.needed, 3);
  r = await next(x, [x.fade]); assert.ok(r.c.free); r = await next(x, [x.fade]); assert.equal(r.stamped, false); // the new card follows the new rule
  r = await next(x, [x.cut]); assert.equal(r.c.needed, 9);
});
test('settings need exactly one free service and one that earns', async () => {
  const x = await shop(), sv = (await get({ do: 'settings', s: x.s }, x.owner)).services, save = services => post({ do: 'save', s: x.s, services }, x.owner);
  assert.equal((await save(sv.map(v => ({ ...v, reward: 0 })))).error, 'one_reward'); assert.equal((await save(sv.map(v => ({ ...v, reward: 1 })))).error, 'one_reward');
  assert.equal((await save(sv.map(v => ({ ...v, earns: 0 })))).error, 'need_earning'); assert.equal((await post({ do: 'save', s: x.s, services: sv }, x.staff)).error, 'owner_only');
});
test('no double visit, also when three phones tap at once; owner can override', async () => {
  const x = await shop(), rs = await Promise.all([go(x, [x.cut]), go(x, [x.cut]), go(x, [x.cut])]);
  assert.equal(rs.filter(r => r.status === 200).length, 1); assert.equal((await go(x, [x.cut])).error, 'just_visited'); assert.equal((await go(x, [x.cut], { force: true })).error, 'just_visited');
  assert.equal((await go(x, [x.cut], { force: true }, x.owner)).c.stamps, 2);
});
test('undo restores the stamp, the full card and the free one', async () => {
  const x = await shop(), un = ck => post({ do: 'undo', s: x.s, code: x.code }, ck || x.staff);
  await next(x, [x.cut]); await next(x, [x.cut]); await go(x, [x.cut]); let c = (await un()).c; assert.equal(c.stamps, 2); assert.equal(c.free, null);
  await next(x, [x.cut]); await go(x, [x.cut], { useFree: true }); c = (await un()).c; assert.ok(c.free); assert.equal(c.visits, 3);
  await go(x, [x.cut], { useFree: true }); age(20 * 60000); assert.equal((await un()).error, 'too_late'); assert.ok((await un(x.owner)).c.free);
});
test('one card works at every branch, and staff must say which branch', async () => {
  const x = await shop(), st = await get({ do: 'settings', s: x.s }, x.owner);
  await post({ do: 'save', s: x.s, branches: [...st.branches, { name: 'Kemang' }] }, x.owner);
  const br = (await get({ do: 'me', s: x.s }, x.staff)).branches; assert.equal(br.length, 2);
  assert.equal((await go(x, [x.cut])).error, 'need_branch');
  await next(x, [x.cut], { b: br[0].id }); const r = await go(x, [x.cut], { b: br[1].id }); assert.equal(r.c.stamps, 2); assert.equal(r.c.last.branch, 'Kemang');
});
test('reminders follow the service, then the person’s own rhythm', async () => {
  const x = await shop({ needed: 9 }), due = async () => (await get({ do: 'owner', s: x.s }, x.owner)).lists.due.find(r => r.code === x.code);
  await go(x, [x.beard]); age(13 * K.DAY); assert.equal(await due(), undefined); age(2 * K.DAY); let d = await due(); assert.equal(d.service, 'Rapikan jenggot'); assert.match(d.url, /^https:\/\/wa\.me\/6281234567890\?text=/);
  for (let i = 0; i < 3; i++) { await go(x, [x.cut]); age(35 * K.DAY); } d = await due(); assert.equal(d.service, 'Potong rambut'); assert.equal(d.usual, 35);
});
test('no nagging about an extra someone dropped, nor days after a visit', async () => {
  const x = await shop({ needed: 9 }), due = async () => (await get({ do: 'owner', s: x.s }, x.owner)).lists.due.find(r => r.code === x.code);
  await go(x, [x.cut, x.beard]); age(30 * K.DAY); await go(x, [x.cut]); age(4 * K.DAY); assert.equal(await due(), undefined); // here 4 days ago
  age(6 * K.DAY); assert.equal(await due(), undefined); // beard was 40 days ago, dropped; the haircut is not due yet
  age(16 * K.DAY); assert.equal((await due()).service, 'Potong rambut');
});
test('a reminder is not repeated for 14 days, and a return after it is counted', async () => {
  const x = await shop(), own = () => get({ do: 'owner', s: x.s }, x.owner); await go(x, [x.cut]); age(30 * K.DAY);
  await post({ do: 'contacted', s: x.s, code: x.code, kind: 'due' }, x.owner); assert.equal((await own()).lists.due.length, 0);
  age(3 * K.DAY); await go(x, [x.cut]); const o = await own(); assert.equal(o.stats.back, 1); assert.equal(o.stats.backSum, x.cut.price); assert.equal(o.stats.returned, x.cut.price);
});
test('reminders off means off; delete leaves no trace of the person', async () => {
  const x = await shop(); await go(x, [x.cut]); age(40 * K.DAY); await post({ do: 'pause', k: x.k, off: true });
  assert.equal(Object.values((await get({ do: 'owner', s: x.s }, x.owner)).lists).flat().length, 0); assert.equal((await post({ do: 'contacted', s: x.s, code: x.code, kind: 'due' }, x.owner)).error, 'opted_out');
  await post({ do: 'forget', k: x.k }); const all = ['customers', 'cards', 'visits', 'messages', 'log'].map(t => JSON.stringify(env.DB.raw.prepare('SELECT * FROM ' + t).all())).join();
  assert.equal(/Ayan|6281234567890/.test(all) || all.includes(x.k), false); assert.equal((await post({ do: 'join', s: x.s, name: 'Ayan', phone: '081234567890', consent: true })).status, 200);
});
test('joining: consent, a real number, and an existing card is never revealed', async () => {
  const x = await shop(), j = { do: 'join', s: x.s, name: 'B', phone: '081299998888' }; assert.equal((await post(j)).error, 'consent_required'); assert.equal((await post({ ...j, consent: true, phone: '12' })).error, 'bad_phone');
  const r = await post({ ...j, consent: true, phone: '+62 812 3456 7890' }); assert.equal(r.error, 'already_member'); assert.equal(r.k, undefined);
});
test('shops are sealed off from each other', async () => {
  const x = await shop(), y = await post({ do: 'admin-add', name: 'Other Shop', type: 'nails', country: 'MY' }, x.admin);
  const forged = x.owner.replace(/^k_[^=]+/, 'k_' + y.id); assert.equal((await get({ do: 'owner', s: y.shop.slug }, forged)).status, 401);
  const st = await get({ do: 'settings', s: x.s }, x.owner); // another shop's service id is never overwritten
  const other = (await get({ do: 'admin-shop', id: y.id }, x.admin)).services[0]; await post({ do: 'save', s: x.s, services: [...st.services, { ...other, name: 'Stolen', reward: 0 }] }, x.owner);
  assert.equal((await get({ do: 'admin-shop', id: y.id }, x.admin)).services[0].name, other.name);
});
test('a new staff PIN signs staff out; wrong PINs lock', async () => {
  const x = await shop(), r = await post({ do: 'staff-pin', s: x.s }, x.owner); assert.match(r.pin, /^\d{6}$/); assert.equal((await get({ do: 'me', s: x.s }, x.staff)).status, 401); assert.equal((await get({ do: 'me', s: x.s }, r.ck)).status, 200);
  let e; for (let i = 0; i < 9; i++) e = await post({ do: 'login', s: x.s, pin: '000000' }, null, '9.9.9.9'); assert.equal(e.error, 'slow_down');
  assert.equal(JSON.stringify(env.DB.raw.prepare('SELECT * FROM shops').all()).includes(r.pin), false);
});
test('admin sees numbers, not people; pausing stops stamping but keeps cards and the download', async () => {
  const x = await shop(); await go(x, [x.cut]); const l = await get({ do: 'admin' }, x.admin); assert.equal(l.shops[0].customers, 1); assert.equal(l.shops[0].week, 1); assert.equal(JSON.stringify(l).includes('Ayan'), false);
  assert.equal((await get({ do: 'admin' }, x.owner)).status, 401); await post({ do: 'admin-status', id: x.id, status: 'paused' }, x.admin);
  assert.equal((await go(x, [x.cut])).error, 'paused'); assert.equal((await get({ do: 'card', k: x.k })).card.stamps, 1); assert.equal((await get({ do: 'export', s: x.s }, x.owner)).people.length, 1);
});
test('Google button is identical for every rating, and only Google links are accepted', async () => {
  const x = await shop(); await go(x, [x.cut]); const v = (await get({ do: 'card', k: x.k })).card.ask, g = []; for (const stars of [1, 5]) g.push((await post({ do: 'rate', k: x.k, visit: v, stars })).shop.google);
  assert.equal(g[0], g[1]); assert.equal((await post({ do: 'save', s: x.s, google: 'https://google.com.evil.io' }, x.owner)).error, 'bad_google');
});
test('other websites and missing secrets are refused', async () => {
  const x = await shop(); const r = await worker.fetch(new Request(O + '/api', { method: 'POST', headers: { origin: 'https://evil.io' }, body: '{"do":"demo"}' }), env); assert.equal(r.status, 403);
  env.SECRET = ''; assert.equal((await get({ do: 'shop', s: x.s })).status, 503);
});
test('demos of every type work and clean themselves up', async () => {
  await shop(); for (const type of ['barber', 'nails', 'hair', 'lashes', 'spa', 'pets', 'other']) { const r = await post({ do: 'demo', name: 'Try', type, country: 'GB' }); assert.equal(r.status, 200); const ck = (await post({ do: 'login', s: r.shop.slug, pin: r.pins.owner })).ck, o = await get({ do: 'owner', s: r.shop.slug }, ck); assert.ok(o.lists.due.length > 1, type); assert.ok(o.stats.returned > 0); }
  await K.wipeOldDemos(env.DB, Date.now() + 4 * K.DAY); assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM shops').get().n, 1); assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM items').get().n, 0); assert.equal(env.DB.raw.prepare('SELECT count(*) n FROM customers').get().n, 1);
});
