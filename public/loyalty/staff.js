import { html, useState, useEffect, useRef, S, setL, t, L, get, post, say, dress, money, day, QR, Lang, Demo, Login, mem, go } from './common.js';

function Scanner({ onCode, onClose }) {
  const v = useRef(), [err, setErr] = useState('');
  useEffect(() => {
    let stream, stop = false, timer;
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
      catch { setErr(t('The camera is blocked. Allow it in the browser settings, or search by name below.', 'Kamera diblokir. Izinkan di pengaturan browser, atau cari nama di bawah.')); return; }
      if (stop) { stream.getTracks().forEach(x => x.stop()); return; }
      v.current.srcObject = stream; await v.current.play().catch(() => {});
      let det = null;
      try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch {}
      if (!det && !window.jsQR) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/jsqr.js'; s.onload = ok; s.onerror = no; document.head.append(s); }).catch(() => setErr(say({ code: 'offline' })));
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      const look = async () => {
        if (stop) return; const e = v.current; let text = '';
        try {
          if (e?.videoWidth) {
            if (det) text = (await det.detect(e))[0]?.rawValue || '';
            else if (window.jsQR) { const n = Math.min(e.videoWidth, e.videoHeight), k = 480; cv.width = cv.height = k; cx.drawImage(e, (e.videoWidth - n) / 2, (e.videoHeight - n) / 2, n, n, 0, 0, k, k); text = window.jsQR(cx.getImageData(0, 0, k, k).data, k, k)?.data || ''; }
          }
        } catch {}
        const m = text.match(/^LY:([^:]+):([a-z0-9]{7})$/);
        if (m && m[1] === S) { navigator.vibrate?.(40); onCode(m[2]); return; }
        if (text) setErr(t('That code is not a card from this shop.', 'Kode itu bukan kartu dari toko ini.'));
        timer = setTimeout(look, 160);
      }; look();
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach(x => x.stop()); };
  }, []);
  return html`<div class="stack"><div class="scan"><video ref=${v} muted playsinline aria-label=${t('Camera', 'Kamera')}></video></div>${err && html`<p class="err" role="alert">${err}</p>`}<button class="btn line" onClick=${onClose}>${t('Close camera', 'Tutup kamera')}</button></div>`;
}
const Dots = ({ m }) => html`<div class="dots" role="img" aria-label=${`${m.stamps}/${m.every}`}>${Array.from({ length: m.every }, (_, i) => html`<i class=${i < m.stamps ? 'on' : i === m.every - 1 ? 'g' : ''}></i>`)}</div>`;

