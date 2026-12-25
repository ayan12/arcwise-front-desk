import { html, useState, useEffect, useRef, S, q, mem, setL, t, L, get, post, say, dress, day, spaced, QR, Lang, Demo, go } from './common.js';
const C = q.get('c') || mem.get('ly:card:' + S) || '';

// A rubber date stamp in the shop's ink: the shop's name round the edge, the visit date across the middle.
function Stamp({ ms, shop, i }) {
  const d = ms ? day(ms, shop.tz, { day: 'numeric' }) : '', m = ms ? day(ms, shop.tz, { month: 'short' }).slice(0, 3).toUpperCase() : '';
  const turn = [-14, 9, -5, 17, -9, 6, -18, 12, -3][i % 9], id = 'a' + i, name = shop.name.toUpperCase().slice(0, 20);
  return html`<svg viewBox="0 0 100 100" style=${`rotate:${turn}deg`} aria-hidden="true" fill="none" stroke="currentColor">
    <circle cx="50" cy="50" r="45" stroke-width="4.5" stroke-dasharray=${`${96 - i * 4} 1.5 ${70 + i * 5} 1 40 2`} opacity=".92"/><circle cx="50" cy="50" r="29" stroke-width="1.8" stroke-dasharray=${`60 ${2 + i % 3} 90 1`}/>
    <defs><path id=${id} d="M50 50m-34.5 0a34.5 34.5 0 1 1 69 0a34.5 34.5 0 1 1 -69 0"/></defs>
    <g fill="currentColor" stroke="none" font-family="Barlow Condensed" font-weight="700" text-anchor="middle"><text font-size="11"><textPath href=${'#' + id} startOffset="25%" textLength=${Math.min(100, name.length * 7.4)}>${name}</textPath></text>
    ${ms ? html`<text x="50" y="55" font-size="30">${d}</text><text x="50" y="70" font-size="15">${m}</text>` : html`<text x="50" y="62" font-size="34">✓</text>`}</g></svg>`;
}
const Star = () => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l3 6.600 7.200.800-5.300 4.900 1.500 7.100L12 17.800l-6.400 3.600 1.500-7.100L1.800 9.400 9 8.600z"/></svg>`;

function Ask({ shop, visit, onDone }) {
  const [stars, setStars] = useState(0), [note, setNote] = useState(''), [sent, setSent] = useState(false), [err, setErr] = useState('');
  const rate = async (n, text) => { setErr(''); try { await post({ action: 'rate', c: C, visit, stars: n, ...(text != null ? { note: text } : {}) }); if (text != null) setSent(true); } catch (e) { setErr(say(e)); } };
  return html`<section class="paper"><h2>${t('How was your visit?', 'Gimana hasilnya?')}</h2>
    <div class="stars" role="group" aria-label=${t('Stars', 'Bintang')}>${[1, 2, 3, 4, 5].map(n => html`<button type="button" class=${n <= stars ? 'on' : ''} aria-label=${`${n}/5`} aria-pressed=${String(n === stars)} onClick=${() => { setStars(n); rate(n); }}><${Star}/></button>`)}</div>
    ${stars > 0 && html`<div class="stack" style="margin-top:12px">
      <a class="btn" href=${shop.google} target="_blank" rel="noopener">${t('Post a review on Google', 'Tulis ulasan di Google')}</a>
      ${sent ? html`<p role="status">${t('Sent to the owner. Thank you.', 'Terkirim ke pemilik. Terima kasih.')}</p>` : html`<label class="f">${t('Or tell the owner privately', 'Atau kasih tahu pemilik langsung')}<textarea class="in" maxlength="500" value=${note} onInput=${e => setNote(e.target.value)}></textarea></label>
      <div class="row"><button class="btn line sm" type="button" disabled=${!note.trim()} onClick=${() => rate(stars, note)}>${t('Send to the owner', 'Kirim ke pemilik')}</button><button class="text-btn" type="button" onClick=${onDone}>${t('Close', 'Tutup')}</button></div>`}
    </div>`}${err && html`<p class="err" role="alert">${err}</p>`}</section>`;
}

