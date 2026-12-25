import { html, useState, useEffect, S, setL, t, get, say, dress, low, QR, Lang, Wait, go } from './common.js';
function App() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [, draw] = useState(0); useEffect(() => { get({ do: 'shop' }).then(r => { setL(r.shop.lang); dress(r.shop.ink); setD(r); }).catch(e => setErr(say(e))); }, []);
  if (!d) return html`<${Wait} e=${err}/>`; const r = low(d.rule.reward);
  return html`<div class="noprint page row" style="padding-bottom:0"><button class="btn grow" onClick=${() => print()}>${t('Print (A5)', 'Cetak (A5)')}</button><${Lang} langs=${d.shop.langs} onPick=${l => { setL(l); draw(x => x + 1); }}/></div><main class="sheet"><h1>${t(`Collect ${d.rule.needed} stamps, get a free ${r}`, `Kumpulkan ${d.rule.needed} cap, gratis ${r}`)}</h1><div class="qrbox"><${QR} text=${`${location.origin}/${S}`} label="Join"/></div><div><p>${t('Scan with your phone camera to get or open your card. No app needed.', 'Scan pakai kamera HP untuk ambil atau buka kartumu. Tanpa aplikasi.')}</p><p style="font-weight:600;margin-top:3mm">${d.shop.name}</p></div></main>`;
}
go(App);
