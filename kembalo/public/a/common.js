import { html, render, useState, useEffect, useRef } from '/a/preact.js';
import { qrcode } from '/a/qrcode.js';
export { html, render, useState, useEffect, useRef };

const path = location.pathname.split('/').filter(Boolean);
export const S = path[0] === 'c' ? '' : path[0] || '', KEY = path[0] === 'c' ? path[1] : '';
export const mem = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let lang = 'en';
export const setL = l => { lang = l; document.documentElement.lang = l; }, L = () => lang, t = (en, id) => lang === 'id' ? id : en, loc = () => lang === 'id' ? 'id-ID' : 'en-GB';
export const low = x => x ? x[0].toLowerCase() + x.slice(1) : '';

const ERR = {
  offline: ['No connection. Check the internet and try again.', 'Tidak ada koneksi. Cek internet lalu coba lagi.'], no_shop: ['This shop was not found. Ask for a new link.', 'Toko tidak ditemukan. Minta link baru.'], not_found: ['No card found for that.', 'Kartu tidak ditemukan.'],
  name_required: ['Fill in the name.', 'Isi namanya dulu.'], bad_phone: ['That number looks wrong. Check it and try again.', 'Nomornya sepertinya salah. Cek lagi ya.'], consent_required: ['Tick the box so the shop may keep your number.', 'Centang dulu persetujuannya, supaya nomor kamu boleh disimpan.'],
  already_member: ['This number already has a card. Ask the staff to send you the link.', 'Nomor ini sudah punya kartu. Minta staf kirim ulang linknya.'], just_visited: ['This visit is already saved.', 'Kunjungan ini sudah tersimpan.'], try_again: ['The card just changed on another phone. Try again.', 'Kartu baru saja berubah di HP lain. Coba lagi.'],
  too_late: ['Too late to change that here. Ask the owner.', 'Sudah lewat waktunya. Minta pemilik untuk mengubah.'], wrong_pin: ['Wrong PIN.', 'PIN salah.'], owner_only: ['That needs the owner PIN.', 'Perlu PIN pemilik.'], slow_down: ['Too many tries. Wait 15 minutes.', 'Terlalu banyak percobaan. Tunggu 15 menit.'],
  pins_not_set: ['Sign-in is off until this shop has PINs.', 'Belum bisa masuk: PIN toko belum dibuat.'], paused: ['This shop is paused. Cards are safe. Contact Kembalo to switch it back on.', 'Toko ini sedang dijeda. Kartu tetap aman. Hubungi Kembalo untuk mengaktifkan lagi.'], need_service: ['Choose at least one service.', 'Pilih minimal satu layanan.'], need_branch: ['Choose the branch first.', 'Pilih cabang dulu.'],
  wrong_reward: ['The free visit doesn’t cover these services.', 'Gratisnya tidak berlaku untuk layanan ini.'], no_reward: ['There is no free visit on this card.', 'Belum ada gratis di kartu ini.'], nothing_to_undo: ['There is nothing to undo.', 'Tidak ada yang bisa dibatalkan.'], opted_out: ['This customer turned reminders off.', 'Pelanggan ini mematikan pengingat.'],
  bad_google: ['Paste a link from Google Maps or your Google review page.', 'Tempel link dari Google Maps atau halaman ulasan Google.'], bad_price: ['Check the price.', 'Cek harganya.'], bad_number: ['Check the number of stamps.', 'Cek jumlah capnya.'], bad_days: ['Reminder days must be between 3 and 365.', 'Pengingat harus antara 3 dan 365 hari.'],
  one_reward: ['Choose one service as the free one.', 'Pilih satu layanan yang gratis.'], need_earning: ['At least one service must earn a stamp.', 'Minimal satu layanan harus dapat cap.'], demo_only: ['PINs are fixed in the demo.', 'PIN tidak bisa diubah di demo.'],
  address_taken: ['Another shop already uses that web address. Choose a different one.'], bad_address: ['Web address: at least 3 letters or numbers, and not a reserved word.'], wrong_password: ['Wrong password.'], not_ready: ['Not set up yet: the secrets are missing in Cloudflare.'],
};
export const say = e => { const m = ERR[e?.code]; return m ? t(m[0], m[1] || m[0]) : t('Something went wrong. Try again.', 'Ada kendala. Coba lagi.'); };
export async function api(method, b) {
  const base = KEY ? { k: KEY } : S && S !== 'admin' ? { s: S } : {}; let r, d;
  try { r = await fetch('/api' + (method === 'GET' ? '?' + new URLSearchParams({ ...base, ...b }) : ''), method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...base, ...b }) }); d = await r.json(); } catch { throw Object.assign(new Error('offline'), { code: 'offline' }); }
  if (!r.ok) throw Object.assign(new Error(d.error), { code: d.error, data: d }); return d;
}
export const get = b => api('GET', b), post = b => api('POST', b);
export const dress = ink => { document.documentElement.style.setProperty('--ink', ink); document.querySelector('meta[name=theme-color]').content = ink; };
export const money = (n, cur) => new Intl.NumberFormat(cur === 'IDR' ? 'id-ID' : 'en-GB', { style: 'currency', currency: cur, maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: 0 }).format(n).replace(/\u00a0/g, ' ');
export const day = (ms, tz, o = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(loc(), { timeZone: tz, ...o }).format(new Date(ms));
export const spaced = c => c.toUpperCase().replace(/^(...)(....)$/, '$1 $2');
export const go = App => render(html`<${App}/>`, document.getElementById('app'));
export const Err = ({ e }) => e ? html`<p class="err" role="alert">${e}</p>` : null;
export const Wait = ({ e }) => html`<main class="page"><p role="status">${e || 'Loading\u2026'}</p></main>`;
export const Lang = ({ langs, onPick }) => langs.length < 2 ? null : html`<div class="lang" role="group" aria-label="Language">${['id', 'en'].map(l => html`<button type="button" aria-pressed=${String(lang === l)} onClick=${() => onPick(l)}>${l.toUpperCase()}</button>`)}</div>`;
export const Demo = ({ shop }) => shop?.demo ? html`<p class="demo-tag">${t('Kembalo demo. Anything you enter is deleted 3 days after the last use.', 'Demo Kembalo. Data yang diisi terhapus 3 hari setelah terakhir dipakai.')}</p>` : null;
// The mark: a stamp ring that comes back round to its start.
export const Mark = () => html`<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5"><path d="M33.500 13A15.500 15.500 0 1 0 35.500 20"/><path d="M35.500 4v10h-10" stroke-linejoin="miter"/></svg>`;

export function QR({ text, label }) {
  const g = qrcode(0, 'M'); g.addData(text); g.make(); const n = g.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (g.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return html`<svg class="qr" viewBox=${`0 0 ${n + 4} ${n + 4}`} role="img" aria-label=${label} shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d=${d} fill="#000"/></svg>`;
}
// A rubber date stamp: shop name round the edge, visit date across the middle.
export function Stamp({ ms, name, tz, i }) {
  const d = ms ? day(ms, tz, { day: 'numeric' }) : '', m = ms ? day(ms, tz, { month: 'short' }).slice(0, 3).toUpperCase() : '', id = 'arc' + i, up = (name || 'KEMBALO').toUpperCase().slice(0, 20);
  return html`<svg viewBox="0 0 100 100" style=${`rotate:${[-14, 9, -5, 17, -9, 6, -18, 12, -3][i % 9]}deg`} aria-hidden="true" fill="none" stroke="currentColor"><circle cx="50" cy="50" r="45" stroke-width="4.5" stroke-dasharray=${`${96 - (i % 9) * 4} 1.500 ${70 + (i % 9) * 5} 1 40 2`} opacity=".92"/><circle cx="50" cy="50" r="29" stroke-width="1.8" stroke-dasharray=${`60 ${2 + i % 3} 90 1`}/><defs><path id=${id} d="M50 50m-34.500 0a34.500 34.500 0 1 1 69 0a34.500 34.500 0 1 1 -69 0"/></defs>
    <g fill="currentColor" stroke="none" font-family="Barlow Condensed" font-weight="700" text-anchor="middle"><text font-size="11"><textPath href=${'#' + id} startOffset="25%" textLength=${Math.min(100, up.length * 7.4)}>${up}</textPath></text>${ms ? html`<text x="50" y="55" font-size="30">${d}</text><text x="50" y="70" font-size="15">${m}</text>` : html`<path d="M38 51l8 8 16-18" fill="none" stroke="currentColor" stroke-width="6"/>`}</g></svg>`;
}
export const Grid = ({ needed, stamps, dates, name, tz, full, land }) => html`<div class=${`grid n${needed + 1}`} role="img" aria-label=${`${stamps}/${needed}`}>${Array.from({ length: needed + 1 }, (_, i) => i === needed ? html`<div class=${`cell gift ${full ? 'ready' : ''}`} key="g">${t('Free', 'Gratis')}</div>` : i < stamps ? html`<div class=${`cell on ${i === land ? 'land' : ''}`} key=${'s' + i}><${Stamp} ms=${dates[i]} name=${name} tz=${tz} i=${i}/></div>` : html`<div class="cell" key=${'e' + i}>${i + 1}</div>`)}</div>`;
export const offer = (needed, reward) => t(`${needed} stamps, then a free ${low(reward)}`, `${needed} cap, lalu gratis ${low(reward)}`);

export function Login({ shop, want, onIn }) {
  const [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { await post({ do: 'login', pin, want }); onIn(); } catch (x) { setErr(say(x)); setPin(''); } setBusy(false); };
  return html`<main class="page"><form class="stack" onSubmit=${submit} style="padding-top:8vh"><div><h1>${shop.name}</h1><p class="soft" style="margin-top:8px">${want === 'owner' ? t('Owner view', 'Halaman pemilik') : t('Staff screen', 'Layar staf')}</p></div>
    <label class="f">PIN<input class="in" type="password" inputmode="numeric" autocomplete="off" value=${pin} onInput=${e => setPin(e.target.value)} required/></label>${shop.demo && html`<p class="small soft">${t('Demo PIN', 'PIN demo')}: ${want === 'owner' ? '222222' : '111111'}</p>`}<${Err} e=${err}/><button class="btn" disabled=${busy}>${t('Sign in', 'Masuk')}</button></form></main>`;
}
export const Inks = ({ inks, value, onPick }) => html`<fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:600;padding:0;margin-bottom:8px">${t('Card colour', 'Warna kartu')}</legend><div class="inks">${inks.map((k, i) => html`<label><input type="radio" name="ink" checked=${value === k} onChange=${() => onPick(k)} aria-label=${['Blue', 'Red', 'Green', 'Black', 'Purple', 'Brown', 'Pink', 'Teal'][i]}/><i style=${`background:${k}`}></i></label>`)}</div></fieldset>`;
