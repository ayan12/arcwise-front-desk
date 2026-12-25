import { html, useState, useEffect, useRef, S, t, say } from './common.js';
export function Scanner({ onCode, onClose }) {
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
      if (!det && !window.jsQR) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/a/jsqr.js'; s.onload = ok; s.onerror = no; document.head.append(s); }).catch(() => setErr(say({ code: 'offline' })));
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      const look = async () => {
        if (stop) return; const e = v.current; let text = '';
        try {
          if (e?.videoWidth) {
            if (det) text = (await det.detect(e))[0]?.rawValue || '';
            else if (window.jsQR) { const n = Math.min(e.videoWidth, e.videoHeight), k = 480; cv.width = cv.height = k; cx.drawImage(e, (e.videoWidth - n) / 2, (e.videoHeight - n) / 2, n, n, 0, 0, k, k); text = window.jsQR(cx.getImageData(0, 0, k, k).data, k, k)?.data || ''; }
          }
        } catch {}
        const m = text.match(/^K:([^:]+):([a-z0-9]{7})$/);
        if (m && m[1] === S) { navigator.vibrate?.(40); onCode(m[2]); return; }
        if (text) setErr(t('That code is not a card from this shop.', 'Kode itu bukan kartu dari toko ini.'));
        timer = setTimeout(look, 160);
      }; look();
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach(x => x.stop()); };
  }, []);
  return html`<div class="stack"><div class="scan"><video ref=${v} muted playsinline aria-label=${t('Camera', 'Kamera')}></video></div>${err && html`<p class="err" role="alert">${err}</p>`}<button class="btn line" onClick=${onClose}>${t('Close camera', 'Tutup kamera')}</button></div>`;
}
