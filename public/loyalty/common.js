import { html, render, useState, useEffect, useRef } from '/vendor/htm-preact.js';
import { qrcode } from '/vendor/qrcode.js';
export { html, render, useState, useEffect, useRef };

export const q = new URLSearchParams(location.search);
export const S = q.get('s') || '';
export const mem = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let lang = 'en';
export const setL = l => { lang = l; document.documentElement.lang = l; };
export const t = (en, id) => lang === 'id' ? id : en;
export const L = () => lang;
export const loc = () => lang === 'id' ? 'id-ID' : 'en-GB';

const ERR = {
  offline: ['No connection. Check the internet and try again.', 'Tidak ada koneksi. Cek internet lalu coba lagi.'],
  no_shop: ['This card link has expired or is wrong. Ask the shop for a new one.', 'Link ini sudah tidak berlaku. Minta link baru ke tempat cukur.'],
  not_found: ['No card found for that.', 'Kartu tidak ditemukan.'],
  name_required: ['Type a name first.', 'Isi nama dulu.'],
  bad_phone: ['That number looks too short. Check it and try again.', 'Nomornya sepertinya kurang. Cek lagi ya.'],
  consent_required: ['Tick the box so the shop may keep your number.', 'Centang dulu persetujuannya, supaya nomor kamu boleh disimpan.'],
  already_member: ['This number already has a card. Ask the staff to send you the link.', 'Nomor ini sudah punya kartu. Minta staf kirim ulang linknya.'],
  just_stamped: ['Already stamped for this visit.', 'Kunjungan ini sudah dicap.'],
  too_late: ['Too late to undo here. Ask the owner.', 'Sudah lewat waktunya. Minta pemilik untuk membatalkan.'],
  busy: ['Another phone is changing this card. Try again.', 'Kartu ini sedang dibuka di HP lain. Coba lagi.'],
  wrong_pin: ['Wrong PIN.', 'PIN salah.'], owner_only: ['That needs the owner PIN.', 'Perlu PIN pemilik.'],
  locked: ['Too many tries. Wait 15 minutes.', 'Terlalu banyak percobaan. Tunggu 15 menit.'],
  pins_not_set: ['Sign-in is off until this shop\u2019s PINs are set.', 'Belum bisa masuk: PIN toko belum diatur.'],
  slow_down: ['Too many tries from this connection. Wait a while.', 'Terlalu banyak percobaan. Tunggu sebentar.'],
  bad_google: ['Paste a link from Google Maps or your Google review page.', 'Tempel link dari Google Maps atau halaman ulasan Google.'],
  nothing_to_undo: ['There is no stamp to undo.', 'Tidak ada cap untuk dibatalkan.'], opted_out: ['This customer turned reminders off.', 'Pelanggan ini mematikan pengingat.'],
};
export const say = e => { const m = ERR[e?.code]; return m ? t(...m) : t('Something went wrong. Try again.', 'Ada kendala. Coba lagi.'); };

export async function api(method, body) {
  let r, d;
  try {
    r = await fetch('/api/loyalty' + (method === 'GET' ? '?' + new URLSearchParams({ s: S, ...body }) : ''),
      method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ s: S, ...body }) });
    d = await r.json();
  } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
  if (!r.ok) throw Object.assign(new Error(d.error), { code: d.error, data: d });
  return d;
}
export const get = b => api('GET', b), post = b => api('POST', b);

export function dress(shop) { // put on the shop's colour
  document.documentElement.style.setProperty('--ink', shop.ink);
  document.querySelector('meta[name=theme-color]').content = shop.ink;
}
export const money = (n, cur) => new Intl.NumberFormat(cur === 'IDR' ? 'id-ID' : 'en-GB', { style: 'currency', currency: cur, maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: 0 }).format(n);
export const day = (ms, tz, o = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(loc(), { timeZone: tz, ...o }).format(new Date(ms));
export const spaced = c => c.toUpperCase().replace(/^(...)(....)$/, '$1 $2');

export function QR({ text, label }) {
  const g = qrcode(0, 'M'); g.addData(text); g.make();
  const n = g.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (g.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return html`<svg class="qr" viewBox=${`0 0 ${n + 4} ${n + 4}`} role="img" aria-label=${label} shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d=${d} fill="#000"/></svg>`;
}
export const Lang = ({ langs, onPick }) => langs.length < 2 ? null : html`<div class="lang" role="group" aria-label="Language">${['id', 'en'].map(l => html`<button type="button" aria-pressed=${String(lang === l)} onClick=${() => onPick(l)}>${l.toUpperCase()}</button>`)}</div>`;
export const Demo = ({ shop }) => shop?.demo ? html`<p class="demo-tag">${t('Demo by Arcwise Studios. Anything you enter is deleted 3 days after the last use.', 'Demo oleh Arcwise Studios. Data yang diisi terhapus 3 hari setelah terakhir dipakai.')}</p>` : null;
export const go = (sel, App) => render(html`<${App}/>`, document.querySelector(sel));

export function Login({ shop, want, onIn }) {
  const [pin, setPin] = useState(''), [by, setBy] = useState(mem.get('ly:by') || ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await post({ action: 'login', pin, by, want }); mem.set('ly:by', by); onIn(); } catch (x) { setErr(say(x)); setPin(''); }
    setBusy(false);
  };
  return html`<main class="page"><form class="stack" onSubmit=${submit} style="padding-top:8vh">
    <div><h1>${shop.name}</h1><p class="soft" style="margin-top:8px">${want === 'owner' ? t('Owner view', 'Halaman pemilik') : t('Staff: add stamps', 'Staf: beri cap')}</p></div>
    ${want !== 'owner' && html`<label class="f">${t('Your name', 'Nama kamu')}<input class="in" value=${by} onInput=${e => setBy(e.target.value)} autocomplete="given-name" maxlength="30" required/></label>`}
    <label class="f">PIN<input class="in" type="password" inputmode="numeric" autocomplete="off" value=${pin} onInput=${e => setPin(e.target.value)} required/></label>
    ${shop.demo && html`<p class="small soft">${t('Demo PIN', 'PIN demo')}: ${want === 'owner' ? '2222' : '1111'}</p>`}
    ${err && html`<p class="err" role="alert">${err}</p>`}
    <button class="btn" disabled=${busy}>${t('Sign in', 'Masuk')}</button>
  </form></main>`;
}
