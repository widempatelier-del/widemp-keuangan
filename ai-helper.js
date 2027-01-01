/* Widemp Atelier — Shared AI Co-Pilot & Automation Helper (100% Client-Side, Rp 0/bulan)
 * Dipakai bersama oleh Widemp Keuangan (/) dan Widemp Proyek (/proyek/).
 * API Key Gemini (Free Tier) disimpan lokal di browser pengguna (localStorage), tidak pernah dikirim ke GitHub.
 */
(function (root) {
  'use strict';

  const K_KEY = 'wk_gemini_key';
  const K_MODEL = 'wk_gemini_model';
  const DEFAULT_MODEL = 'gemini-3.5-flash';
  const MODELS = [
    ['gemini-3.5-flash', 'Gemini 3.5 Flash (Disarankan · Gratis & Cepat)'],
    ['gemini-3.6-flash', 'Gemini 3.6 Flash (Terbaru)'],
    ['gemini-2.5-flash', 'Gemini 2.5 Flash (Legacy)'],
  ];

  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* abaikan */ } }

  const getKey = () => lsGet(K_KEY).trim();
  const setKey = (v) => lsSet(K_KEY, String(v || '').trim());
  const getModel = () => lsGet(K_MODEL).trim() || DEFAULT_MODEL;
  const setModel = (v) => lsSet(K_MODEL, String(v || '').trim() || DEFAULT_MODEL);
  const hasKey = () => getKey().length > 10;

  /* ---------- WhatsApp Helper ---------- */
  function normalizePhone(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d;
  }

  function waUrl(phone, text) {
    const p = normalizePhone(phone);
    const q = text ? '?text=' + encodeURIComponent(text) : '';
    return 'https://wa.me/' + p + q;
  }

  /* ---------- Lead Brief Encoder/Decoder (WLEAD1:...) ---------- */
  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64) {
    const s = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
    const bin = atob(s + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function encodeLead(obj) {
    return 'WLEAD1:' + toBase64Url(JSON.stringify(obj));
  }

  function decodeLead(text) {
    const m = String(text || '').match(/WLEAD1:([A-Za-z0-9_-]+)/);
    if (!m) return null;
    try { return JSON.parse(fromBase64Url(m[1])); } catch (e) { return null; }
  }

  /* ---------- Compress Image File for Gemini Multimodal (Receipt / Photo) ---------- */
  function fileToInlinePart(file, maxDim = 1400) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('File kosong'));
      if (!file.type.startsWith('image/')) {
        const rd = new FileReader();
        rd.onload = () => {
          const data = String(rd.result || '').split(',')[1] || '';
          resolve({ inlineData: { mimeType: file.type || 'application/octet-stream', data } });
        };
        rd.onerror = () => reject(new Error('Gagal membaca file'));
        rd.readAsDataURL(file);
        return;
      }
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const r = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        const data = cv.toDataURL('image/jpeg', 0.82).split(',')[1];
        resolve({ inlineData: { mimeType: 'image/jpeg', data } });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gagal memuat gambar')); };
      img.src = url;
    });
  }

  /* ---------- Gemini REST API Caller (Free Tier Compatible) ---------- */
  async function callGemini({ prompt, system, files, json, model }) {
    const key = getKey();
    if (!key) throw new Error('API Key Gemini belum diisi. Buka Pengaturan → Asisten AI (Gratis).');
    const mdl = model || getModel();
    const parts = [{ text: prompt }];
    if (files && files.length) {
      for (const f of files) parts.push(await fileToInlinePart(f));
    }
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2 },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (json) body.generationConfig.responseMimeType = 'application/json';

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data.error && data.error.message) || ('HTTP ' + res.status);
      if (res.status === 400 && /API key/i.test(msg)) throw new Error('API Key Gemini tidak valid. Periksa kembali di Pengaturan.');
      if (res.status === 429) throw new Error('Kuota gratis Gemini sedang penuh sebentar. Tunggu 1 menit atau gunakan mode Salin Prompt / Offline.');
      throw new Error('Gemini API error: ' + msg);
    }
    const text = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts || [])
      .map((p) => p.text || '').join('\n').trim();
    if (!text) throw new Error('Respons AI kosong. Coba ulangi dengan teks lebih jelas.');
    return json ? extractJson(text) : text;
  }

  async function testConnection() {
    const r = await callGemini({ prompt: 'Balas dengan satu kata saja: OK', json: false });
    return r;
  }

  /* ---------- JSON & Markdown Table Extractors (For Paste-from-Web Mode) ---------- */
  function extractJson(raw) {
    let s = String(raw || '').trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    try { return JSON.parse(s); } catch (e) { /* lanjut cari bracket */ }
    const iArr = s.indexOf('['), iObj = s.indexOf('{');
    let start = -1, end = -1;
    if (iArr >= 0 && (iObj < 0 || iArr < iObj)) { start = iArr; end = s.lastIndexOf(']'); }
    else if (iObj >= 0) { start = iObj; end = s.lastIndexOf('}'); }
    if (start >= 0 && end > start) return JSON.parse(s.slice(start, end + 1));
    throw new Error('Format JSON tidak dikenali.');
  }

  function parseMarkdownTable(raw) {
    const lines = String(raw || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.includes('|'));
    if (lines.length < 2) return null;
    const splitRow = (l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
    if (!headers.some((h) => /jumlah|nominal|amount|rp|catatan|proyek/.test(h))) return null;
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      if (/^\|?[\s:-]+\|/.test(lines[i]) && !/[a-z0-9]/i.test(lines[i])) continue;
      const cells = splitRow(lines[i]);
      if (cells.length < 2) continue;
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = cells[idx] || ''; });
      rows.push(obj);
    }
    return rows.length ? rows : null;
  }

  /* ---------- Smart Offline Heuristic Parser for Quick Indonesian Notes ---------- */
  function parseAmountToken(s) {
    const low = String(s || '').toLowerCase();
    // dukung perkalian: 15x68rb atau 15@68rb atau 15 sak @68rb
    const mult = low.match(/(\d+(?:[.,]\d+)?)\s*(?:[a-z]+\s*)?(?:@|x|×)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|m|rb|ribu|k)?\b/);
    if (mult) {
      const qty = parseFloat(mult[1].replace(',', '.'));
      const base = parseScaledNum(mult[2], mult[3]);
      if (qty > 0 && base > 0) return Math.round(qty * base);
    }
    // angka bersatuan jt / rb / k (boleh ada spasi antara angka & satuan)
    const scaled = low.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b/);
    if (scaled) return Math.round(parseScaledNum(scaled[1], scaled[2]));
    // angka rupiah penuh misal 1.250.000 atau 650000
    const full = low.match(/(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,})\b/);
    if (full) return Number(full[1].replace(/\./g, '')) || 0;
    return 0;
  }

  function parseScaledNum(numStr, unit) {
    const u = (unit || '').toLowerCase();
    let v = numStr;
    if (u === 'jt' || u === 'juta' || u === 'm') {
      v = parseFloat(v.replace(',', '.'));
      return (v || 0) * 1000000;
    }
    if (u === 'rb' || u === 'ribu' || u === 'k') {
      v = parseFloat(v.replace(',', '.'));
      return (v || 0) * 1000;
    }
    return Number(String(v).replace(/\./g, '').replace(/,.*$/, '')) || 0;
  }

  function matchFromList(text, list, getter) {
    const low = String(text || '').toLowerCase();
    if (!low) return null;
    // cari kecocokan terpanjang lebih dulu
    const sorted = list.slice().sort((a, b) => String(getter(b)).length - String(getter(a)).length);
    for (const item of sorted) {
      const name = String(getter(item) || '').toLowerCase().trim();
      if (name && low.includes(name)) return item;
    }
    // kecocokan kata kunci (minimal 4 huruf)
    for (const item of sorted) {
      const words = String(getter(item) || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 4 && !/^(proyek|rumah|kantor|ruko|renovas[i]?)$/.test(w));
      if (words.length && words.some((w) => low.includes(w))) return item;
    }
    return null;
  }

  function guessCategory(text, kind, cats) {
    const low = String(text || '').toLowerCase();
    if (kind === 'in') {
      if (/konsultasi|survei|survey|desain/.test(low)) return cats.find((c) => /konsultasi/i.test(c)) || cats[0] || 'Pembayaran proyek';
      return cats.find((c) => /proyek|termin/i.test(c)) || cats[0] || 'Pembayaran proyek';
    }
    const rules = [
      [/semen|pasir|bata|besi|granit|keramik|cat|hpl|multipleks|plywood|kayu|pipa|kabel|lampu|waterproof|lem|paku|baut|material|toko bangunan/, /material/i],
      [/tukang|mandor|kenek|kasbon|borongan|subkon|upah|tenaga/, /tukang|subkon/i],
      [/bensin|bbm|pertalite|pertamax|tol|parkir|gojek|grab|transport|ojol|ongkir/, /transport/i],
      [/gaji|honor|bonus|thr/, /gaji|honor/i],
      [/internet|wifi|listrik|pln|pdam|atk|kertas|kopi|makan|konsumsi|studio|kantor/, /operasional/i],
      [/pajak|pph|ppn|npwp|billing/, /pajak/i],
      [/cicilan|angsuran|hutang|kpr/, /cicilan/i],
      [/software|canva|chatgpt|gemini|domain|hosting|langganan|adobe|sketchup|autocad/, /software|langganan/i],
    ];
    for (const [rx, catRx] of rules) {
      if (rx.test(low)) {
        const hit = cats.find((c) => catRx.test(c));
        if (hit) return hit;
      }
    }
    return cats.find((c) => /lain/i.test(c)) || cats[0] || 'Lainnya';
  }

  function parseTxFromAnyText(raw, ctx) {
    const today = ctx.defaultDate || new Date().toISOString().slice(0, 10);
    const accounts = ctx.accounts || [];
    const projects = ctx.projects || [];
    const catsIn = (ctx.cats && ctx.cats.in) || ['Pembayaran proyek', 'Lainnya'];
    const catsOut = (ctx.cats && ctx.cats.out) || ['Material', 'Lainnya'];
    const defaultBank = accounts.find((a) => /bank|bca|mandiri|bri|bni|rek/i.test(a.name)) || accounts[0];
    const defaultCash = accounts.find((a) => /tunai|cash|petty/i.test(a.name)) || accounts[1] || accounts[0];

    const resolveAccount = (str) => {
      const hit = matchFromList(str, accounts, (a) => a.name);
      if (hit) return hit.id;
      if (/tunai|cash|petty|kontan/i.test(str)) return defaultCash ? defaultCash.id : '';
      if (/bank|trf|transfer|bca|mandiri|bri|bni|qris|debit|rek/i.test(str)) return defaultBank ? defaultBank.id : '';
      return defaultBank ? defaultBank.id : '';
    };

    const normalizeRow = (r) => {
      const kind = /masuk|^in$/i.test(String(r.kind || r.jenis || '')) ? 'in' : 'out';
      const dateM = String(r.date || r.tanggal || '').match(/\d{4}-\d{2}-\d{2}/);
      const date = dateM ? dateM[0] : today;
      const projHit = r.projectId && projects.find((p) => p.id === r.projectId)
        ? projects.find((p) => p.id === r.projectId)
        : matchFromList(String(r.project || r.proyek || r.note || r.catatan || ''), projects, (p) => p.name);
      const accStr = String(r.account || r.akun || r.note || r.catatan || '');
      const accId = r.accountId && accounts.find((a) => a.id === r.accountId) ? r.accountId : resolveAccount(accStr);
      const pool = kind === 'in' ? catsIn : catsOut;
      const rawCat = String(r.category || r.kategori || '');
      const cat = pool.find((c) => c.toLowerCase() === rawCat.toLowerCase())
        || pool.find((c) => rawCat && c.toLowerCase().includes(rawCat.toLowerCase()))
        || guessCategory(rawCat + ' ' + (r.note || r.catatan || ''), kind, pool);
      const amount = typeof r.amount === 'number' ? Math.round(r.amount) : (parseAmountToken(r.amount || r['jumlah (rp)'] || r.jumlah || r.nominal || '') || Number(String(r.amount || r['jumlah (rp)'] || r.jumlah || '').replace(/[^\d]/g, '')) || 0);
      const note = String(r.note || r.catatan || r.keterangan || '').trim();
      const needsCheck = /cek akun/i.test(String(r.account || r.akun || '')) || !amount;
      return { date, accountId: accId, kind, projectId: projHit ? projHit.id : '', category: cat, amount, note, needsCheck };
    };

    // 1. Coba JSON dulu
    try {
      const parsed = extractJson(raw);
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.transactions) ? parsed.transactions : Array.isArray(parsed.rows) ? parsed.rows : null);
      if (arr && arr.length) return arr.map(normalizeRow);
    } catch (e) { /* bukan JSON */ }

    // 2. Coba Tabel Markdown (output langsung dari Prompt 1!)
    const tbl = parseMarkdownTable(raw);
    if (tbl && tbl.length) {
      return tbl.map((r) => normalizeRow({
        date: r['tanggal (yyyy-mm-dd)'] || r.tanggal || r.date,
        account: r.akun || r.account,
        kind: r.jenis || r.kind,
        project: r.proyek || r.project,
        category: r.kategori || r.category,
        amount: r['jumlah (rp)'] || r.jumlah || r.nominal || r.amount,
        note: r.catatan || r.note || r.keterangan,
      })).filter((x) => x.amount > 0 || x.note);
    }

    // 3. Fallback Offline Heuristic: pisah baris / kalimat
    const chunks = String(raw || '')
      .split(/\r?\n|(?:\.\s+)|;+/)
      .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((s) => s.length > 3);

    const out = [];
    for (const chunk of chunks) {
      // jika ada "sama" atau "dan" yang memisahkan dua nominal, pecah jadi 2 baris
      const subParts = chunk.split(/\s+(?:sama|dan)\s+(?=[^\n]*?(?:@|x|×|\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)\b|\d{4,}))/i);
      const sharedProj = matchFromList(chunk, projects, (p) => p.name);
      const sharedAcc = resolveAccount(chunk);
      const hasExplicitAcc = /tunai|cash|petty|kontan|bank|trf|transfer|bca|mandiri|bri|bni|qris|debit|rek/i.test(chunk);
      for (const part of subParts) {
        const amt = parseAmountToken(part);
        if (!amt) continue;
        const kind = /\b(masuk|terima|termin|dp masuk|dibayar klien|pelunasan|lunas)\b/i.test(part) && !/\b(dp\s+(?:multipleks|material|beli|toko|supplier|tukang)|bayar)\b/i.test(part) ? 'in' : 'out';
        const pool = kind === 'in' ? catsIn : catsOut;
        const pHit = matchFromList(part, projects, (p) => p.name) || sharedProj;
        const aId = /tunai|cash|petty|kontan|bank|trf|transfer|bca|mandiri|bri|bni|qris|debit|rek/i.test(part) ? resolveAccount(part) : sharedAcc;
        out.push({
          date: today,
          accountId: aId,
          kind,
          projectId: pHit ? pHit.id : '',
          category: guessCategory(part, kind, pool),
          amount: amt,
          note: part.trim(),
          needsCheck: !hasExplicitAcc,
        });
      }
    }
    return out;
  }

  /* ---------- Web Speech API Voice Dictation Helper (Free, Native Browser) ---------- */
  function createDictation({ onText, onState, onError }) {
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    if (!SR) return null;
    const rec = new SR();
    rec.lang = 'id-ID';
    rec.continuous = true;
    rec.interimResults = true;
    let active = false;
    rec.onstart = () => { active = true; onState && onState(true); };
    rec.onend = () => { active = false; onState && onState(false); };
    rec.onerror = (e) => { active = false; onState && onState(false); onError && onError(e.error || 'Mikrofon gagal'); };
    rec.onresult = (e) => {
      let fin = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript + ' ';
      }
      if (fin.trim() && onText) onText(fin.trim());
    };
    return {
      isActive: () => active,
      toggle() { if (active) rec.stop(); else rec.start(); },
      stop() { if (active) rec.stop(); },
    };
  }

  root.WidempAI = {
    MODELS, DEFAULT_MODEL,
    getKey, setKey, getModel, setModel, hasKey,
    normalizePhone, waUrl,
    encodeLead, decodeLead,
    fileToInlinePart, callGemini, testConnection,
    extractJson, parseMarkdownTable, parseTxFromAnyText,
    createDictation,
  };
})(typeof self !== 'undefined' ? self : this);
