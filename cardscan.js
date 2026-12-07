/* Third Hand v1.9.0 — business-card scanner for the Shop Rolodex (Wholesalers).
   Reads the card ON THIS PHONE with Tesseract.js, self-hosted in ./vendor/tesseract/ (Apache-2.0).
   Nothing (image or text) is sent anywhere. The reader loads only when a card is scanned. */
(function (root) {
  'use strict';
  const OCR_DIR = 'vendor/tesseract/';

  /* ---------- parser: OCR lines -> Rolodex card fields (pure, no DOM) ---------- */
  const EMAIL_RX = /[A-Z0-9._%+-]+\s?@\s?[A-Z0-9-]+(?:\s?\.\s?[A-Z0-9-]+)*\s?\.\s?[A-Z]{2,}/i;
  const WEB_RX = /\b((?:https?:\/\/)?(?:www\s?\.\s?)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|biz|us|co|info|io|shop|supply|pro|tools|parts)(?:\/[^\s,;]*)?)(?![a-z0-9])/i;
  const PHONE_RX = /(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]{0,3}(\d{3})[\s.-]{0,3}(\d{4})(?!\d)(?:\s*(?:x|ext\.?|extension)\s*(\d{1,6}))?/gi;
  const ZIP_RX = /\b([A-Z]{2})\.?,?\s+(\d{5})(?:-\d{4})?\b/;
  const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
  const STREET_RX = /^(?:\d+[A-Z]?\s+\S.*\b(?:rd|road|st|street|ave|avenue|hwy|highway|dr|drive|ln|lane|blvd|boulevard|pkwy|parkway|way|ct|court|cir|circle|pike|trl|trail|pl|place|suite|ste|unit|bldg|loop|row|sq)\b\.?|(?:p\.?\s?o\.?\s?box|po box)\s*\d+).*/i;
  const TITLE_RX = /\b(owner|co-?owner|president|vice president|vp|ceo|cfo|coo|founder|partner|principal|manager|mgr|director|supervisor|foreman|superintendent|sales|rep|representative|account|accounts|coordinator|specialist|estimator|technician|tech|engineer|buyer|purchasing|agent|consultant|associate|assistant|advisor|counter|dispatcher|admin|administrator|operator|welder|fabricator|inspector|branch|territory|regional|customer service|service writer)\b/i;
  const CO_RX = /\b(inc|llc|l\.l\.c|co|company|corp|corporation|ltd|supply|supplies|steel|metals?|welding|weld|fab|fabrication|trailers?|parts|industries|industrial|services?|equipment|abrasives?|hardware|tools?|machine|machinery|manufacturing|mfg|distribut\w*|wholesale|group|enterprises?|auto|automotive|truck|trucking|farm|tractor|lumber|electric|hydraulics?|axles?|outlet|depot|works|shop|garage|repair|salvage|recycling|gas|welders)\b/i;
  const FREE_MAIL = /^(gmail|yahoo|hotmail|outlook|aol|icloud|live|msn|att|comcast|bellsouth|charter|me|protonmail|ymail)\./i;

  const clean = s => String(s || '').replace(/[|_“”"«»•·●▪■◆★☎✆✉@]/g, m => m === '@' ? '@' : ' ').replace(/\s+/g, ' ').trim();
  const fmtUS = (a, b, c, x) => `(${a}) ${b}-${c}${x ? ' ext. ' + x : ''}`;
  const letters = s => s.toLowerCase().replace(/[^a-z]/g, '');

  function phoneLabel(before) {
    const b = before.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/).pop() || '';
    if (/^(fax|f|fx)$/.test(b)) return 'Fax';
    if (/^(cell|c|mobile|mob|m|cel)$/.test(b)) return 'Cell';
    if (/^(toll|free|tf)$/.test(b)) return 'Toll free';
    if (/^(direct|d|dir)$/.test(b)) return 'Direct';
    if (/^(office|o|off|phone|ph|p|tel|t|main|work|w|shop)$/.test(b)) return 'Office';
    return '';
  }

  function parseCard(input) {
    // input: array of { t: text, h: line height px } (or plain strings)
    const L = (input || []).map(x => typeof x === 'string' ? { t: x, h: 0 } : x)
      .map(x => ({ t: clean(x.t), h: x.h || 0 })).filter(x => x.t.length > 1 && /[A-Za-z0-9]{2}/.test(x.t));
    const used = new Set();
    const out = { name: '', contact: '', title: '', phone: '', email: '', website: '', address: '', extras: [] };
    // email
    L.forEach((x, i) => {
      if (out.email) return; const m = x.t.match(EMAIL_RX);
      if (m) { out.email = m[0].replace(/\s/g, '').toLowerCase(); used.add(i); }
    });
    // phones
    const phones = [];
    L.forEach((x, i) => {
      let m; PHONE_RX.lastIndex = 0; let any = false;
      while ((m = PHONE_RX.exec(x.t))) {
        if (/^[01]/.test(m[1])) continue; // not a US area code
        const before = x.t.slice(0, m.index);
        phones.push({ label: phoneLabel(before), num: fmtUS(m[1], m[2], m[3], m[4]) }); any = true;
      }
      if (any && x.t.replace(PHONE_RX, '').replace(/[^A-Za-z]/g, '').length <= 14) used.add(i);
    });
    const main = phones.find(p => p.label === 'Office') || phones.find(p => p.label === 'Direct') || phones.find(p => p.label === '')
      || phones.find(p => p.label === 'Toll free') || phones.find(p => p.label === 'Cell');
    if (main) out.phone = main.num;
    const seen = new Set([out.phone]);
    phones.forEach(p => { if (seen.has(p.num)) return; seen.add(p.num); out.extras.push(`${p.label || 'Phone'}: ${p.num}`); });
    // website
    L.forEach((x, i) => {
      if (out.website || EMAIL_RX.test(x.t)) return;
      const m = x.t.match(WEB_RX); if (!m) return;
      const w = m[1].replace(/\s/g, '').replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
      if (!/^www\./.test(w) && !/^https?:/i.test(m[1]) && (!/[a-z]{3,}\./.test(w) || x.t.slice(0, m.index).replace(/^\W*(web|website|site|w)\b\W*/i, '').trim())) return;
      out.website = w; used.add(i);
    });
    // address: city/state/zip line, plus a street line just above (or on the same line)
    let cityIdx = -1;
    L.forEach((x, i) => {
      if (cityIdx >= 0 || used.has(i)) return; const m = x.t.match(ZIP_RX);
      if (m && STATES.includes(m[1].toUpperCase())) cityIdx = i;
    });
    const streetIdx = L.findIndex((x, i) => !used.has(i) && i !== cityIdx && STREET_RX.test(x.t) && !/@/.test(x.t));
    const addr = [];
    if (streetIdx >= 0 && (cityIdx < 0 || Math.abs(streetIdx - cityIdx) <= 2)) { addr.push(L[streetIdx].t.replace(/[,\s]+$/, '')); used.add(streetIdx); }
    if (cityIdx >= 0) { addr.push(L[cityIdx].t.replace(/^[,\s]+/, '')); used.add(cityIdx); }
    out.address = addr.join(', ').replace(/,\s*,/g, ',');
    // remaining text lines
    const rest = L.map((x, i) => ({ ...x, i })).filter(x => !used.has(x.i) && !/\d{3}/.test(x.t));
    const hs = L.map(x => x.h).filter(Boolean).sort((a, b) => a - b); const medH = hs.length ? hs[Math.floor(hs.length / 2)] : 0;
    const dom = letters(((out.website || '').replace(/^www\./, '').split('.')[0]) || (out.email && !FREE_MAIL.test(out.email.split('@')[1]) ? out.email.split('@')[1].split('.')[0] : ''));
    const local = out.email ? out.email.split('@')[0].toLowerCase() : '';
    const words = t => t.split(/\s+/).filter(Boolean);
    const isPersonish = t => { const w = words(t.replace(/[,.]/g, ' ')); return w.length >= 2 && w.length <= 4 && w.every(x => /^[A-Z][A-Za-z'’-]*$/.test(x) || /^[A-Z]\.?$/.test(x)) && !CO_RX.test(t); };
    // title
    const titleC = rest.filter(x => TITLE_RX.test(x.t) && words(x.t).length <= 6 && !CO_RX.test(x.t.replace(/\bsales\b/i, '')));
    // person
    const personScore = x => {
      if (!isPersonish(x.t)) return -1;
      let s = 1; const toks = words(x.t.toLowerCase().replace(/[^a-z ]/g, ''));
      if (local && toks.some(t => t.length > 2 && local.includes(t))) s += 5;
      if (titleC.some(tc => Math.abs(tc.i - x.i) === 1)) s += 3;
      if (TITLE_RX.test(x.t)) s -= 3;
      return s;
    };
    const personC = rest.map(x => ({ x, s: personScore(x) })).filter(o => o.s > 0).sort((a, b) => b.s - a.s);
    const person = personC.length ? personC[0].x : null;
    let title = null;
    if (titleC.length) { title = person ? (titleC.find(t => Math.abs(t.i - person.i) === 1) || titleC.find(t => t !== person)) : titleC[0]; if (title === person) title = null; }
    // company
    const coScore = x => {
      if (person && x.i === person.i) return -99; if (title && x.i === title.i) return -99;
      let s = 0; const lx = letters(x.t);
      if (CO_RX.test(x.t)) s += 4;
      if (dom && lx.length >= 4 && (dom.includes(lx) || lx.includes(dom) || (lx.length >= 6 && dom.includes(lx.slice(0, 6))))) s += 8;
      if (medH && x.h) s += Math.min(6, (x.h / medH - 1) * 6);
      if (x.t === x.t.toUpperCase() && /[A-Z]{3}/.test(x.t)) s += 1;
      if (/ - |–|—/.test(x.t) && !/\b(inc|llc|co)\b/i.test(x.t)) s -= 2; // taglines like "Steel - Plate - Tube"
      if (words(x.t).length > 6) s -= 3;
      return s;
    };
    const coC = rest.map(x => ({ x, s: coScore(x) })).filter(o => o.s > 1).sort((a, b) => b.s - a.s);
    let company = coC.length ? coC[0].x.t : '';
    if (company && company === company.toUpperCase()) company = company.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\b(Llc|Inc|Co|Ltd|Usa|Tx|Tn)\b/g, m => m === 'Llc' ? 'LLC' : m === 'Usa' ? 'USA' : m.length === 2 && m !== 'Co' ? m.toUpperCase() : m);
    out.title = title ? title.t : '';
    const personName = person ? person.t : '';
    out.name = company || personName;
    out.contact = [personName, out.title].filter(Boolean).join(' — ');
    if (!company && personName) out.contact = out.title;
    return out;
  }

  /* ---------- reader (lazy, same-origin only) ---------- */
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the card reader. Open the app once with signal, then try again.')); document.head.appendChild(s); });
  }
  // grayscale + stretch contrast (helps dim shop light); the saved photo is not changed
  function prepImage(dataUrl) {
    return new Promise(res => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height); const p = d.data;
        const hist = new Uint32Array(256); const n = p.length / 4;
        for (let i = 0; i < p.length; i += 4) { const y = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = y; hist[y]++; }
        let lo = 0, hi = 255, acc = 0; while (lo < 255 && (acc += hist[lo]) < n * 0.01) lo++; acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.01) hi--;
        const k = hi > lo ? 255 / (hi - lo) : 1;
        for (let i = 0; i < p.length; i += 4) { const v = Math.max(0, Math.min(255, (p[i] - lo) * k)) | 0; p[i] = p[i + 1] = p[i + 2] = v; }
        g.putImageData(d, 0, 0); res(c.toDataURL('image/png'));
      };
      im.onerror = () => res(dataUrl); im.src = dataUrl;
    });
  }
  async function readCardImage(dataUrl, onProgress) {
    const base = new URL(OCR_DIR, location.href).href;
    if (!root.Tesseract) await loadScript(base + 'tesseract.min.js');
    const worker = await root.Tesseract.createWorker('eng', 1, {
      workerPath: base + 'worker.min.js', corePath: base, langPath: base.replace(/\/$/, ''), gzip: true, workerBlobURL: false,
      logger: m => { try { onProgress && onProgress(m); } catch (e) { /* ignore */ } }
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
      const img = await prepImage(dataUrl); // sparse-text mode + auto-straighten worked best on test cards
      const { data } = await worker.recognize(img, { rotateAuto: true }, { text: true, blocks: true });
      const lines = [];
      for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
        const t = (l.text || '').trim(); if (!t || (l.confidence != null && l.confidence < 25)) continue;
        lines.push({ t, h: l.bbox ? (l.bbox.y1 - l.bbox.y0) : 0, y: l.bbox ? l.bbox.y0 : 0, x: l.bbox ? l.bbox.x0 : 0 });
      }
      return { text: data.text || '', lines };
    } finally { try { await worker.terminate(); } catch (e) { /* ignore */ } }
  }
  root.TH_CARD = { parseCard, readCardImage };
  if (typeof module !== 'undefined') module.exports = { parseCard };
})(typeof window !== 'undefined' ? window : globalThis);
