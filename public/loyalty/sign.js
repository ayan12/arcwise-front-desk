import { html, useState, useEffect, S, setL, t, get, say, dress, QR, Lang, go } from './common.js';
function App() {
  const [shop, setShop] = useState(null), [err, setErr] = useState(''), [, draw] = useState(0);
  useEffect(() => { get({ action: 'shop' }).then(r => { setL(r.shop.lang); dress(r.shop); setShop(r.shop); }).catch(e => setErr(say(e))); }, []);
  if (!shop) return html`<main class="page"><p>${err || 'Loading\u2026'}</p></main>`;
  return html`<div class="noprint page row" style="padding-bottom:0"><button class="btn grow" onClick=${() => print()}>${t('Print (A5)', 'Cetak (A5)')}</button><${Lang} langs=${shop.langs} onPick=${l => { setL(l); draw(x => x + 1); }}/></div>
  <main class="sheet"><h1>${t(`Your ${shop.every}th visit is free`, `Kunjungan ke-${shop.every} gratis`)}</h1><div class="qrbox"><${QR} text=${`${location.origin}/loyalty/join?s=${S}`} label="Join"/></div><div><p>${t('Scan with your phone camera to get your card. No app needed.', 'Scan pakai kamera HP untuk ambil kartumu. Tanpa aplikasi.')}</p><p style="font-weight:600;margin-top:3mm">${shop.name}</p></div></main>`;
}
go('#app', App);
