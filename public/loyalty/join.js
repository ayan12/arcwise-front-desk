import { html, useState, useEffect, S, mem, setL, t, get, post, say, dress, Lang, Demo, go } from './common.js';

function App() {
  const [shop, setShop] = useState(null), [err, setErr] = useState(''), [, draw] = useState(0), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: '', phone: '', d: '', m: '', consent: false });
  const old = mem.get('ly:card:' + S);
  useEffect(() => { get({ action: 'shop' }).then(r => { setL(r.shop.lang); dress(r.shop); setShop(r.shop); }).catch(e => setErr(say(e))); }, []);
  if (!shop) return html`<main class="page"><p role="status">${err || 'Loading\u2026'}</p></main>`;
  const set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async e => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await post({ action: 'join', name: f.name, phone: f.phone, bday: f.d && f.m ? `${f.m}-${f.d}` : '', consent: f.consent, lang: document.documentElement.lang });
      mem.set('ly:card:' + S, r.c); location.replace(`/loyalty/card?s=${S}&c=${r.c}&new=1`);
    } catch (x) { setErr(say(x)); setBusy(false); }
  };
  const two = n => String(n).padStart(2, '0');
  return html`<div class="inked" style="min-height:100vh"><${Demo} shop=${shop}/><main class="page">
    <div class="top"><h1>${shop.name}</h1><${Lang} langs=${shop.langs} onPick=${l => { setL(l); draw(x => x + 1); }}/></div>
    <div class="paper"><form class="stack" onSubmit=${submit}>
      <div><h2>${t(`Every ${shop.every}th visit is free`, `Kunjungan ke-${shop.every} gratis`)}</h2><p class="soft" style="margin-top:8px">${t('Get your card here. No app, no paper to lose.', 'Ambil kartumu di sini. Tanpa aplikasi, tanpa kertas.')}</p></div>
      ${old && html`<a class="btn line" href=${`/loyalty/card?s=${S}&c=${old}`}>${t('Open the card on this phone', 'Buka kartu di HP ini')}</a>`}
      <label class="f">${t('Name', 'Nama')}<input class="in" autocomplete="given-name" maxlength="40" required value=${f.name} onInput=${set('name')}/></label>
      <label class="f">${t('WhatsApp number', 'Nomor WhatsApp')}<input class="in" type="tel" inputmode="tel" autocomplete="tel" maxlength="22" required value=${f.phone} onInput=${set('phone')}/></label>
      <fieldset style="border:0;padding:0;margin:0"><legend style="font-weight:600;padding:0;margin-bottom:6px">${t('Birthday (optional)', 'Ulang tahun (boleh dikosongkan)')}</legend><div class="row">
        <select class="in" aria-label=${t('Day', 'Tanggal')} value=${f.d} onChange=${set('d')}><option value="">${t('Day', 'Tanggal')}</option>${Array.from({ length: 31 }, (_, i) => html`<option value=${two(i + 1)}>${i + 1}</option>`)}</select>
        <select class="in" aria-label=${t('Month', 'Bulan')} value=${f.m} onChange=${set('m')}><option value="">${t('Month', 'Bulan')}</option>${Array.from({ length: 12 }, (_, i) => html`<option value=${two(i + 1)}>${new Intl.DateTimeFormat(document.documentElement.lang, { month: 'long' }).format(new Date(2026, i, 1))}</option>`)}</select></div></fieldset>
      <label class="check"><input type="checkbox" checked=${f.consent} onChange=${set('consent')}/><span>${t(`${shop.name} may keep my name, number and visits, and send me reminders on WhatsApp. I can stop reminders or delete my card at any time.`, `${shop.name} boleh menyimpan nama, nomor dan riwayat kunjungan saya, dan mengirim pengingat lewat WhatsApp. Pengingat bisa dimatikan dan kartu bisa dihapus kapan saja.`)}</span></label>
      ${err && html`<p class="err" role="alert">${err}</p>`}
      <button class="btn" disabled=${busy}>${t('Get my card', 'Ambil kartu')}</button>
    </form></div></main></div>`;
}
go('#app', App);