function App() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [land, setLand] = useState(-1), [news, setNews] = useState(q.get('new') ? 'new' : ''), [ask, setAsk] = useState(null), [gone, setGone] = useState(false), [sure, setSure] = useState(false);
  const seen = useRef(null), until = useRef(Date.now() + 180000);
  const take = r => {
    const c = r.card, p = seen.current;
    if (r.shop) { setL(c.lang); dress(r.shop); document.title = r.shop.name; }
    if (p && p.rev !== c.rev && c.total > p.total) { // a stamp just landed while they were looking
      until.current = Date.now() + 180000;
      if (c.stamps > p.stamps) { setLand(c.stamps - 1); setNews('stamp'); } else setNews('used');
      try { navigator.vibrate?.(60); } catch {}
    }
    if (!p || p.rev !== c.rev) setAsk(c.ask);
    seen.current = c; setErr(''); setD(o => ({ shop: r.shop || o.shop, card: c }));
  };
  const pull = () => get({ action: 'card', c: C }).then(take).catch(e => { if (!seen.current || e.code !== 'offline') setErr(say(e)); if (e.code === 'not_found') mem.set('ly:card:' + S, null); });
  useEffect(() => {
    if (C) mem.set('ly:card:' + S, C);
    history.replaceState(null, '', `/loyalty/card?s=${S}&c=${C}`); pull();
    const wake = () => { if (!document.hidden) { until.current = Date.now() + 180000; pull(); } };
    document.addEventListener('visibilitychange', wake);
    const iv = setInterval(() => { if (!document.hidden && Date.now() < until.current) pull(); }, 3500);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', wake); };
  }, []);
  if (gone) return html`<main class="page"><h1>${t('Card deleted', 'Kartu dihapus')}</h1><p style="margin-top:12px">${t('Your name, number and visits are gone.', 'Nama, nomor dan riwayat kunjungan kamu sudah dihapus.')}</p></main>`;
  if (!d) return html`<main class="page"><p role="status">${err || 'Loading\u2026'}</p></main>`;
  const { shop, card } = d, left = shop.every - 1 - card.stamps;
  const act = b => post({ c: C, ...b }).then(r => take({ ...r, shop })).catch(e => setErr(say(e)));
  return html`<div class="inked" style="min-height:100vh"><${Demo} shop=${shop}/><main class="page">
    <div class="top"><h1>${shop.name}</h1><${Lang} langs=${shop.langs} onPick=${l => { setL(l); act({ action: 'lang', lang: l }); }}/></div>
    <section class="paper" aria-live="polite">
      <h2>${news === 'used' ? t('That one was free. New card started.', 'Yang tadi gratis. Kartu baru dimulai.') : card.free ? t(`${card.name}, your next visit is free`, `${card.name}, kunjungan berikutnya gratis`) : left === 1 ? t('One more stamp, then a free visit', 'Satu cap lagi, lalu gratis') : t(`${left} more stamps, then a free visit`, `${left} cap lagi, lalu gratis`)}</h2>
      <div class=${`grid n${shop.every}`}>${Array.from({ length: shop.every }, (_, i) => i === shop.every - 1
        ? html`<div class=${`cell gift ${card.free ? 'ready' : ''}`}>${t('Free', 'Gratis')}</div>`
        : i < card.stamps ? html`<div class=${`cell on ${i === land ? 'land' : ''}`} key=${'s' + i}><${Stamp} ms=${card.dates[i]} shop=${shop} i=${i}/><span hidden>${i + 1}</span></div>` : html`<div class="cell" key=${'e' + i}>${i + 1}</div>`)}</div>
    </section>
    ${ask && html`<${Ask} key=${ask.visit} shop=${shop} visit=${ask.visit} onDone=${() => setAsk(null)}/>`}
    <section class="paper" style="text-align:center"><p style="font-weight:600">${t('Show this when you pay', 'Tunjukkan ini saat bayar')}</p>
      <${QR} text=${`LY:${shop.id}:${card.code}`} label=${t('Your card code', 'Kode kartu kamu')}/><p class="code">${spaced(card.code)}</p></section>
    ${news === 'new' && html`<section class="paper"><p>${t('Keep this page: add it to your home screen from the browser menu, or bookmark it.', 'Simpan halaman ini: tambahkan ke layar utama lewat menu browser, atau tandai.')}</p></section>`}
    ${card.visits.length > 0 && html`<section class="paper"><h2>${t('Your visits', 'Kunjungan kamu')}</h2><ul class="hist" style="margin-top:8px">${card.visits.map(v => html`<li><span>${v.s[L()]}${v.free ? ` (${t('free', 'gratis')})` : ''}</span><span class="soft">${day(v.t, shop.tz)}</span></li>`)}</ul></section>`}
    ${err && html`<p class="paper err" role="alert">${err}</p>`}
    <div class="foot"><button class="text-btn" type="button" onClick=${() => act({ action: 'pause', off: !card.noMsg })}>${card.noMsg ? t('Reminders are off. Turn them on', 'Pengingat mati. Nyalakan') : t('Stop WhatsApp reminders', 'Matikan pengingat WhatsApp')}</button>
      ${sure ? html`<div><p>${t('This deletes your stamps, name and number. It can’t be undone.', 'Cap, nama dan nomor kamu akan dihapus dan tidak bisa kembali.')}</p><div class="row"><button class="text-btn" onClick=${() => post({ action: 'forget', c: C }).then(() => { mem.set('ly:card:' + S, null); setGone(true); }).catch(e => setErr(say(e)))}>${t('Delete my card', 'Hapus kartu saya')}</button><button class="text-btn" onClick=${() => setSure(false)}>${t('Keep it', 'Jangan hapus')}</button></div></div>` : html`<button class="text-btn" onClick=${() => setSure(true)}>${t('Delete my card', 'Hapus kartu saya')}</button>`}</div>
  </main></div>`;
}
go('#app', App);
