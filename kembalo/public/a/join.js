import { html, useState, useEffect, S, mem, setL, L, t, get, post, api, say, dress, offer, Lang, Demo, Err, Wait, go } from './common.js';
function App() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [, draw] = useState(0), [busy, setBusy] = useState(false), [f, setF] = useState({ name: '', phone: '', d: '', m: '', consent: false });
  useEffect(() => { (async () => {
    const k = mem.get('k:' + S); // the counter code opens the card straight away for someone who already has one
    if (k) { try { const r = await fetch('/api?' + new URLSearchParams({ do: 'card', k })); if (r.ok) return location.replace('/c/' + k); if (r.status === 404) mem.set('k:' + S, null); } catch {} }
    try { const r = await get({ do: 'shop' }); setL(r.shop.lang); dress(r.shop.ink); setD(r); } catch (e) { setErr(say(e)); }
  })(); }, []);
  if (!d) return html`<${Wait} e=${err}/>`;
  const { shop, rule } = d, set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }), two = n => String(n).padStart(2, '0');
  const submit = async e => { e.preventDefault(); setErr(''); setBusy(true); try { const r = await post({ do: 'join', name: f.name, phone: f.phone, bday: f.d && f.m ? `${f.m}-${f.d}` : '', consent: f.consent, lang: L() }); mem.set('k:' + S, r.k); mem.set('new', 1); location.replace('/c/' + r.k); } catch (x) { setErr(say(x)); setBusy(false); } };
  return html`<div class="inked"><${Demo} shop=${shop}/><main class="page"><div class="top"><h1>${shop.name}</h1><${Lang} langs=${shop.langs} onPick=${l => { setL(l); draw(x => x + 1); }}/></div>
    ${shop.paused ? html`<div class="paper"><p>${t('New cards are paused for now. Ask the shop.', 'Kartu baru sedang dijeda. Tanya ke tokonya ya.')}</p></div>` : html`<div class="paper"><form class="stack" onSubmit=${submit}><div><h2>${offer(rule.needed, rule.reward)}</h2><p class="soft" style="margin-top:8px">${t('Get your card here. No app, no paper to lose.', 'Ambil kartumu di sini. Tanpa aplikasi, tanpa kertas.')}</p></div>
      <label class="f">${t('Name', 'Nama')}<input class="in" autocomplete="given-name" maxlength="40" required value=${f.name} onInput=${set('name')}/></label><label class="f">${t('WhatsApp number', 'Nomor WhatsApp')}<input class="in" type="tel" inputmode="tel" autocomplete="tel" maxlength="22" required value=${f.phone} onInput=${set('phone')}/></label>
      <fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:600;padding:0;margin-bottom:6px">${t('Birthday (optional)', 'Ulang tahun (boleh dikosongkan)')}</legend><div class="row"><select class="in" aria-label=${t('Day', 'Tanggal')} value=${f.d} onChange=${set('d')}><option value="">${t('Day', 'Tanggal')}</option>${Array.from({ length: 31 }, (_, i) => html`<option value=${two(i + 1)}>${i + 1}</option>`)}</select><select class="in" aria-label=${t('Month', 'Bulan')} value=${f.m} onChange=${set('m')}><option value="">${t('Month', 'Bulan')}</option>${Array.from({ length: 12 }, (_, i) => html`<option value=${two(i + 1)}>${new Intl.DateTimeFormat(L(), { month: 'long' }).format(new Date(2026, i, 1))}</option>`)}</select></div></fieldset>
      <label class="check"><input type="checkbox" checked=${f.consent} onChange=${set('consent')}/><span>${t(`${shop.name} may keep my name, number and visits, and send me reminders on WhatsApp. I can stop reminders or delete my card at any time.`, `${shop.name} boleh menyimpan nama, nomor dan riwayat kunjungan saya, dan mengirim pengingat lewat WhatsApp. Pengingat bisa dimatikan dan kartu bisa dihapus kapan saja.`)}</span></label>
      <${Err} e=${err}/><button class="btn" disabled=${busy}>${t('Get my card', 'Ambil kartu')}</button></form></div>`}</main></div>`;
}
go(App);