function Member({ shop, me, code, onBack }) {
  const [m, setM] = useState(null), [sv, setSv] = useState(shop.services[0].k), [price, setPrice] = useState(null), [err, setErr] = useState(''), [done, setDone] = useState(null), [busy, setBusy] = useState(false), [again, setAgain] = useState(false);
  useEffect(() => { get({ action: 'member', code }).then(r => setM(r.member)).catch(e => setErr(say(e))); }, []);
  const s = shop.services.find(x => x.k === sv), run = async f => { setBusy(true); setErr(''); try { await f(); } catch (e) { setErr(say(e)); setAgain(e.code === 'just_stamped' && me.role === 'owner'); } setBusy(false); };
  const add = force => run(async () => { const r = await post({ action: 'stamp', code, service: sv, price: price ?? s.price, force }); setM(r.member); setDone(r); setAgain(false); });
  if (!m) return html`<div class="stack"><p class=${err ? 'err' : ''} role="status">${err || t('Opening card…', 'Membuka kartu…')}</p>${err && html`<button class="btn line" onClick=${onBack}>${t('Back', 'Kembali')}</button>`}</div>`;
  if (done) return html`<div class="stack"><div class="done" role="status"><h1>${done.free ? t('Free visit used', 'Kunjungan gratis dipakai') : t('Stamp added', 'Cap ditambahkan')}</h1><p>${done.free ? t(`${m.name} starts a new card.`, `${m.name} mulai kartu baru.`) : m.free ? t(`${m.name}'s next visit is free. Tell them.`, `Kunjungan ${m.name} berikutnya gratis. Kasih tahu ya.`) : t(`${m.name} has ${m.stamps} of ${m.every - 1} stamps.`, `${m.name} punya ${m.stamps} dari ${m.every - 1} cap.`)}</p></div>
    <button class="btn" onClick=${onBack}>${t('Next customer', 'Pelanggan berikutnya')}</button>
    <button class="text-btn" disabled=${busy} onClick=${() => run(async () => { const r = await post({ action: 'undo', code }); setM(r.member); setDone(null); })}>${t('Undo, that was a mistake', 'Batalkan, salah pencet')}</button>${err && html`<p class="err" role="alert">${err}</p>`}</div>`;
  return html`<div class="stack"><div><h1>${m.name}</h1><p class="soft" style="margin-top:6px">${m.last ? t(`Last visit ${day(m.last.t, shop.tz)}, ${m.total} in total`, `Terakhir ${day(m.last.t, shop.tz)}, total ${m.total} kunjungan`) : t('First visit', 'Kunjungan pertama')}</p><${Dots} m=${m}/></div>
    <fieldset class="pick" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:8px;padding:0">${t('What did they have?', 'Layanan apa?')}</legend>${shop.services.map(x => html`<label><input type="radio" name="sv" checked=${x.k === sv} onChange=${() => { setSv(x.k); setPrice(null); }}/><span>${x[L()]}<b>${money(x.price, shop.cur)}</b></span></label>`)}</fieldset>
    ${!m.free && html`<label class="f">${t('Price paid', 'Harga dibayar')}<input class="in" type="number" inputmode="decimal" min="0" step="any" value=${price ?? s.price} onInput=${e => setPrice(e.target.value)}/></label>`}
    ${err && html`<p class="err" role="alert">${err}</p>`}
    ${again ? html`<button class="btn line" disabled=${busy} onClick=${() => add(true)}>${t('Stamp again anyway', 'Tetap cap lagi')}</button>` : html`<button class="btn" disabled=${busy} onClick=${() => add(false)}>${m.free ? t('Use the free visit', 'Pakai kunjungan gratis') : t('Add stamp', 'Beri cap')}</button>`}
    <button class="btn line" onClick=${onBack}>${t('Back', 'Kembali')}</button>
    ${m.phoneEnd && html`<button class="text-btn" onClick=${() => run(async () => { const w = window.open('', '_blank'); try { const r = await post({ action: 'send-card', code }); if (w) { w.opener = null; w.location = r.url; } else location.href = r.url; } catch (e) { w?.close(); throw e; } })}>${t('Lost the card? Send the link on WhatsApp', 'Kartu hilang? Kirim linknya lewat WhatsApp')}</button>`}</div>`;
}

function App() {
  const [shop, setShop] = useState(null), [me, setMe] = useState(null), [mode, setMode] = useState('home'), [code, setCode] = useState(''), [term, setTerm] = useState(''), [list, setList] = useState(null), [err, setErr] = useState(''), [, draw] = useState(0);
  const start = () => get({ action: 'me' }).then(r => { setL(mem.get('ly:lang') || r.shop.lang); dress(r.shop); setShop(r.shop); setMe(r.me); }).catch(e => { if (e.code === 'signed_out') { setL(e.data.shop.lang); dress(e.data.shop); setShop(e.data.shop); } else setErr(say(e)); });
  useEffect(() => { start(); }, []);
  useEffect(() => { if (term.trim().length < 2) { setList(null); return; } const k = setTimeout(() => get({ action: 'find', q: term }).then(r => { setList(r.list); setErr(''); }).catch(e => setErr(say(e))), 300); return () => clearTimeout(k); }, [term]);
  if (!shop) return html`<main class="page"><p role="status">${err || 'Loading\u2026'}</p></main>`;
  if (!me) return html`<${Demo} shop=${shop}/><${Login} shop=${shop} onIn=${start}/>`;
  const open = c => { setCode(c); setMode('member'); }, home = () => { setMode('home'); setTerm(''); setList(null); };
  return html`<${Demo} shop=${shop}/><main class="page"><div class="bar"><b>${shop.name}</b><${Lang} langs=${shop.langs} onPick=${l => { setL(l); mem.set('ly:lang', l); draw(x => x + 1); }}/></div>
    ${mode === 'member' && html`<${Member} key=${code} shop=${shop} me=${me} code=${code} onBack=${home}/>`}
    ${mode === 'scan' && html`<${Scanner} onCode=${open} onClose=${home}/>`}
    ${mode === 'join' && html`<div class="stack"><h1>${t('New customer', 'Pelanggan baru')}</h1><p>${t('They scan this with their phone camera.', 'Minta mereka scan pakai kamera HP.')}</p><div class="paper"><${QR} text=${`${location.origin}/loyalty/join?s=${S}`} label=${t('Join code', 'Kode daftar')}/></div><button class="btn line" onClick=${home}>${t('Back', 'Kembali')}</button></div>`}
    ${mode === 'home' && html`<div class="stack"><button class="btn" style="min-height:112px;font-size:24px" onClick=${() => setMode('scan')}>${t('Scan a card', 'Scan kartu')}</button>
      <label class="f">${t('Or find them by name, number or card code', 'Atau cari nama, nomor atau kode kartu')}<input class="in" type="search" value=${term} onInput=${e => setTerm(e.target.value)} autocomplete="off"/></label>
      ${list && (list.length ? html`<ul class="people">${list.map(m => html`<li><button class="p" onClick=${() => open(m.code)}><span><b>${m.name}</b>${m.phoneEnd ? html`<span class="soft"> …${m.phoneEnd}</span>` : ''}</span><span class="soft">${m.free ? t('Next is free', 'Berikutnya gratis') : `${m.stamps}/${m.every - 1}`}</span></button></li>`)}</ul>` : html`<p class="soft">${t('Nobody by that name yet.', 'Belum ada yang cocok.')}</p>`)}
      ${err && html`<p class="err" role="alert">${err}</p>`}
      <button class="btn line" onClick=${() => setMode('join')}>${t('New customer', 'Pelanggan baru')}</button>
      <div class="row" style="justify-content:space-between"><span class="soft">${t('Signed in as', 'Masuk sebagai')} ${me.by}</span><button class="text-btn" onClick=${() => post({ action: 'logout' }).then(() => setMe(null)).catch(e => setErr(say(e)))}>${t('Sign out', 'Keluar')}</button></div></div>`}
  </main>`;
}
go('#app', App);
