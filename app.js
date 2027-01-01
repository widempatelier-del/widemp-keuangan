/* Widemp Keuangan — antarmuka & penyimpanan lokal (IndexedDB) */
(() => {
  'use strict';
  const C = window.Core, DS = window.DriveSync;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rp = C.fmtRp;
  const fmtDate = (d) => { if (!d) return '-'; const [y, m, dd] = d.split('-'); return `${Number(dd)} ${C.BULAN[Number(m) - 1]} ${y}`; };
  const short = (n) => { const a = Math.abs(n); const s = n < 0 ? '-' : ''; return a >= 1e9 ? s + (a / 1e9).toFixed(1).replace('.', ',') + ' M' : a >= 1e6 ? s + (a / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' jt' : a >= 1e3 ? s + Math.round(a / 1e3) + ' rb' : s + a; };
  const fmtMoneyInput = (v) => { const n = C.parseNum(v); return n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''; };

  /* ---------------- Penyimpanan lokal ---------------- */
  const R = new Map();
  let db = null;
  const openDB = () => new Promise((res, rej) => {
    const r = indexedDB.open('widemp-keuangan', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('records', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const idbPut = (recs) => new Promise((res, rej) => {
    const tx = db.transaction('records', 'readwrite'); const st = tx.objectStore('records');
    recs.forEach((r) => st.put(r)); tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
  const idbAll = () => new Promise((res, rej) => {
    const q = db.transaction('records').objectStore('records').getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  const all = () => [...R.values()];
  const of = (type) => C.live(all(), type);

  async function save(type, data) {
    const rec = Object.assign({}, data, { id: data.id || C.uid(), type, updatedAt: Date.now() });
    R.set(rec.id, rec); await idbPut([rec]); queueSync(); if (rec.lib) queueLibPush(); return rec;
  }
  let libTimer = null, libAt = 0;
  function queueLibPush(delay = 4000) { clearTimeout(libTimer); libTimer = setTimeout(async () => { try { if (DS.isConnected() && DS.hasToken()) { await DS.libPush(all().filter((r) => r.lib)); toast('Pustaka harga tersimpan di Drive'); } } catch (e) { console.warn('lib push', e); } }, delay); }
  async function libCheck(force) { if (!force && Date.now() - libAt < 600000) return; libAt = Date.now(); try { const d = await DS.libPull(force); if (d && Array.isArray(d.records)) { const recs = d.records.filter((r) => r && r.id && r.lib); const m = C.mergeRecords(all().filter((r) => r.lib), recs); if (m.toLocal) { await applyMerged(m.records); toast('Pustaka harga diperbarui (' + recs.length + ' data)'); } } } catch (e) { console.warn('lib pull', e); } }
  async function saveMany(list) {
    const now = Date.now();
    const recs = list.map(([type, data], i) => Object.assign({}, data, { id: data.id || C.uid(), type, updatedAt: now + i }));
    recs.forEach((r) => R.set(r.id, r)); await idbPut(recs); queueSync(); return recs;
  }
  async function del(id) {
    const rec = Object.assign({}, R.get(id), { deleted: true, updatedAt: Date.now() });
    R.set(id, rec); await idbPut([rec]); queueSync();
  }
  // pustaka harga & AHSP bawaan (tanpa overhead/profit) dimuat otomatis sekali per versi di tiap perangkat
  const LIBV = 'ahsp-cianjur-2026-np1';
  async function libBundled() {
    if (window.WF_EDITION || location.protocol === 'file:') return;
    try { if (localStorage.getItem('wk_libv') === LIBV) return; } catch (e) { return; }
    try {
      const res = await fetch('data/pustaka-ahsp.json?v=' + LIBV, { cache: 'no-store' }); if (!res.ok) return;
      const d = await res.json(), recs = (d.records || []).filter((r) => r && r.id && r.lib);
      const m = C.mergeRecords(all().filter((r) => r.lib), recs);
      if (m.toLocal) await applyMerged(m.records);
      localStorage.setItem('wk_libv', LIBV);
      if (m.toLocal) toast('Pustaka harga & AHSP Cianjur dimuat (' + recs.length + ' data)');
    } catch (e) { console.warn('lib bundled', e); }
  }
  async function applyMerged(records) {
    const changed = [];
    for (const r of records) { const cur = R.get(r.id); if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) { R.set(r.id, r); changed.push(r); } }
    if (changed.length) await idbPut(changed);
    render();
  }

  const DEFAULT_CATS = {
    in: ['Pembayaran proyek', 'Jasa konsultasi', 'Lainnya'],
    out: ['Gaji & honor', 'Transportasi', 'Material', 'Tukang / subkon', 'Software & langganan', 'Operasional kantor', 'Pembangunan kantor', 'Cicilan rumah kantor', 'Cicilan hutang', 'Pajak', 'Lainnya'],
  };
  // Seed pakai id tetap & updatedAt 0 agar tidak menimpa data asli dan tidak dobel antar perangkat.
  async function seed() {
    const seeds = [];
    const add = (r) => { if (!R.has(r.id)) { R.set(r.id, r); seeds.push(r); } };
    add({ id: 'config', type: 'config', updatedAt: 0, businessName: 'Widemp Atelier', cats: DEFAULT_CATS });
    add({ id: 'acc-bank', type: 'account', updatedAt: 0, name: 'Rekening bank', scope: 'usaha', opening: 0 });
    add({ id: 'acc-cash', type: 'account', updatedAt: 0, name: 'Kas tunai', scope: 'usaha', opening: 0 });
    if (window.Studio) window.Studio.SEEDS().forEach(add);
    if (seeds.length) await idbPut(seeds);
  }
  const DEFAULT_BIZ = {
    businessName: 'Widemp Atelier', city: 'Cianjur', phone: '082251613598', email: '',
    tagline: 'THOUGHTFUL DESIGN. MEANINGFUL SPACES.', bank: 'Bank Central Asia', accName: 'Imandika Rinaldy Pasha', accNo: '4020336167',
    invPrefix: 'INV/WA', kwPrefix: 'KWC/WA', payDays: 3,
    invNotes: 'Harga tersebut belum termasuk pajak\nHarap dibayarkan maksimal 3 hari setelah invoice diberikan',
  };
  const cfg = () => Object.assign({ cats: DEFAULT_CATS }, DEFAULT_BIZ, R.get('config') || {});
  const bizInfo = () => { const c = cfg(); return { name: c.businessName, city: c.city, phone: c.phone, email: c.email, tagline: c.tagline, bank: c.bank, accName: c.accName, accNo: c.accNo }; };
  const cats = (kind) => (cfg().cats && cfg().cats[kind]) || DEFAULT_CATS[kind];

  /* ---------------- UI state ---------------- */
  const ui = { proj: '', period: (() => { const cm = C.monthKey(C.isoDate()); try { const v = localStorage.getItem('wk_period'); return v && v !== 'm3' && v !== 'm1' ? (/^\d{4}-\d{2}$/.test(v) && v !== cm ? cm : v) : cm; } catch (e) { return cm; } })(), tab: 'dash', pid: null, month: C.monthKey(C.isoDate()), kind: '', q: '', docKind: 'invoice' };
  const view = $('#view'), sheet = $('#sheet');
  const byId = (id) => R.get(id);

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
  }
  function openSheet(html, wide) { sheet.classList.toggle('wide', !!wide); sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); setTimeout(() => { const f = sheet.querySelector('input:not([type=hidden]),select'); if (f && !f.value && !sheet.contains(document.activeElement)) f.focus(); }, 50); }
  const closeSheet = () => { sheet.classList.remove('wide'); if (sheet.open) sheet.close(); };
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

  /* ---------------- Render ---------------- */
  function render() {
    $('#biz').textContent = 'WIDEMP';
    self.PDF_LOGO = cfg().logo || null;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
    const ST = window.Studio;
    const fn = { dash: vDash, gaji: vGaji, pajak: vPajak, piutang: vPiutang, hutang: vHutang, laporan: vLaporan, proj: ui.pid ? vProjectDetail : vProjects, cash: vCash, doc: vDocs, set: vSettings, quote: ST ? ST.vQuotes : vDash, cf: window.CostFee ? window.CostFee.view : vDash, data: ST ? ST.vData : vSettings }[ui.tab] || vDash;
    const keepScroll = window.scrollY;
    view.innerHTML = fn();
    window.scrollTo(0, keepScroll);
    paintSync();
    try { paintChrome(); pmHydrate(); if (ui.tab === 'dash') bindDash(); } catch (err) { console.warn(err); }
  }

  const scopeBadge = (a) => (a && a.scope === 'pribadi' ? ' <span class="badge">pribadi</span>' : a && a.scope === 'arsip' ? ' <span class="badge">arsip</span>' : '');
  const accName = (id) => (byId(id) && byId(id).name) || '(akun dihapus)';
  const projName = (id) => (byId(id) && !byId(id).deleted ? byId(id).name : '');
  const statusBadge = (t, today) => {
    if (t.remaining <= 0 && t.amount > 0) return '<span class="badge ok">Lunas</span>';
    if (t.billed) return t.dueDate && t.dueDate < today ? '<span class="badge late">Terlambat</span>' : '<span class="badge bill">Ditagih</span>';
    return '<span class="badge">Belum ditagih</span>';
  };

  /* ---------------- Pajak (PT Perorangan, per KBLI) ---------------- */
  const TAXCAT = {
    kk: { l: 'Konsultansi konstruksi', d: 'Desain arsitektur, perencanaan, pengawasan/MK (KBLI 71101/71102) · PPh Final Pasal 4(2) jasa konstruksi (PP 9/2022)' },
    pk: { l: 'Pekerjaan konstruksi', d: 'Bangun/renovasi/pemasangan fisik · PPh Final Pasal 4(2) jasa konstruksi (PP 9/2022)' },
    umkm: { l: 'Jasa non-konstruksi', d: 'Desain interior (KBLI 74120), produk, jasa lain · PPh Final UMKM 0,5% (PP 55/2022 s.t.d.d. PP 20/2026)' },
  };
  const taxCfg = () => Object.assign({ sbu: false, umkm: true }, cfg().tax || {});
  const taxRate = (cat) => { const t = taxCfg(); return cat === 'kk' ? (t.sbu ? 3.5 : 6) : cat === 'pk' ? (t.sbu ? 1.75 : 4) : (t.umkm ? 0.5 : 0); };
  function taxCatOf(p) {
    if (!p) return 'umkm';
    if (p.taxCat && TAXCAT[p.taxCat]) return p.taxCat;
    const s = ((p.service || '') + ' ' + (p.name || '')).toLowerCase();
    if (/interior|furnitur|produk|mebel/.test(s) && !/arsitek/.test(s)) return 'umkm';
    if (/bangun|renovasi|build|konstruksi fisik|pemasangan|instalasi|kontraktor/.test(s)) return 'pk';
    if (/pengawas|arsitek|desain|design|drafter|gambar|ded|konsult|perencana/.test(s)) return 'kk';
    return 'umkm';
  }
  const monthName = (k) => { const [y, m] = k.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }); };
  const nextMonth15 = (k) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m, 15); return C.isoDate(d); };
  function taxYear(year) {
    const accounts = of('account'), txs = of('tx'), ins = C.usahaTxs(accounts, txs).filter((t) => t.kind === 'in' && (t.date || '').slice(0, 4) === String(year));
    const paid = of('tx').filter((t) => t.kind === 'out' && t.taxKey);
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const k = year + '-' + String(m).padStart(2, '0'), l = ins.filter((t) => t.date.slice(0, 7) === k);
      const umkmBase = l.filter((t) => taxCatOf(byId(t.projectId)) === 'umkm').reduce((s, t) => s + t.amount, 0);
      const js = {}; // per proyek konstruksi
      l.filter((t) => taxCatOf(byId(t.projectId)) !== 'umkm').forEach((t) => { const p = byId(t.projectId), cat = taxCatOf(p); const o = js[t.projectId] = js[t.projectId] || { p, cat, base: 0, wh: !!(p && p.taxWithheld) }; o.base += t.amount; });
      const jl = Object.values(js).map((o) => Object.assign(o, { rate: taxRate(o.cat), tax: Math.round(o.base * taxRate(o.cat) / 100) }));
      const umkmTax = Math.round(umkmBase * taxRate('umkm') / 100), jsSelf = jl.filter((o) => !o.wh).reduce((s, o) => s + o.tax, 0), jsWh = jl.filter((o) => o.wh).reduce((s, o) => s + o.tax, 0);
      const pU = paid.filter((t) => t.taxKey === k + '|umkm').reduce((s, t) => s + t.amount, 0), pJ = paid.filter((t) => t.taxKey === k + '|jaskon').reduce((s, t) => s + t.amount, 0);
      months.push({ k, omzet: l.reduce((s, t) => s + t.amount, 0), umkmBase, umkmTax, jl, jsSelf, jsWh, pU, pJ, due: nextMonth15(k) });
    }
    return months;
  }
  function vPajak() {
    const today = C.isoDate(), year = ui.taxYear || today.slice(0, 4), M = taxYear(year), t = taxCfg(), curK = today.slice(0, 7);
    const omzet = M.reduce((s, m) => s + m.omzet, 0), pct = Math.min(100, Math.round(omzet / 4.8e9 * 100));
    const owe = M.filter((m) => m.k < curK || m.k === curK).reduce((s, m) => s + Math.max(0, m.umkmTax - m.pU) + Math.max(0, m.jsSelf - m.pJ), 0);
    const totTax = M.reduce((s, m) => s + m.umkmTax + m.jsSelf + m.jsWh, 0);
    const late = M.filter((m) => m.due < today && (m.umkmTax - m.pU > 0 || m.jsSelf - m.pJ > 0));
    const projects = of('project').filter((p) => p.status !== 'batal');
    return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Pajak</div><h1>Pajak</h1><p>Perkiraan pajak PT Perorangan per jenis jasa (KBLI): PPh Final UMKM 0,5% dan PPh Final jasa konstruksi.</p><div class="rule"></div></div>
      <label class="period">${ICON.cal}<select id="fTaxYear">${[0, 1, 2].map((i) => String(+today.slice(0, 4) - i)).map((y) => opt(y, 'Tahun ' + y, y === year)).join('')}</select></label></div>
    <div class="wd-hero"><div class="h-top"><span class="h-tag">Pajak belum disetor s/d bulan ini</span><span>${late.length ? late.length + ' masa lewat jatuh tempo' : 'Jatuh tempo tiap tgl 15 bulan berikutnya'}</span></div>
      <div class="h-big wd-count">${rp(owe)}</div>
      <div class="h-bar"><i data-w="${pct}%"></i></div><div class="h-sub"><span>Omzet ${year}: ${rp(omzet)}</span><span>${pct}% dari batas Rp4,8 M</span></div>
      <div class="h-act"><button class="h-btn" data-act="tax-set">⚙ Pengaturan pajak</button><span class="h-note">Total pajak ${year}: ${rp(totTax)}</span></div></div>
    ${pct >= 80 ? `<div class="note" style="border-color:#e5484d">Omzet sudah ${pct}% dari Rp4,8 miliar. Jika terlampaui, tahun berikutnya tidak bisa memakai PPh Final 0,5% dan wajib menjadi PKP (PPN). Konsultasikan dengan konsultan pajak.</div>` : ''}
    <div class="panel"><div class="panel-h"><h3>Per masa pajak (bulan)</h3></div>
      <div style="overflow-x:auto"><table class="act pajak-tbl"><thead><tr><th>Masa</th><th>Omzet diterima</th><th>PPh Final 0,5%</th><th>PPh Final jaskon (setor sendiri)</th><th>Dipotong klien</th><th>Jatuh tempo</th><th>Status</th></tr></thead><tbody>
      ${M.filter((m) => m.omzet || m.pU || m.pJ || m.k === curK).reverse().map((m) => {
        const sisaU = Math.max(0, m.umkmTax - m.pU), sisaJ = Math.max(0, m.jsSelf - m.pJ), done = !sisaU && !sisaJ;
        return `<tr><td data-l="Masa"><b>${monthName(m.k)}</b>${m.jl.length ? `<div class="muted-s">${m.jl.map((o) => esc((o.p ? o.p.name : 'Tanpa proyek') + ' ' + String(o.rate).replace('.', ',') + '% × ' + rp(o.base))).join('<br>')}</div>` : ''}</td>
          <td data-l="Omzet diterima">${rp(m.omzet)}</td><td data-l="PPh Final 0,5%">${rp(m.umkmTax)}${m.pU ? `<div class="muted-s">disetor ${rp(m.pU)}</div>` : ''}</td><td data-l="PPh Final jaskon">${rp(m.jsSelf)}${m.pJ ? `<div class="muted-s">disetor ${rp(m.pJ)}</div>` : ''}</td><td data-l="Dipotong klien">${m.jsWh ? rp(m.jsWh) + '<div class="muted-s">minta bukti potong</div>' : '-'}</td>
          <td data-l="Jatuh tempo">${fmtDate(m.due)}</td><td data-l="Status"><div>${!m.omzet ? '<span class="badge">Nihil</span>' : done ? '<span class="badge ok">Sudah disetor</span>' : `<span class="badge ${m.due < today ? 'late' : 'bill'}">${m.due < today ? 'Terlambat' : 'Belum'}</span>`}</div>
          ${sisaU ? `<div><button class="btn sm primary" data-act="tax-pay" data-k="${m.k}|umkm" data-amt="${sisaU}" style="margin-top:6px">Setor 0,5% ${rp(sisaU)}</button></div>` : ''}${sisaJ ? `<div><button class="btn sm primary" data-act="tax-pay" data-k="${m.k}|jaskon" data-amt="${sisaJ}" style="margin-top:6px">Setor jaskon ${rp(sisaJ)}</button></div>` : ''}</td></tr>`;
      }).join('') || '<tr><td colspan="7" class="empty">Belum ada pemasukan di tahun ini.</td></tr>'}</tbody></table></div></div>
    <div class="panel"><div class="panel-h"><h3>Jenis pajak per proyek</h3></div><div class="s muted" style="margin:-4px 0 8px">Ditebak dari jenis layanan. Ketuk untuk mengubah, termasuk bila klien badan/instansi memotong pajak langsung.</div>
      ${projects.map((p) => { const c = taxCatOf(p); return `<div class="row click" data-act="tax-proj" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(TAXCAT[c].l)} · tarif ${String(taxRate(c)).replace('.', ',')}%${c !== 'umkm' ? (p.taxWithheld ? ' · dipotong klien' : ' · setor sendiri') : ''}${p.taxCat ? '' : ' · <i>otomatis</i>'}</div></div><span class="badge">${esc(p.service || '-')}</span></div>`; }).join('') || '<div class="empty">Belum ada proyek.</div>'}</div>
    <div class="panel"><div class="panel-h"><h3>Dasar perhitungan</h3></div><div class="s" style="line-height:1.7">
      • <b>PPh Final UMKM 0,5%</b> dari omzet bruto bulanan untuk jasa non-konstruksi (mis. desain interior). PT Perorangan dapat memakainya tanpa batas waktu selama omzet ≤ Rp4,8 M/tahun (PP 20/2026). Bila punya Surat Keterangan PP 55, klien badan tidak memotong PPh 23.<br>
      • <b>PPh Final jasa konstruksi</b> (PP 9/2022): konsultansi konstruksi ${t.sbu ? '3,5% (punya SBU/SKK)' : '6% (tanpa SBU/SKK; 3,5% bila punya)'}; pekerjaan konstruksi ${t.sbu ? '1,75%' : '4% (tanpa SBU)'}. Penghasilan ini tidak ikut dihitung 0,5%. KBLI konstruksi di NIB tidak otomatis membuat semua transaksi kena tarif ini — tergantung jenis pekerjaannya.<br>
      • Belum PKP, jadi tidak memungut PPN. Setor paling lambat tgl 15 bulan berikutnya; SPT Tahunan Badan paling lambat 30 April.<br>
      <span class="muted">Ini perkiraan untuk membantu perencanaan, bukan nasihat pajak. Pastikan dengan konsultan pajak atau Kring Pajak 1500200.</span></div></div>`;
  }
  function taxSetForm() {
    const t = taxCfg();
    openSheet(`<form data-form="taxset">${head('Pengaturan pajak')}
      <label class="chk"><input type="checkbox" name="umkm" ${t.umkm ? 'checked' : ''}> Memakai PPh Final UMKM 0,5% (PT Perorangan, omzet ≤ Rp4,8 M)</label>
      <label class="chk"><input type="checkbox" name="sbu" ${t.sbu ? 'checked' : ''}> Punya SBU / sertifikat kompetensi konstruksi (tarif 3,5% & 1,75%)</label>
      <div class="note">Tanpa SBU/SKK: konsultansi konstruksi 6%, pekerjaan konstruksi 4%.</div>${foot()}</form>`);
  }
  function taxProjForm(p) {
    const c = taxCatOf(p);
    openSheet(`<form data-form="taxproj" data-id="${p.id}">${head('Jenis pajak – ' + esc(p.name))}
      <label>Jenis jasa</label><select name="taxCat"><option value="">Otomatis dari jenis layanan (${esc(TAXCAT[c].l)})</option>${Object.entries(TAXCAT).map(([k, v]) => opt(k, v.l, p.taxCat === k)).join('')}</select>
      <div class="s muted" style="margin:6px 0">${Object.values(TAXCAT).map((v) => '<b>' + v.l + '</b>: ' + v.d).join('<br>')}</div>
      <label class="chk"><input type="checkbox" name="taxWithheld" ${p.taxWithheld ? 'checked' : ''}> Klien (badan/instansi) memotong PPh langsung dan memberi bukti potong</label>${foot()}</form>`);
  }
  function taxPayForm(key, amt) {
    const [k, kind] = key.split('|'), acc = of('account').filter((a) => (a.scope || 'usaha') === 'usaha');
    openSheet(`<form data-form="taxpay" data-key="${key}">${head('Setor ' + (kind === 'umkm' ? 'PPh Final 0,5%' : 'PPh Final jasa konstruksi') + ' – ' + monthName(k))}
      <div class="cols"><div><label>Tanggal setor</label><input type="date" name="date" value="${C.isoDate()}" required></div><div><label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" value="${fmtMoneyInput(amt)}" required></div></div>
      <label>Dari akun</label><select name="accountId">${acc.map((a) => opt(a.id, a.name)).join('')}</select>
      <label>NTPN / kode billing (opsional)</label><input name="ntpn">${foot()}</form>`);
  }
  /* ---------------- Gaji tukang (data bersama aplikasi Proyek) ---------------- */

  /* ---------------- Gaji karyawan (bulanan) ---------------- */
  const salNet = (s) => (Number(s.base) || 0) + (Number(s.allow) || 0) + (Number(s.bonus) || 0) - (Number(s.deduct) || 0);
  function vGaji() {
    const seg = ui.gajiSeg || 'karyawan';
    const tabs = `<div class="seg sm" style="margin-bottom:14px">${[['karyawan', 'Karyawan (bulanan)'], ['tukang', 'Tukang harian']].map(([k, l]) => `<button data-act="gaji-seg" data-k="${k}" class="${seg === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (seg === 'tukang') return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Gaji</div><h1>Gaji</h1><p>Absensi, lembur, kasbon & slip upah tukang. Data sama dengan menu Gaji di aplikasi Proyek; pembayaran otomatis tercatat di Kas.</p><div class="rule"></div></div></div>${tabs}
      <div class="panel" style="padding:0;overflow:hidden"><iframe id="gajiFrame" src="proyek/?embed=gaji#gaji" title="Gaji tukang" style="width:100%;height:calc(100dvh - 250px);min-height:560px;border:0;display:block;background:transparent"></iframe></div>`;
    const emps = of('employee').sort((a, b) => (b.active !== false) - (a.active !== false) || a.name.localeCompare(b.name));
    const sals = of('salary').sort((a, b) => b.period.localeCompare(a.period) || b.date.localeCompare(a.date));
    const mk = C.isoDate().slice(0, 7), yr = mk.slice(0, 4);
    const paidThis = (e) => sals.some((s) => s.employeeId === e.id && s.period === mk);
    const act = emps.filter((e) => e.active !== false), unpaid = act.filter((e) => !paidThis(e));
    const yearTot = sals.filter((s) => s.period.slice(0, 4) === yr).reduce((s, x) => s + x.net, 0);
    const monthTot = act.reduce((s, e) => s + (Number(e.base) || 0) + (Number(e.allow) || 0), 0);
    return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Gaji</div><h1>Gaji</h1><p>Gaji bulanan karyawan & pemilik, lengkap dengan slip gaji PDF. Setiap pembayaran otomatis tercatat sebagai pengeluaran "Gaji & honor".</p><div class="rule"></div></div>
      <button class="btn primary" data-act="emp-new">+ Karyawan</button></div>${tabs}
      <div class="wd-hero"><div class="h-top"><span class="h-tag">Gaji ${monthName(mk)}</span><span>${act.length} karyawan aktif</span></div>
        <div class="h-big wd-count">${rp(monthTot)}</div><div class="h-bar"><i data-w="${act.length ? Math.round((act.length - unpaid.length) / act.length * 100) : 0}%"></i></div>
        <div class="h-sub"><span>${unpaid.length ? unpaid.length + ' belum dibayar bulan ini' : act.length ? 'Semua sudah dibayar' : 'Belum ada karyawan'}</span><span>Total gaji ${yr}: ${rp(yearTot)}</span></div>
        <div class="h-act"><button class="h-btn" data-act="sal-new">+ Bayar gaji</button></div></div>
      <div class="panel"><div class="panel-h"><h3>Karyawan</h3></div>
        ${emps.map((e) => `<div class="row"><div class="grow click" data-act="emp-edit" data-id="${e.id}"><div class="t">${esc(e.name)} ${e.active === false ? '<span class="badge">nonaktif</span>' : ''}</div>
          <div class="s">${esc(e.role || '-')} · gaji pokok ${rp(e.base)}${Number(e.allow) ? ' + tunjangan ' + rp(e.allow) : ''}</div></div>
          ${e.active !== false ? (paidThis(e) ? '<span class="badge ok">Sudah dibayar</span>' : `<button class="btn sm primary" data-act="sal-new" data-id="${e.id}">Bayar ${monthName(mk).split(' ')[0]}</button>`) : ''}</div>`).join('') || '<div class="empty">Belum ada karyawan. Ketuk "+ Karyawan".</div>'}</div>
      <div class="panel"><div class="panel-h"><h3>Riwayat penggajian</h3></div>
        ${sals.map((s) => `<div class="row"><div class="grow click" data-act="sal-edit" data-id="${s.id}"><div class="t">${esc(s.name)} · ${monthName(s.period)}</div>
          <div class="s">${esc(s.number || '')} · dibayar ${fmtDate(s.date)}${Number(s.deduct) ? ' · potongan ' + rp(s.deduct) : ''}</div></div>
          <b style="white-space:nowrap">${rp(s.net)}</b><button class="btn sm" data-act="sal-pdf" data-id="${s.id}">Slip PDF</button></div>`).join('') || '<div class="empty">Belum ada penggajian.</div>'}</div>`;
  }
  function empForm(e) {
    e = e || { active: true };
    openSheet(`<form data-form="emp" data-id="${e.id || ''}">${head(e.id ? 'Ubah karyawan' : 'Karyawan baru')}
      <label>Nama</label><input name="name" value="${esc(e.name || '')}" required>
      <div class="cols"><div><label>Jabatan</label><input name="role" value="${esc(e.role || '')}" placeholder="mis. Drafter"></div><div><label>Mulai bekerja</label><input type="date" name="start" value="${e.start || ''}"></div></div>
      <div class="cols"><div><label>Gaji pokok / bulan</label><input name="base" class="money" inputmode="numeric" value="${fmtMoneyInput(e.base || 0)}" required></div><div><label>Tunjangan tetap / bulan</label><input name="allow" class="money" inputmode="numeric" value="${fmtMoneyInput(e.allow || 0)}"></div></div>
      <div class="cols"><div><label>No. HP</label><input name="phone" value="${esc(e.phone || '')}"></div><div><label>Rekening (untuk slip)</label><input name="bank" value="${esc(e.bank || '')}" placeholder="BCA 123…"></div></div>
      <label class="chk"><input type="checkbox" name="active" ${e.active !== false ? 'checked' : ''}> Masih aktif</label>
      ${foot(e.id ? `<button class="btn danger" type="button" data-act="emp-del" data-id="${e.id}">Hapus</button>` : '')}</form>`);
  }
  function salForm(s, empId) {
    const emps = of('employee').filter((e) => e.active !== false || (s && s.employeeId === e.id));
    if (!emps.length) { toast('Tambahkan karyawan dulu'); return empForm(); }
    const e = byId((s && s.employeeId) || empId) || emps[0], mk = C.isoDate().slice(0, 7);
    s = s || { employeeId: e.id, period: mk, date: C.isoDate(), base: e.base, allow: e.allow || 0, bonus: 0, deduct: 0 };
    const acc = of('account').filter((a) => (a.scope || 'usaha') === 'usaha');
    openSheet(`<form data-form="sal" data-id="${s.id || ''}">${head(s.id ? 'Ubah penggajian' : 'Bayar gaji')}
      <label>Karyawan</label><select name="employeeId" id="salEmp">${emps.map((x) => opt(x.id, x.name + (x.role ? ' – ' + x.role : ''), x.id === s.employeeId)).join('')}</select>
      <div class="cols"><div><label>Periode gaji</label><input type="month" name="period" value="${s.period}" required></div><div><label>Tanggal dibayar</label><input type="date" name="date" value="${s.date}" required></div></div>
      <div class="cols"><div><label>Gaji pokok</label><input name="base" class="money sal-n" inputmode="numeric" value="${fmtMoneyInput(s.base)}"></div><div><label>Tunjangan</label><input name="allow" class="money sal-n" inputmode="numeric" value="${fmtMoneyInput(s.allow)}"></div></div>
      <div class="cols"><div><label>Lembur / bonus</label><input name="bonus" class="money sal-n" inputmode="numeric" value="${fmtMoneyInput(s.bonus)}"></div><div><label>Potongan</label><input name="deduct" class="money sal-n" inputmode="numeric" value="${fmtMoneyInput(s.deduct)}"></div></div>
      <label>Keterangan potongan (opsional)</label><input name="deductNote" value="${esc(s.deductNote || '')}" placeholder="mis. kasbon, BPJS">
      <label>Dibayar dari akun</label><select name="accountId">${acc.map((a) => opt(a.id, a.name, a.id === s.accountId)).join('')}</select>
      <div class="note">Gaji bersih: <b id="salNet">${rp(salNet(s))}</b></div>
      ${foot(s.id ? `<button class="btn danger" type="button" data-act="sal-del" data-id="${s.id}">Hapus</button>` : '')}</form>`);
  }
  function salRefresh(f) {
    const v = (n) => C.parseNum(f[n].value);
    const net = v('base') + v('allow') + v('bonus') - v('deduct'), el = $('#salNet', f); if (el) el.textContent = rp(net);
  }
  async function salPdf(s, btn) {
    const lbl = btn.textContent; btn.disabled = true; btn.textContent = 'Menyiapkan…';
    try {
      const blob = await salSlip(s), name = `Slip_Gaji_${s.name.replace(/[^\w]+/g, '-')}_${s.period}.pdf`, file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) await navigator.share({ files: [file], title: name });
      else { const url = URL.createObjectURL(blob), l = document.createElement('a'); l.href = url; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
    } catch (err) { if (!(err && err.name === 'AbortError')) toast('Gagal: ' + err.message); }
    finally { btn.disabled = false; btn.textContent = lbl; }
  }
  function salSlip(s) {
    const P = window.WidempPDF, d = new P.Doc(), COL = P.COL, PW = P.PW, X0 = 62, X1 = PW - 62, biz = bizInfo(), e = byId(s.employeeId) || {};
    const L = (t, x, y, o) => P.label(d, t, x, y, o);
    d.logo(X0 + 2, 30, 155); d.line(X0, 138, X1, 138, COL.tan, 0.8);
    d.text('SLIP GAJI', PW / 2, 172, { font: 'B', size: 22, color: COL.dark, align: 'center' });
    d.text('PAYSLIP · ' + monthName(s.period).toUpperCase(), PW / 2, 189, { font: 'B', size: 7, color: COL.tan, align: 'center', spacing: 0.4 });
    L('No. Slip', X0 + 7, 216); L('Tanggal dibayar', X1 - 7, 216, { align: 'right' });
    d.text(s.number || '-', X0 + 7, 234, { font: 'B', size: 10, color: COL.dark });
    d.text(C.tanggalPanjang(s.date), X1 - 7, 234, { size: 10, align: 'right' });
    d.line(X0, 245, X1, 245, COL.line, 0.8);
    let y = 266;
    [['Nama', s.name], ['Jabatan', s.role || e.role || '-'], ['Periode', monthName(s.period)], ['Rekening', e.bank || '-']].forEach(([k, v], i) => {
      const x = i % 2 ? (X0 + X1) / 2 + 6 : X0, yy = y + Math.floor(i / 2) * 34;
      L(k, x, yy); d.text(v, x, yy + 15, { font: i ? 'R' : 'B', size: 10.5, color: COL.dark });
    });
    y += 78;
    const row = (k, v, o = {}) => { d.line(X0, y + 22, X1, y + 22, COL.line, 0.6); d.text(k, X0 + 8, y + 15, { size: 9.5, font: o.b ? 'B' : 'R', color: o.c || COL.text }); d.text(v, X1 - 8, y + 15, { size: 9.5, font: o.b ? 'B' : 'R', align: 'right', color: o.c || COL.text }); y += 22; };
    d.rect(X0, y, X1 - X0, 20, COL.cream); L('Pendapatan', X0 + 8, y + 13); y += 20;
    row('Gaji pokok', C.fmtRp(s.base)); if (Number(s.allow)) row('Tunjangan', C.fmtRp(s.allow)); if (Number(s.bonus)) row('Lembur / bonus', C.fmtRp(s.bonus));
    row('Total pendapatan', C.fmtRp((+s.base || 0) + (+s.allow || 0) + (+s.bonus || 0)), { b: true });
    y += 10; d.rect(X0, y, X1 - X0, 20, COL.cream); L('Potongan', X0 + 8, y + 13); y += 20;
    row(s.deductNote || 'Potongan', Number(s.deduct) ? '− ' + C.fmtRp(s.deduct) : C.fmtRp(0));
    y += 14; d.rect(X0, y, X1 - X0, 56, COL.cream, COL.tan, 0.8);
    L('Gaji bersih diterima', X0 + 9, y + 17); d.text(C.fmtRp(s.net), X0 + 9, y + 43, { font: 'B', size: 20, color: COL.dark });
    y += 74; L('Terbilang', X0, y); y += 16 + d.lines(C.terbilang(s.net), X0, y + 16, X1 - X0, { font: 'I', size: 10, color: COL.dark }) + 22;
    d.text(`${biz.city || 'Cianjur'}, ${C.tanggalPanjang(s.date)}`, X1, y, { size: 9.5, align: 'right' });
    L('Diterima oleh', X0, y + 18); L('Disetujui oleh', X1, y + 18, { align: 'right' });
    d.line(X0, y + 86, X0 + 150, y + 86, COL.line, 0.8); d.line(X1 - 150, y + 86, X1, y + 86, COL.line, 0.8);
    d.text(s.name, X0, y + 100, { font: 'B', size: 9.5, color: COL.dark });
    d.text(cfg().signerName || biz.name || '', X1, y + 100, { font: 'B', size: 9.5, color: COL.dark, align: 'right' });
    d.text(cfg().signerTitle || '', X1, y + 112, { size: 8, color: COL.gray, align: 'right' });
    d.line(X0, P.PH - 46, X1, P.PH - 46, COL.line, 0.8);
    d.text([biz.email, biz.name].filter(Boolean).join(' · '), PW / 2, P.PH - 36, { size: 7, color: COL.gray, align: 'center' });
    d.text('Dokumen ini rahasia – hanya untuk karyawan yang bersangkutan', PW / 2, P.PH - 27, { font: 'B', size: 6.5, color: COL.tan, align: 'center', spacing: 0.3 });
    return d.build(s.number || 'Slip gaji');
  }

  /* ---------------- Rincian kartu Ringkasan ---------------- */
  function finDrill(k) {
    const accounts = of('account'), txs = of('tx'), terms = of('term'), { cur } = rangeOf(ui.period);
    const U = C.usahaTxs(accounts, txs).sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || 0) - (a.updatedAt || 0));
    const sumOf = (p) => C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs);
    const projs = of('project').filter((p) => p.status !== 'batal');
    let title = '', sub = '', body = '';
    const pRow = (p, right, s) => `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${s}</div></div><div class="amt">${right}</div></div>`;
    const byCat = (l) => { const m = {}; l.forEach((t) => { m[t.category || 'Lainnya'] = (m[t.category || 'Lainnya'] || 0) + t.amount; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    if (k === 'in' || k === 'out') {
      const l = U.filter((t) => t.kind === k && t.date >= cur.start && t.date <= cur.end), tot = l.reduce((s, t) => s + t.amount, 0);
      title = k === 'in' ? 'Total pendapatan' : 'Pengeluaran'; sub = `${cur.label} · ${l.length} transaksi · ${rp(tot)}`;
      body = `<div class="dsec">Per kategori</div>${byCat(l).map(([c, v]) => `<div class="row"><div class="grow"><div class="t">${esc(c)}</div><div class="bar"><i style="width:${tot ? Math.round(v / tot * 100) : 0}%"></i></div></div><div class="amt">${rp(v)}</div></div>`).join('')}
        <div class="dsec">Transaksi</div>${l.map(txRow).join('') || '<div class="empty">Tidak ada transaksi.</div>'}`;
    } else if (k === 'saldo') {
      const op = accounts.filter((a) => (a.scope || 'usaha') === 'usaha').reduce((s, a) => s + (Number(a.opening) || 0), 0);
      const ti = U.filter((t) => t.kind === 'in').reduce((s, t) => s + t.amount, 0), to = U.filter((t) => t.kind === 'out').reduce((s, t) => s + t.amount, 0);
      title = 'Saldo kas'; sub = 'Dari awal pencatatan sampai hari ini';
      body = `${[['Saldo awal akun', rp(op)], ['Total pemasukan', '+' + rp(ti)], ['Total pengeluaran', '−' + rp(to)], ['<b>Saldo sekarang</b>', '<b>' + rp(op + ti - to) + '</b>']].map(([a, b]) => `<div class="row"><div class="grow"><div class="t">${a}</div></div><div class="amt">${b}</div></div>`).join('')}
        <div class="dsec">Per akun</div>${accounts.filter((a) => (a.scope || 'usaha') === 'usaha').map((a) => `<div class="row"><div class="grow"><div class="t">${esc(a.name)}</div></div><div class="amt">${rp(C.balanceAt([a], txs, '9999-12-31'))}</div></div>`).join('')}
        <div class="dsec">Pengeluaran per kategori (semua)</div>${byCat(U.filter((t) => t.kind === 'out')).map(([c, v]) => `<div class="row"><div class="grow"><div class="t">${esc(c)}</div></div><div class="amt">${rp(v)}</div></div>`).join('')}
        <div class="dsec">20 transaksi terakhir</div>${U.slice(0, 20).map(txRow).join('')}`;
    } else if (k === 'active') {
      const l = projs.filter((p) => p.status === 'aktif'); title = 'Proyek aktif'; sub = l.length + ' proyek · ketuk untuk membuka';
      body = l.map((p) => { const s = sumOf(p), pc = s.contract ? Math.round(s.received / s.contract * 100) : 0; return pRow(p, rp(s.received), `${esc(p.client || '-')} · progres ${p.progress || 0}% · terbayar ${pc}% dari ${rp(s.contract)}<div class="bar"><i style="width:${Math.min(100, p.progress || 0)}%"></i></div>`); }).join('') || '<div class="empty">Tidak ada proyek aktif.</div>';
    } else if (k === 'contract' || k === 'received') {
      const l = projs.map((p) => [p, sumOf(p)]).sort((a, b) => (k === 'contract' ? b[1].contract - a[1].contract : b[1].received - a[1].received));
      const tot = l.reduce((s, [, x]) => s + (k === 'contract' ? x.contract : x.received), 0);
      title = k === 'contract' ? 'Total nilai kontrak' : 'Sudah terbayar'; sub = `${l.length} proyek · ${rp(tot)}`;
      body = l.map(([p, s]) => pRow(p, rp(k === 'contract' ? s.contract : s.received), k === 'contract' ? `${esc(p.client || '-')} · ${esc(p.status)}` : `${s.contract ? Math.round(s.received / s.contract * 100) : 0}% dari ${rp(s.contract)}`)).join('');
    } else if (k === 'remaining') {
      title = 'Sisa tagihan'; let rows = '', tb = 0, tu = 0;
      projs.forEach((p) => sumOf(p).sched.forEach((t) => { if (t.remaining <= 0) return; t.billed ? tb += t.remaining : tu += t.remaining;
        rows += `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)} · ${esc(t.label)}</div><div class="s">${t.billed ? '<span class="badge bill">Sudah ditagih</span>' : '<span class="badge">Belum ditagih</span>'}${t.dueDate ? ' · jatuh tempo ' + fmtDate(t.dueDate) : ''}</div></div><div class="amt">${rp(t.remaining)}</div></div>`; }));
      sub = `Sudah ditagih ${rp(tb)} · belum ditagih ${rp(tu)}`; body = rows || '<div class="empty">Semua sudah lunas.</div>';
    }
    openSheet(`<div class="sbody"><div style="display:flex;align-items:center;gap:8px">${head(title)}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div><div class="s muted" style="margin:-2px 0 8px">${sub}</div>${body}</div>`);
  }

  /* ----- Ringkasan ----- */
  const ICON = {
    up: '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 7-7M15 8h5v5"/></svg>',
    cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 11h10.2L20 8H6.2M9 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z"/></svg>',
    wallet: '<svg viewBox="0 0 24 24"><path d="M4 7a2 2 0 012-2h11v3M4 7v11a2 2 0 002 2h13V8H6a2 2 0 01-2-1zM16 14h.01"/></svg>',
    layers: '<svg viewBox="0 0 24 24"><path d="M12 4l9 5-9 5-9-5 9-5zM3 14l9 5 9-5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  };
  function delta(cur, prev, goodWhenUp = true) {
    const p = C.pctChange(cur, prev);
    if (p === null) return '<span class="muted">Belum ada data periode sebelumnya</span>';
    const up = p >= 0, good = up === goodWhenUp;
    return `<span class="${good ? 'up' : 'dn'}">${up ? '▲' : '▼'} ${up ? '+' : '−'}${Math.abs(p).toFixed(1).replace('.', ',')}%</span> dari periode sebelumnya`;
  }
  function kpi(icon, label, value, sub, dk) {
    return `<div class="stat kpi${dk ? ' drill' : ''}"${dk ? ` data-act="drill" data-k="${dk}"` : ''}><div class="ic">${icon}</div><div class="b"><div class="l">${label}</div><div class="v">${value}</div><div class="d">${sub}</div></div></div>`;
  }
  function liabPanel(compact) {
    const ls = of('liability'), mk = C.monthKey(C.isoDate()), txs = of('tx');
    if (!ls.length && compact) return '';
    const rows = ls.map((l) => Object.assign({ l }, C.liabilitySummary(l, txs, mk))).sort((a, b) => b.remaining - a.remaining);
    const total = rows.reduce((s, r) => s + r.remaining, 0), dueNow = rows.filter((r) => r.dueThisMonth).reduce((s, r) => s + Math.min(r.monthly, r.remaining) - r.thisMonth, 0);
    return `<div class="panel"><div class="panel-h"><h3>Kewajiban &amp; Cicilan</h3><span style="font-weight:700">${rp(total)}</span></div>
      ${dueNow ? `<div class="s muted" style="margin:-4px 0 6px">Cicilan bulan ini belum dibayar: <b class="warn">${rp(dueNow)}</b></div>` : ''}
      ${rows.length ? rows.map((r) => { const pct = r.total ? Math.round((r.paid / r.total) * 100) : 0; return `
        <div class="row" style="align-items:flex-start"><div class="grow"><div class="t click" data-act="edit-liab" data-id="${r.l.id}" style="cursor:pointer">${esc(r.l.name)} ${r.remaining <= 0 ? '<span class="badge ok">Lunas</span>' : r.dueThisMonth ? '<span class="badge bill">Bulan ini belum</span>' : r.monthly ? '<span class="badge ok">Bulan ini ✓</span>' : ''}</div>
          <div class="s">Sisa ${rp(r.remaining)} dari ${rp(r.total)}${r.monthly ? ` · ${rp(r.monthly)}/bulan${r.monthsLeft ? ' · ±' + (r.monthsLeft >= 24 ? Math.round(r.monthsLeft / 12) + ' tahun' : r.monthsLeft + ' bulan') + ' lagi' : ''}` : ''}</div>
          <div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>
          ${r.remaining > 0 ? `<div class="actions" style="margin:8px 0 0"><button class="btn sm primary" data-act="pay-liab" data-id="${r.l.id}">Bayar cicilan</button></div>` : ''}</div>
          <div class="amt">${pct}%</div></div>`; }).join('') : '<div class="empty">Belum ada kewajiban.</div>'}
      ${compact ? '' : '<div class="actions"><button class="btn sm" data-act="new-liab">+ Tambah kewajiban</button></div>'}</div>`;
  }
  function liabForm(l) {
    const outCats = cats('out');
    openSheet(`<form data-form="liab" data-id="${l ? l.id : ''}">${head(l ? 'Ubah kewajiban' : 'Kewajiban baru')}
      <label>Nama</label><input name="name" required value="${esc(l ? l.name : '')}" placeholder="mis. Cicilan rumah kantor">
      <div class="cols"><div><label>Total kewajiban (Rp)</label><input name="total" class="money" inputmode="numeric" required value="${fmtMoneyInput(l ? l.total : '')}"></div>
      <div><label>Sudah dibayar sebelum aplikasi (Rp)</label><input name="paidBefore" class="money" inputmode="numeric" value="${fmtMoneyInput(l ? l.paidBefore : '')}"></div></div>
      <div class="cols"><div><label>Cicilan per bulan (Rp, kosongkan bila tidak tetap)</label><input name="monthly" class="money" inputmode="numeric" value="${fmtMoneyInput(l ? l.monthly : '')}"></div>
      <div><label>Kategori pengeluaran</label><select name="category">${outCats.map((c) => opt(c, c, l ? l.category === c : c === 'Cicilan hutang')).join('')}</select></div></div>
      <label>Catatan</label><input name="note" value="${esc(l ? l.note : '')}">
      <div class="note">Pembayaran yang dicatat lewat "Bayar cicilan" otomatis mengurangi sisa.</div>
      ${foot(l ? '<button class="btn danger" type="button" data-act="del-liab" data-id="' + l.id + '">Hapus</button>' : '')}</form>`);
  }
  function billingTotals() {
    const terms = of('term'), txs = of('tx');
    let contract = 0, received = 0, billed = 0;
    for (const p of of('project')) {
      if (p.status === 'batal') continue;
      const s = C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs);
      contract += s.contract; received += s.received; billed += s.billedOutstanding;
    }
    return { contract, received, remaining: Math.max(0, contract - received), billed };
  }
  function billingCards() {
    const b = billingTotals(), pct = b.contract ? Math.round((b.received / b.contract) * 100) : 0;
    return `<div class="grid g3" style="margin-top:16px">
      ${kpi(ICON.layers, 'Total Nilai Kontrak', rp(b.contract), 'Semua proyek, kecuali yang batal', 'contract')}
      ${kpi(ICON.up, 'Sudah Terbayar', rp(b.received), `<span class="up">${pct}%</span> dari nilai kontrak<div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>`, 'received')}
      ${kpi(ICON.wallet, 'Sisa Tagihan', rp(b.remaining), b.billed ? `${rp(b.billed)} sudah ditagih, menunggu bayar` : 'Belum ada yang sedang ditagih', 'remaining')}
    </div>`;
  }
  /* ================= WIDEMP STUDIO · KEUANGAN ================= */
  const pad2 = (n) => String(n).padStart(2, '0');
  function rangeOf(p) {
    if (/^\d{4}-\d{2}$/.test(p || '')) {
      const [y, m] = p.split('-').map(Number);
      const mk = (yy, mm) => { const d = new Date(yy, mm - 1, 1), key = d.getFullYear() + '-' + pad2(d.getMonth() + 1), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return { start: key + '-01', end: key + '-' + pad2(last), months: [{ key, label: monthName(key) }], label: monthName(key), single: true }; };
      return { cur: mk(y, m), prev: mk(y, m - 1) };
    }
    return C.periodRange(p);
  }
  // data aplikasi Proyek (perangkat yang sama) — untuk foto sampul & foto studio
  let PMC = null, PMT = 0;
  function pmData() { if (Date.now() - PMT > 4000) { PMT = Date.now(); try { PMC = JSON.parse(localStorage.getItem('widemp_pm_cache') || 'null'); } catch (e) { PMC = null; } } return PMC || {}; }
  function pmProj(finId) { return (pmData().projects || []).find((x) => x.finId === finId) || null; }
  function pmCover(finId) {
    const d = pmData(), p = pmProj(finId); if (!p) return '';
    if (p.cover) return p.cover;
    const c = (d.concepts || []).find((x) => x.pid === p.id && (x.photos || []).length); if (c) return c.photos[0];
    const r = (d.reports || []).filter((x) => x.pid === p.id && (x.photos || []).length).sort((a, b) => (a.date < b.date ? 1 : -1))[0]; return r ? r.photos[0] : '';
  }
  const PMIMG = {};
  function pmBlobGet(id) { return new Promise((res) => { try { const r = indexedDB.open('widemp-proyek-file', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => { try { const q = r.result.transaction('f').objectStore('f').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } }; r.onerror = () => res(null); } catch (e) { res(null); } }); }
  async function pmUrl(ref) {
    if (!ref) return ''; if (/^(data:|https?:|blob:)/.test(ref)) return ref; if (PMIMG[ref]) return PMIMG[ref];
    const local = ref.slice(0, 3) === 'lc:', id = local ? ref : ref.slice(3);
    let b = await pmBlobGet(id);
    if (!b && !local && DS.hasToken()) { try { const tok = localStorage.getItem('wk_tok'); const r = await fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media', { headers: { Authorization: 'Bearer ' + tok } }); if (r.ok) b = await r.blob(); } catch (e) { /* abaikan */ } }
    return b ? (PMIMG[ref] = URL.createObjectURL(b)) : '';
  }
  function pmHydrate() { document.querySelectorAll('img[data-pm]').forEach((im) => { const ref = im.getAttribute('data-pm'); im.removeAttribute('data-pm'); pmUrl(ref).then((u) => { if (u) { im.src = u; im.classList.add('ok'); } else im.closest('.kp-img, .kh-img')?.classList.add('noimg'); }); }); }
  const pmImg = (ref, alt) => ref ? `<img data-pm="${esc(ref)}" alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">` : `<span class="ph">${esc((alt || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;

  const hideAmt = () => { try { return localStorage.getItem('wk_hide') === '1'; } catch (e) { return false; } };
  const KC = ['#7a5236', '#a77a57', '#c9a27e', '#dcc3a6', '#efe2d2'];
  const stLabel = { aktif: 'Berjalan', tunda: 'Ditunda', selesai: 'Selesai', batal: 'Batal' };
  function dchg(cur, prev, goodUp) { const p = C.pctChange(cur, prev); if (p === null) return '<span class="kd mut">—</span>'; const up = p >= 0, good = up === goodUp; return `<span class="kd ${good ? 'up' : 'dn'}">${up ? '↑' : '↓'} ${up ? '+' : '−'}${Math.abs(p).toFixed(1).replace('.', ',')}%</span>`; }

  /* ---- data arus kas per periode ---- */
  function flowData(r) {
    const accounts = of('account'), txs = of('tx'), U = C.usahaTxs(accounts, txs), today = C.isoDate();
    const B = [];
    if (r.single) {
      const end = r.end < today || r.start > today ? r.end : today;
      for (let d = new Date(r.start + 'T00:00'); C.isoDate(d) <= end; d.setDate(d.getDate() + 1)) { const k = C.isoDate(d); B.push({ k, label: String(d.getDate()) + ' ' + C.BULAN[d.getMonth()], s: k, e: k }); }
    } else r.months.forEach((m) => { const last = new Date(+m.key.slice(0, 4), +m.key.slice(5), 0).getDate(); B.push({ k: m.key, label: m.label.split(' ')[0], s: m.key + '-01', e: m.key + '-' + pad2(last) }); });
    let ci = 0, co = 0;
    B.forEach((b) => { const l = U.filter((t) => t.date >= b.s && t.date <= b.e); b.in = l.filter((t) => t.kind === 'in').reduce((s, t) => s + t.amount, 0); b.out = l.filter((t) => t.kind === 'out').reduce((s, t) => s + t.amount, 0); ci += b.in; co += b.out; b.cin = ci; b.cout = co; b.bal = C.balanceAt(accounts, txs, b.e); });
    return B;
  }
  function flowSVG(B, mode) {
    const W = 680, H = 280, L = 48, R = 14, T = 16, Bt = 30;
    if (!B.length) return '<div class="empty">Belum ada data.</div>';
    const vals = mode === 'kum' ? B.flatMap((b) => [b.cin, b.cout]) : B.flatMap((b) => [b.in, b.out, Math.max(0, b.bal)]);
    const minBal = mode === 'kum' ? 0 : Math.min(0, ...B.map((b) => b.bal)), top = Math.max(0, ...vals), span = Math.max(top, -minBal, 100000);
    const stepV = niceMax(span / 4), max = Math.max(stepV, Math.ceil(top / stepV) * stepV), lo = minBal < 0 ? -Math.ceil(-minBal / stepV) * stepV : 0;
    const Y = (v) => T + (H - T - Bt) * (1 - (v - lo) / (max - lo)), n = B.length, cw = (W - L - R) / n, X = (i) => L + cw * i + cw / 2;
    let g = '';
    for (let v = lo; v <= max + stepV / 2; v += stepV) g += `<line x1="${L}" y1="${Y(v)}" x2="${W - R}" y2="${Y(v)}" class="gl${v === 0 ? ' z' : ''}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${short(v)}</text>`;
    const every = Math.max(1, Math.ceil(n / 6));
    const lab = B.map((b, i) => (i % every === 0 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(b.label)}</text>` : '')).join('');
    const line = (k) => B.map((b, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(b[k]).toFixed(1)}`).join(' ');
    let body = '';
    if (mode === 'kum') {
      body = `<path d="${line('cin')} L${X(n - 1)},${Y(0)} L${X(0)},${Y(0)}Z" class="ar-in"/><path d="${line('cin')}" class="ln-in"/><path d="${line('cout')}" class="ln-out"/>`;
    } else {
      const bw = Math.max(2, Math.min(14, cw * 0.32));
      body = B.map((b, i) => `<rect x="${X(i) - bw - 1}" y="${Y(b.in)}" width="${bw}" height="${Math.max(0, Y(0) - Y(b.in))}" rx="2" class="b-in" style="--d:${i * 18}ms"/><rect x="${X(i) + 1}" y="${Y(b.out)}" width="${bw}" height="${Math.max(0, Y(0) - Y(b.out))}" rx="2" class="b-out" style="--d:${i * 18}ms"/>`).join('') +
        `<path d="${line('bal')}" class="ln-bal"/>` + B.map((b, i) => (n <= 14 || i % every === 0 || i === n - 1 ? `<circle cx="${X(i)}" cy="${Y(b.bal)}" r="3.5" class="dt-bal"/>` : '')).join('');
    }
    const hit = B.map((b, i) => `<rect x="${X(i) - cw / 2}" y="${T}" width="${cw}" height="${H - T - Bt}" fill="transparent" data-fi="${i}"/>`).join('');
    return `<div class="kchart"><svg viewBox="0 0 ${W} ${H}" class="kflow ${mode}">${g}${body}${lab}<line class="cur" x1="0" x2="0" y1="${T}" y2="${H - Bt}" style="display:none"/>${hit}</svg><div class="ktip" hidden></div></div>`;
  }
  function projFlowSVG(r) {
    const txs = of('tx').filter((t) => t.projectId && t.date >= r.start && t.date <= r.end);
    const rows = of('project').map((p) => ({ p, in: txs.filter((t) => t.projectId === p.id && t.kind === 'in').reduce((s, t) => s + t.amount, 0), out: txs.filter((t) => t.projectId === p.id && t.kind === 'out').reduce((s, t) => s + t.amount, 0) })).filter((x) => x.in || x.out).sort((a, b) => b.in - a.in);
    if (!rows.length) return '<div class="empty">Belum ada transaksi proyek di periode ini.</div>';
    const max = Math.max(...rows.flatMap((x) => [x.in, x.out]));
    return `<div class="kpf">${rows.map((x, i) => `<div class="kpf-r click" data-act="open-project" data-id="${x.p.id}" style="--i:${i}"><div class="kpf-n">${esc(x.p.name)}</div><div class="kpf-b"><i class="in" style="--w:${x.in / max * 100}%"></i><i class="out" style="--w:${x.out / max * 100}%"></i></div><div class="kpf-v"><b>${short(x.in)}</b><span>−${short(x.out)}</span></div></div>`).join('')}</div>`;
  }
  function donut(r) {
    const U = C.usahaTxs(of('account'), of('tx')).filter((t) => t.kind === 'out' && t.date >= r.start && t.date <= r.end);
    const tot = U.reduce((s, t) => s + t.amount, 0), m = {};
    U.forEach((t) => { const c = t.category || 'Lainnya'; m[c] = (m[c] || 0) + t.amount; });
    let e = Object.entries(m).sort((a, b) => b[1] - a[1]); if (e.length > 5) e = e.slice(0, 4).concat([['Lainnya', e.slice(4).reduce((s, x) => s + x[1], 0)]]);
    const Rr = 54, CC = 2 * Math.PI * Rr; let off = 0;
    const segs = e.map(([c, v], i) => { const len = tot ? v / tot * CC : 0, s = `<circle r="${Rr}" cx="70" cy="70" stroke="${KC[i]}" stroke-dasharray="${len.toFixed(1)} ${(CC - len).toFixed(1)}" stroke-dashoffset="${(-off).toFixed(1)}" style="--d:${i * 120}ms"/>`; off += len; return s; }).join('');
    return `<div class="kdon"><div class="kdon-c"><svg viewBox="0 0 140 140">${tot ? segs : `<circle r="${Rr}" cx="70" cy="70" stroke="var(--line)"/>`}</svg><div class="kdon-t"><b class="hv">${short(tot)}</b><span>Total</span></div></div>
      <div class="kdon-l">${e.map(([c, v], i) => `<div><i style="background:${KC[i]}"></i><span>${esc(c)}</span><b>${tot ? Math.round(v / tot * 100) : 0}%</b></div>`).join('') || '<div class="muted">Belum ada pengeluaran.</div>'}</div></div>`;
  }
  /* ---- kewajiban & jatuh tempo ---- */
  function dueList() {
    const today = C.isoDate(), mk = C.monthKey(today), txs = of('tx'), out = [];
    of('liability').forEach((l) => { const s = C.liabilitySummary(l, txs, mk); if (s.remaining <= 0) return;
      const day = Math.min(28, Number(l.dueDay) || 5), paidNow = s.monthly ? s.thisMonth >= Math.min(s.monthly, s.remaining) : false;
      const base = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1 + (paidNow ? 1 : 0), day), due = C.isoDate(base);
      out.push({ kind: 'liab', id: l.id, name: l.name, amt: s.monthly ? Math.min(s.monthly, s.remaining) : s.remaining, due, note: 'Sisa ' + short(s.remaining) }); });
    try { const y = today.slice(0, 4), M = taxYear(y).concat(+today.slice(5, 7) === 1 ? taxYear(String(+y - 1)) : []);
      const tx = M.filter((m) => m.k < mk).map((m) => ({ m, owe: Math.max(0, m.umkmTax - m.pU) + Math.max(0, m.jsSelf - m.pJ) })).filter((x) => x.owe > 0);
      if (tx.length) out.push({ kind: 'tax', name: tx.length > 1 ? 'Setor pajak ' + tx.length + ' masa' : 'Setor pajak ' + monthName(tx[0].m.k), amt: tx.reduce((s, x) => s + x.owe, 0), due: tx[0].m.due, note: tx.length > 1 ? 'mulai ' + monthName(tx[0].m.k) : 'PPh final' }); } catch (e) { /* abaikan */ }
    C.piutangList(of('project'), of('term'), txs, today).filter((i) => i.overdue).forEach((i) => out.push({ kind: 'piut', id: i.project.id, name: 'Tagih ' + i.project.name, amt: i.remaining, due: i.term.dueDate, note: i.term.label, inc: true }));
    return out.map((x) => Object.assign(x, { days: Math.round((new Date(x.due + 'T00:00') - new Date(today + 'T00:00')) / 864e5) })).sort((a, b) => a.days - b.days);
  }
  const dayBadge = (d) => `<span class="kday ${d < 0 ? 'late' : d <= 3 ? 'soon' : d <= 7 ? 'mid' : ''}">${d < 0 ? Math.abs(d) + ' hari lewat' : d === 0 ? 'Hari ini' : d + ' hari lagi'}</span>`;
  function dueRow(x) {
    const act = x.kind === 'liab' ? `data-act="pay-liab" data-id="${x.id}"` : x.kind === 'tax' ? 'data-act="go-pajak"' : `data-act="open-project" data-id="${x.id}"`;
    const ic = x.kind === 'liab' ? ICON.wallet : x.kind === 'tax' ? ICON.cal : ICON.up;
    return `<div class="kdue click" ${act}><span class="kdue-i">${ic}</span><div class="grow"><b>${esc(x.name)}</b><span>Jatuh tempo ${fmtDate(x.due)} · ${esc(x.note)}</span></div><div class="kdue-r"><b class="hv">${rp(x.amt)}</b>${dayBadge(x.days)}</div><span class="chev">›</span></div>`;
  }
  function insights(r, T, P) {
    const L = [], txs = of('tx').filter((t) => t.date >= r.start && t.date <= r.end && !t.deleted);
    const pc = C.pctChange(T.in, P.in);
    if (pc !== null) L.push(`Pemasukan ${pc >= 0 ? 'meningkat' : 'turun'} <b>${Math.abs(pc).toFixed(1).replace('.', ',')}%</b> dibanding periode sebelumnya.`);
    const byP = {}; txs.filter((t) => t.kind === 'in' && t.projectId).forEach((t) => { byP[t.projectId] = (byP[t.projectId] || 0) + t.amount; });
    const tp = Object.entries(byP).sort((a, b) => b[1] - a[1])[0];
    if (tp && T.in) L.push(`Proyek <b>${esc(projName(tp[0]))}</b> berkontribusi paling besar (${Math.round(tp[1] / T.in * 100)}% pemasukan).`);
    const byC = {}; txs.filter((t) => t.kind === 'out').forEach((t) => { byC[t.category || 'Lainnya'] = (byC[t.category || 'Lainnya'] || 0) + t.amount; });
    const tc = Object.entries(byC).sort((a, b) => b[1] - a[1])[0];
    if (tc && T.out) L.push(`Pengeluaran terbesar: <b>${esc(tc[0])}</b> (${Math.round(tc[1] / T.out * 100)}%).`);
    const saldo = C.balanceAt(of('account'), of('tx'), '9999-12-31'), due14 = dueList().filter((x) => !x.inc && x.days <= 14).reduce((s, x) => s + x.amt, 0);
    if (due14 && saldo < due14) L.push(`<span class="dn">Perhatian:</span> kewajiban 14 hari ke depan ${rp(due14)}, lebih besar dari saldo kas.`);
    else if (due14) L.push(`Kewajiban 14 hari ke depan ${rp(due14)} — saldo kas cukup.`);
    if (T.in && T.out) L.push(`Margin laba periode ini <b>${Math.round((T.in - T.out) / T.in * 100)}%</b>.`);
    return L.length ? L : ['Belum cukup data untuk insight. Catat pemasukan & pengeluaran secara rutin.'];
  }

  /* ---- Ringkasan (dashboard) ---- */
  function vDash() {
    const accounts = of('account'), txs = of('tx'), projects = of('project'), terms = of('term');
    const { cur, prev } = rangeOf(ui.period), T = C.rangeTotals(accounts, txs, cur), P = C.rangeTotals(accounts, txs, prev);
    const saldo = C.balanceAt(accounts, txs, cur.end), saldoPrev = C.balanceAt(accounts, txs, prev.end), laba = T.in - T.out, labaP = P.in - P.out;
    const pm = pmData(), heroRef = ((pm.studio || []).find((x) => x.id === 'studio') || {}).hero || projects.map((p) => pmCover(p.id)).find(Boolean) || '';
    const months = []; for (let i = 11; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = d.getFullYear() + '-' + pad2(d.getMonth() + 1); months.push([k, monthName(k)]); }
    const popts = months.reverse().concat([['m3', '3 bulan terakhir'], ['m6', '6 bulan terakhir'], ['y', 'Tahun ini']]);
    const B = flowData(cur); window._kflow = B;
    const mode = ui.flowMode || 'arus';
    const live = projects.filter((p) => p.status === 'aktif' || p.status === 'tunda').sort((a, b) => (a.status === 'tunda') - (b.status === 'tunda'));
    const sumOf = (p) => C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs);
    const dues = dueList().slice(0, 4);
    const six = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = d.getFullYear() + '-' + pad2(d.getMonth() + 1); six.push(Object.assign({ k, l: C.BULAN[d.getMonth()] }, C.monthTotals(accounts, txs, k))); }
    const sixMax = Math.max(1, ...six.flatMap((x) => [x.in, x.out]));
    const hv = hideAmt();
    return `
    <section class="khead">
      <div class="kh-img">${heroRef ? pmImg(heroRef) : ''}</div>
      <div class="kh-tx"><div class="kcrumb">Keuangan <span>/</span> Ringkasan</div><h1>Keuangan Studio</h1><p>Kelola arus kas, pemasukan, pengeluaran, dan performa keuangan studio.</p></div>
      <div class="kh-act"><label class="kpill">${ICON.cal}<select id="fPeriod" aria-label="Periode">${popts.map(([k, l]) => opt(k, l, ui.period === k)).join('')}</select></label>
        <div class="kmenu-w"><button class="kpill dark" data-act="k-export">⤓ Ekspor ▾</button></div></div>
    </section>
    <div class="kkpi">
      <div class="kk main drill" data-act="drill" data-k="saldo"><span class="kk-i">${ICON.wallet}</span><button class="kk-eye" data-act="k-eye" title="${hv ? 'Tampilkan' : 'Sembunyikan'} angka">${hv ? '◡' : '👁'}</button><div><span class="kk-l">Saldo Kas</span><b class="hv">${rp(saldo)}</b>${dchg(saldo, saldoPrev, true)}<small> dari periode lalu</small></div></div>
      <div class="kk drill" data-act="drill" data-k="in"><span class="kk-i up">${ICON.up}</span><div><span class="kk-l">Pemasukan</span><b class="hv">${rp(T.in)}</b>${dchg(T.in, P.in, true)}</div></div>
      <div class="kk drill" data-act="drill" data-k="out"><span class="kk-i dn">↓</span><div><span class="kk-l">Pengeluaran</span><b class="hv">${rp(T.out)}</b>${dchg(T.out, P.out, false)}</div></div>
      <div class="kk"><span class="kk-i">▮▮</span><div><span class="kk-l">Laba Bersih</span><b class="hv ${laba < 0 ? 'neg' : ''}">${rp(laba)}</b><span class="kd mut">Margin <b class="${laba < 0 ? 'dn' : 'up'}">${T.in ? (laba / T.in * 100).toFixed(1).replace('.', ',') : '0'}%</b></span></div></div>
    </div>
    <div class="kgrid2">
      <section class="kpanel"><div class="kp-h"><h3>Arus Kas</h3><div class="kseg">${[['arus', 'Arus Kas'], ['kum', 'Kumulatif'], ['proj', 'Per Proyek']].map(([k, l]) => `<button data-act="k-flow" data-k="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div><button class="kicon" data-act="k-flowbig" title="Perbesar">⤢</button></div>
        ${mode !== 'proj' ? `<div class="klg"><span><i class="in"></i>Pemasukan</span><span><i class="out"></i>Pengeluaran</span>${mode === 'arus' ? '<span><i class="bal"></i>Saldo Kas</span>' : ''}</div>` : ''}
        ${mode === 'proj' ? projFlowSVG(cur) : flowSVG(B, mode)}</section>
      <section class="kpanel"><div class="kp-h"><h3>Komposisi Pengeluaran</h3><button class="kicon" data-act="drill" data-k="out">⋮</button></div>${donut(cur)}</section>
    </div>
    <div class="kquick">
      <button class="pri" data-act="daily"><i>＋</i><span>Transaksi Baru</span></button>
      <button data-act="ai-smart-tx"><i>✨</i><span>Catat Cepat AI</span></button>
      <button data-act="new-invoice"><svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/></svg><span>Buat Invoice</span></button>
      <button data-act="k-payliab">${ICON.wallet}<span>Bayar Hutang</span></button>
      <button data-act="k-nav" data-k="piutang">${ICON.up}<span>Terima Pembayaran</span></button>
      <button data-act="k-nav" data-k="laporan">${ICON.layers}<span>Laporan Keuangan</span></button>
    </div>
    <div class="kgrid3">
      <section class="kpanel"><div class="kp-h"><h3>Keuangan per Proyek</h3><button class="klink" data-act="k-nav" data-k="proj">Lihat Semua Proyek →</button></div>
        <div class="kprojs">${live.map((p, i) => { const s = sumOf(p), prog = Math.min(100, Number(p.progress) || 0);
          return `<article class="kp" style="--i:${i}"><div class="kp-img click" data-act="open-project" data-id="${p.id}">${pmImg(pmCover(p.id), p.name)}<span class="kp-st ${p.status}">✦ ${stLabel[p.status] || p.status}</span></div>
            <div class="kp-b"><b class="click" data-act="open-project" data-id="${p.id}">${esc(p.name)}</b><span class="kp-l">Realisasi</span><div class="kp-v"><b class="hv">${rp(s.received)}</b><button class="kp-more" data-act="k-pmenu" data-id="${p.id}" aria-label="Menu proyek">•••</button></div>
            <div class="kp-pr"><span>Progress</span><b>${prog}%</b></div><div class="kp-bar"><i style="--w:${prog}%"></i></div></div></article>`; }).join('') || '<div class="empty">Belum ada proyek berjalan.</div>'}</div></section>
      <section class="kpanel"><div class="kp-h"><h3>Kewajiban &amp; Jatuh Tempo</h3><button class="klink" data-act="k-nav" data-k="hutang">Lihat Semua →</button></div>
        ${dues.map(dueRow).join('') || '<div class="empty">Tidak ada kewajiban yang jatuh tempo.</div>'}</section>
    </div>
    <div class="kgrid3">
      <section class="kpanel"><div class="kp-h"><h3>Ringkasan Bulanan</h3><div class="klg"><span><i class="in"></i>Pemasukan</span><span><i class="out"></i>Pengeluaran</span></div></div>
        <div class="kmon"><div class="kmon-c">${six.map((x, i) => `<div class="kmon-g${x.k === C.monthKey(C.isoDate()) ? ' cur' : ''}" title="${monthName(x.k)}: masuk ${rp(x.in)}, keluar ${rp(x.out)}"><div class="kmon-b"><i class="in" style="--h:${x.in / sixMax * 100}%;--d:${i * 70}ms"></i><i class="out" style="--h:${x.out / sixMax * 100}%;--d:${i * 70 + 35}ms"></i></div><span>${x.l}</span></div>`).join('')}</div>
        <div class="kmon-s"><div><span class="kk-i up">${ICON.up}</span><div><small>Pemasukan</small><b class="hv">${rp(T.in)}</b></div></div><div><span class="kk-i dn">↓</span><div><small>Pengeluaran</small><b class="hv">${rp(T.out)}</b></div></div><div><span class="kk-i">▮▮</span><div><small>Laba Bersih</small><b class="hv">${rp(laba)}</b></div></div></div></div></section>
      <section class="kpanel kins"><div class="kp-h"><h3>✦ Insight Keuangan</h3></div>${insights(cur, T, P).map((s) => `<p>${s}</p>`).join('')}</section>
    </div>`;
  }
  function bindFlowChart(svg) {
    if (!svg) return;
    const tip = svg.parentElement.querySelector('.ktip'), cl = svg.querySelector('.cur'), B = window._kflow || [];
    const show = (i, ev) => { const b = B[i]; if (!b) return; const r = svg.getBoundingClientRect(), hr = ev.target.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(b.s === b.e ? fmtDate(b.s) : b.label)}</b><div><i class="in"></i>Pemasukan<span>${rp(b.in)}</span></div><div><i class="out"></i>Pengeluaran<span>${rp(b.out)}</span></div><div><i class="bal"></i>Saldo kas<span>${rp(b.bal)}</span></div>`;
      tip.hidden = false; const x = hr.left - r.left + hr.width / 2; tip.style.left = Math.min(r.width - 210, Math.max(0, x - 105)) + 'px';
      const vx = +ev.target.getAttribute('x') + +ev.target.getAttribute('width') / 2; cl.setAttribute('x1', vx); cl.setAttribute('x2', vx); cl.style.display = ''; };
    svg.querySelectorAll('[data-fi]').forEach((h) => { h.addEventListener('mouseenter', (e) => show(+h.dataset.fi, e)); h.addEventListener('click', (e) => show(+h.dataset.fi, e)); });
    svg.addEventListener('mouseleave', () => { tip.hidden = true; cl.style.display = 'none'; });
  }
  function bindDash() { bindFlowChart(document.querySelector('#view .kflow')); }
  function projMenu(id, el) {
    document.querySelectorAll('.kpop').forEach((x) => x.remove());
    const p = byId(id), m = document.createElement('div'); m.className = 'kpop';
    m.innerHTML = [['open-project', '◎', 'Lihat Detail'], ['new-tx', '⊕', 'Catat Transaksi'], ['report', '▤', 'Laporan Proyek'], ['k-rab', '⤓', 'RAB Proyek'], ['k-archive', '▣', p.status === 'selesai' ? 'Aktifkan lagi' : 'Arsipkan']].map(([a, i, l]) => `<button data-act="${a}" data-id="${id}" data-project="${id}"><span>${i}</span>${l}</button>`).join('');
    document.body.appendChild(m); const r = el.getBoundingClientRect();
    m.style.top = Math.min(window.innerHeight - 230, r.bottom + 6) + window.scrollY + 'px'; m.style.left = Math.max(8, Math.min(window.innerWidth - 200, r.right - 190)) + 'px';
    setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off, true); } }, true), 0);
    m.addEventListener('click', () => setTimeout(() => m.remove(), 0));
  }
  function exportMenu(el) {
    document.querySelectorAll('.kpop').forEach((x) => x.remove());
    const m = document.createElement('div'); m.className = 'kpop';
    m.innerHTML = [['cash-report', '▤', 'Laporan kas (PDF)'], ['report-all', '▦', 'Laporan semua proyek (PDF)'], ['k-csv', '⤓', 'Transaksi periode ini (CSV / Excel)'], ['export', '⛁', 'Cadangan data (JSON)']].map(([a, i, l]) => `<button data-act="${a}"><span>${i}</span>${l}</button>`).join('');
    document.body.appendChild(m); const r = el.getBoundingClientRect();
    m.style.top = r.bottom + 6 + window.scrollY + 'px'; m.style.left = Math.max(8, Math.min(window.innerWidth - 250, r.right - 240)) + 'px';
    setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', off, true); } }, true), 0);
    m.addEventListener('click', () => setTimeout(() => m.remove(), 0));
  }
  function exportCsv() {
    const { cur } = rangeOf(ui.period), l = of('tx').filter((t) => t.date >= cur.start && t.date <= cur.end).sort((a, b) => a.date.localeCompare(b.date));
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Tanggal', 'Jenis', 'Kategori', 'Proyek', 'Akun', 'Catatan', 'Jumlah']].concat(l.map((t) => [t.date, t.kind === 'in' ? 'Pemasukan' : 'Pengeluaran', t.category || '', projName(t.projectId), accName(t.accountId), t.note || '', (t.kind === 'out' ? -1 : 1) * t.amount]));
    const blob = new Blob(['﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Transaksi_' + cur.start + '_' + cur.end + '.csv'; document.body.appendChild(a); a.click(); a.remove(); toast('CSV diunduh — bisa dibuka di Excel');
  }
  /* ---- halaman Piutang, Hutang, Laporan ---- */
  function vPiutang() {
    const today = C.isoDate(), terms = of('term'), txs = of('tx'); let rows = '', tb = 0, tu = 0, late = 0;
    of('project').filter((p) => p.status !== 'batal').forEach((p) => C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs).sched.forEach((t) => {
      if (t.remaining <= 0) return; t.billed ? tb += t.remaining : tu += t.remaining; const od = t.billed && t.dueDate && t.dueDate < today; if (od) late += t.remaining;
      rows += `<div class="kdue"><span class="kdue-i">${ICON.up}</span><div class="grow click" data-act="open-project" data-id="${p.id}"><b>${esc(p.name)} · ${esc(t.label)}</b><span>${t.billed ? (od ? '<span class="badge late">Terlambat</span>' : '<span class="badge bill">Sudah ditagih</span>') : '<span class="badge">Belum ditagih</span>'}${t.dueDate ? ' · jatuh tempo ' + fmtDate(t.dueDate) : ''}</span></div>
        <div class="kdue-r"><b class="hv">${rp(t.remaining)}</b><div class="kbtns"><button class="btn sm" data-act="ai-wa-piutang" data-term="${t.id}" data-project="${p.id}" title="Kirim pengingat via WhatsApp">💬 WA</button>${t.billed ? '' : `<button class="btn sm" data-act="new-invoice" data-term="${t.id}" data-project="${p.id}">Buat invoice</button>`}<button class="btn sm primary" data-act="pay-term" data-id="${t.id}">Terima bayar</button></div></div></div>`; }));
    return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Piutang</div><h1>Piutang Klien</h1><p>Termin yang belum lunas. Buat invoice atau catat pembayaran langsung dari sini.</p></div></div>
      <div class="kkpi k3"><div class="kk main"><div><span class="kk-l">Total piutang</span><b class="hv">${rp(tb + tu)}</b></div></div><div class="kk"><div><span class="kk-l">Sudah ditagih</span><b class="hv">${rp(tb)}</b>${late ? `<span class="kd dn">${rp(late)} terlambat</span>` : ''}</div></div><div class="kk"><div><span class="kk-l">Belum ditagih</span><b class="hv">${rp(tu)}</b></div></div></div>
      <section class="kpanel">${rows || '<div class="empty">Semua termin sudah lunas.</div>'}</section>`;
  }
  function vHutang() {
    const d = dueList().filter((x) => !x.inc);
    return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Hutang &amp; Cicilan</div><h1>Hutang &amp; Cicilan</h1><p>Kewajiban rutin, sisa hutang, dan jatuh tempo bulan ini.</p></div><button class="btn primary" data-act="new-liab">+ Kewajiban</button></div>
      <section class="kpanel"><div class="kp-h"><h3>Jatuh tempo</h3></div>${d.map(dueRow).join('') || '<div class="empty">Tidak ada.</div>'}</section>${liabPanel(false)}`;
  }
  function vLaporan() {
    const pm = new Date(); pm.setDate(1); pm.setMonth(pm.getMonth() - 1);
    const card = (act, ic, t, s, extra = '') => `<button class="klap" data-act="${act}" ${extra}><span class="kk-i">${ic}</span><b>${t}</b><span>${s}</span></button>`;
    return `<div class="ptitle"><div class="tx"><div class="kcrumb">Keuangan <span>/</span> Laporan</div><h1>Laporan Keuangan</h1><p>Unduh, cetak, atau bagikan laporan dalam PDF / Excel.</p></div></div>
      <div class="klaps">${card('cash-report', ICON.wallet, 'Laporan kas', 'Pemasukan, pengeluaran & saldo per periode (PDF)')}${card('report-all', ICON.layers, 'Laporan semua proyek', 'Kontrak, terbayar, sisa tagihan tiap proyek (PDF)')}
        ${card('k-csv', '⤓', 'Transaksi (Excel/CSV)', 'Semua transaksi periode yang dipilih di Ringkasan')}${card('go-pajak', ICON.cal, 'Pajak', 'Rekap PPh final per masa & jatuh tempo')}${card('export', '⛁', 'Cadangan data', 'Salinan seluruh data (JSON)')}</div>
      <section class="kpanel"><div class="kp-h"><h3>Laporan per proyek</h3></div>${of('project').filter((p) => p.status !== 'batal').map((p) => `<div class="kdue click" data-act="report" data-id="${p.id}"><span class="kdue-i">▤</span><div class="grow"><b>${esc(p.name)}</b><span>${esc(stLabel[p.status] || p.status)}${p.client ? ' · ' + esc(p.client) : ''}</span></div><span class="chev">›</span></div>`).join('')}</section>
      <div class="note">Laporan bulan ${monthName(C.monthKey(C.isoDate(pm)))} sudah bisa dibuat lewat <b>Laporan kas</b>.</div>`;
  }
  /* ---- menu samping, cari, notifikasi, tombol + ---- */
  const SIDEK = [['dash', 'Ringkasan', '◉'], ['in', 'Pemasukan', '↗'], ['out', 'Pengeluaran', '↓'], ['piutang', 'Piutang Klien', '◔'], ['hutang', 'Hutang & Cicilan', '▭'], ['cash', 'Cashflow', '〰'], ['proj', 'Proyek & Termin', '▱'], ['cf', 'Cost & Fee', '◈'], ['doc', 'Invoice & Kwitansi', '▤'], ['quote', 'Penawaran & RAB', '✎'], ['gaji', 'Gaji', '☺'], ['pajak', 'Pajak', '%'], ['laporan', 'Laporan', '▥']];
  function curNav() { return ui.tab === 'cash' && ui.kind ? ui.kind : ui.tab; }
  function paintSide() {
    let s = document.getElementById('kside');
    if (!s) { s = document.createElement('aside'); s.id = 'kside'; document.body.appendChild(s); }
    const n = curNav(), ext = (h, ic, l) => `<a class="ks-a" href="proyek/#${h}"><span class="ic">${ic}</span>${l}</a>`;
    const pm = new Date(); pm.setDate(1); pm.setMonth(pm.getMonth() - 1);
    s.innerHTML = `<a class="ks-brand" href="#" data-act="go-dash"><img src="assets/logo-mark.png" alt=""><span><b>WIDEMP</b><small>STUDIO</small></span></a>
      <nav>${ext('ringkasan', '⌂', 'Studio')}${ext('proyek', '▱', 'Proyek')}${ext('visit', '◎', 'Site Visit')}${ext('jadwal', '▤', 'Jadwal & Gantt')}
      <div class="ks-g open"><div class="ks-gh"><span class="ic">▣</span>Keuangan<span class="chev">⌃</span></div>${SIDEK.map(([k, l, ic]) => `<button class="ks-s${n === k ? ' on' : ''}" data-act="k-nav" data-k="${k}"><span class="ic">${ic}</span>${l}</button>`).join('')}</div>
      ${ext('pengawasan', '✓', 'Pengawasan')}${ext('konten', '▶', 'Konten &amp; Marketing')}<button class="ks-a${ui.tab === 'data' ? ' on' : ''}" data-act="k-nav" data-k="data"><span class="ic">⚙</span>Data &amp; Pengaturan</button></nav>
      <div class="ks-card"><span>▤</span><b>Laporan ${monthName(C.monthKey(C.isoDate(pm)))}</b><small>sudah bisa dibuat</small><button data-act="cash-report">Lihat Laporan →</button></div>`;
  }
  function kNav(k) {
    ui.pid = null; ui.qid = null; ui.rid = null;
    if (k === 'in' || k === 'out') { ui.tab = 'cash'; ui.kind = k; }
    else if (k === 'cash') { ui.tab = 'cash'; ui.kind = ''; }
    else ui.tab = k;
    render(); window.scrollTo(0, 0);
  }
  function searchSheet() {
    openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${head('Cari')}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div>
      <input id="kq" type="search" placeholder="Cari transaksi, proyek, invoice, klien…" autocomplete="off" style="font-size:16px"><div id="kqr" style="margin-top:10px"></div></div>`);
    const i = document.getElementById('kq'), out = document.getElementById('kqr'); setTimeout(() => i.focus(), 50);
    i.oninput = () => { const q = i.value.trim().toLowerCase(); if (q.length < 2) { out.innerHTML = '<div class="muted s">Ketik minimal 2 huruf.</div>'; return; }
      const has = (...a) => a.join(' ').toLowerCase().includes(q);
      const P = of('project').filter((p) => has(p.name, p.client, p.service)).slice(0, 6), D = of('invoice').concat(of('receipt')).filter((d) => has(d.number, d.billTo, d.from, d.projectLabel)).slice(0, 6);
      const Tx = of('tx').filter((t) => has(t.note, t.category, projName(t.projectId), String(t.amount))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
      out.innerHTML = (P.length ? '<div class="dsec">Proyek</div>' + P.map((p) => `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(p.client || '')}</div></div></div>`).join('') : '') +
        (D.length ? '<div class="dsec">Invoice & kwitansi</div>' + D.map((d) => `<div class="row click" data-act="view-doc" data-id="${d.id}"><div class="grow"><div class="t">${esc(d.number || '-')}</div><div class="s">${esc(d.billTo || d.from || '')} · ${esc(d.projectLabel || '')}</div></div></div>`).join('') : '') +
        (Tx.length ? '<div class="dsec">Transaksi</div>' + Tx.map(txRow).join('') : '') || '<div class="empty">Tidak ditemukan.</div>'; };
  }
  function notifs() { return dueList().filter((x) => x.days <= 7); }
  function notifSheet() { const l = notifs();
    openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${head('Pemberitahuan')}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div><div class="s muted" style="margin-bottom:8px">Jatuh tempo ≤ 7 hari & yang sudah lewat.</div>${l.map(dueRow).join('') || '<div class="empty">Tidak ada pemberitahuan. 🎉</div>'}</div>`); }
  function paintChrome() {
    const top = document.querySelector('header.top .me');
    if (top && !document.getElementById('kbell')) {
      const sb = document.createElement('button'); sb.id = 'ksearch'; sb.className = 'ksearch'; sb.type = 'button'; sb.innerHTML = '<span>⌕</span><em>Cari transaksi, proyek, atau laporan…</em><kbd>Ctrl + K</kbd>'; sb.setAttribute('data-act', 'k-search');
      top.parentElement.insertBefore(sb, top);
      const sm = document.createElement('button'); sm.id = 'ksearchM'; sm.className = 'kbell ksearch-m'; sm.type = 'button'; sm.setAttribute('data-act', 'k-search'); sm.setAttribute('aria-label', 'Cari'); sm.title = 'Cari'; sm.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
      top.insertBefore(sm, top.firstChild);
      const b = document.createElement('button'); b.id = 'kbell'; b.className = 'kbell'; b.type = 'button'; b.setAttribute('data-act', 'k-bell'); b.setAttribute('aria-label', 'Pemberitahuan'); b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1112 0v5l2 2H4zM10 20a2 2 0 004 0"/></svg><i></i>';
      top.insertBefore(b, sm.nextSibling);
    }
    const n = notifs().length, bi = document.querySelector('#kbell i'); if (bi) { bi.textContent = n || ''; bi.style.display = n ? '' : 'none'; }
    let f = document.getElementById('kfab');
    if (!f) { f = document.createElement('div'); f.id = 'kfab'; f.innerHTML = `<div class="kfab-m">${[['new-tx', 'in', '↗', 'Pemasukan'], ['new-tx', 'out', '↓', 'Pengeluaran'], ['daily', '', '☰', 'Catat harian (banyak)'], ['new-invoice', '', '▤', 'Buat Invoice']].map(([a, k, i, l]) => `<button data-act="${a}" ${k ? `data-kind="${k}"` : ''}><span>${i}</span>${l}</button>`).join('')}</div><button class="kfab-b" data-act="k-fab" aria-label="Tambah">＋</button>`; document.body.appendChild(f); f.addEventListener('click', (e) => { if (e.target.closest('.kfab-m button')) setTimeout(() => f.classList.remove('open'), 0); }); document.addEventListener('click', (e) => { if (f.classList.contains('open') && !f.contains(e.target)) f.classList.remove('open'); }); }
    f.classList.remove('open');
    document.body.classList.toggle('hide-amt', hideAmt());
    paintSide();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab || (b.dataset.tab === 'more' && !['dash', 'proj', 'doc', 'cash'].includes(ui.tab))));
  }
  function moreSheet() {
    const it = [['cf', '◈', 'Cost & Fee'], ['quote', '✎', 'Penawaran & RAB'], ['gaji', '☺', 'Gaji'], ['pajak', '%', 'Pajak'], ['piutang', '◔', 'Piutang Klien'], ['hutang', '▭', 'Hutang & Cicilan'], ['laporan', '▥', 'Laporan'], ['in', '↗', 'Pemasukan'], ['out', '↓', 'Pengeluaran'], ['data', '⚙', 'Data & Pengaturan']];
    openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${head('Semua menu')}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div>
      <button type="button" class="kmore-search" data-act="k-search"><span>⌕</span><span>Cari transaksi, proyek, invoice, klien…</span></button>
      <div class="kmore">${it.map(([k, i, l]) => `<button data-act="k-navc" data-k="${k}"><span>${i}</span>${l}</button>`).join('')}<a href="proyek/"><span>⌂</span>Widemp Studio · Proyek</a></div></div>`);
  }

  function niceMax(v) {
    if (v <= 0) return 1000000;
    const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 3 ? 3 : n <= 5 ? 5 : 10) * p;
  }
  function lineChart(series) {
    const W = 560, H = 330, L = 56, R = 34, Tp = 14, B = 40;
    const top = Math.max(...series.flatMap((s) => [s.in, s.out]));
    const stepV = top > 0 ? niceMax(top / 5) : 1000000, ticks = top > 0 ? Math.max(2, Math.ceil(top / stepV + 0.05)) : 5, max = stepV * ticks;
    const n = series.length, step = n > 1 ? (W - L - R) / (n - 1) : 0;
    const X = (i) => (n > 1 ? L + i * step : (L + W - R) / 2), Y = (v) => Tp + (H - Tp - B) * (1 - v / max);
    const path = (k) => series.map((s, i) => {
      if (!i) return `M${X(0)},${Y(s[k])}`;
      const x0 = X(i - 1), x1 = X(i), y0 = Y(series[i - 1][k]), y1 = Y(s[k]), cx = (x1 - x0) / 2;
      return `C${x0 + cx},${y0} ${x1 - cx},${y1} ${x1},${y1}`;
    }).join(' ');
    let g = '';
    for (let i = 0; i <= ticks; i++) {
      const v = stepV * i, y = Y(v);
      g += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="var(--line)" stroke-width="${i ? 0.7 : 1}"/><text x="${L - 10}" y="${y + 4}" text-anchor="end">${short(v)}</text>`;
    }
    const area = (k) => n > 1 ? `${path(k)} L${X(n - 1)},${Y(0)} L${X(0)},${Y(0)} Z` : '';
    const every = Math.ceil(n / 6);
    const labels = series.map((s, i) => (i % every === 0 || i === n - 1 ? `<text x="${X(i)}" y="${H - 12}" text-anchor="${n > 1 && i === n - 1 ? 'end' : n > 1 && i === 0 ? 'start' : 'middle'}">${s.label}</text>` : '')).join('');
    const dots = (k, c) => series.map((s, i) => `<circle cx="${X(i)}" cy="${Y(s[k])}" r="4.5" fill="var(--card)" stroke="${c}" stroke-width="2"><title>${s.label}: ${k === 'in' ? 'pemasukan' : 'pengeluaran'} ${rp(s[k])}</title></circle>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Grafik pemasukan dan pengeluaran">
      <defs><linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5034" stop-opacity=".22"/><stop offset="1" stop-color="#4a5034" stop-opacity=".04"/></linearGradient></defs>
      ${g}<line x1="${L}" y1="${Tp}" x2="${L}" y2="${Y(0)}" stroke="var(--line)"/>
      <path d="${area('in')}" fill="url(#gIn)"/>
      <path d="${path('out')}" fill="none" stroke="#a8a297" stroke-width="2"/><path d="${path('in')}" fill="none" stroke="var(--accent)" stroke-width="2.4"/>
      ${dots('out', '#a8a297')}${dots('in', 'var(--accent)')}${labels}</svg>`;
  }

  /* ----- Proyek ----- */
  const STORD = { aktif: 0, tunda: 1, selesai: 2, batal: 3 };
  function vProjects() {
    const projects = of('project').sort((a, b) => (STORD[a.status] ?? 9) - (STORD[b.status] ?? 9) || (b.createdAt || 0) - (a.createdAt || 0));
    const terms = of('term'), txs = of('tx'), today = C.isoDate();
    return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> Proyek &amp; Termin</div><div class="panel-h" style="margin:4px 0 10px"><h3 style="font-size:16px">Proyek</h3>${projects.length ? '<button class="btn sm" data-act="report-all">Rekap semua proyek (PDF)</button>' : ''}</div>` + (projects.length ? billingCards().replace('margin-top:16px', 'margin:0 0 16px') : '') + (projects.length ? projects.map((p) => {
      const s = C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs);
      const next = s.sched.find((t) => t.remaining > 0);
      const pct = s.contract ? Math.min(100, Math.round((s.received / s.contract) * 100)) : 0;
      return `<div class="card click" data-act="open-project" data-id="${p.id}" style="cursor:pointer">
        <div class="row" style="border:0;padding:0"><div class="grow"><div class="t">${esc(p.name)}${p.model === 'costfee' ? ' <span class="badge">Cost + Fee</span>' : ''}</div><div class="s">${esc(p.client || 'Tanpa klien')}</div></div>
        <span class="badge ${p.status === 'aktif' ? 'bill' : ''}">${esc(p.status)}</span></div>
        <div class="s" style="margin-top:8px">Kontrak ${rp(s.contract)} · diterima ${rp(s.received)} · progres kerja ${Number(p.progress) || 0}%</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        ${next ? `<div class="s" style="margin-top:6px">Berikutnya: ${esc(next.label)} ${rp(next.remaining)} ${statusBadge(next, today)}</div>` : ''}</div>`;
    }).join('') : '<div class="empty">Belum ada proyek.<br>Ketuk + untuk membuat proyek pertama.</div>') +
      `<button class="fab" data-act="new-project" aria-label="Proyek baru">+</button>`;
  }

  function vProjectDetail() {
    const p = byId(ui.pid);
    if (!p || p.deleted) { ui.pid = null; return vProjects(); }
    if (window.CostFee && window.CostFee.isCF(p)) return window.CostFee.projectPage(p);
    const terms = of('term').filter((t) => t.projectId === p.id), allTx = of('tx');
    const s = C.projectSummary(p, terms, allTx), today = C.isoDate();
    const ptx = allTx.filter((t) => t.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    const pctSum = s.sched.reduce((x, t) => x + (Number(t.percent) || 0), 0);
    return `
    <div class="actions" style="margin-top:0"><button class="btn sm" data-act="back">← Proyek</button><button class="btn sm" data-act="edit-project" data-id="${p.id}">Ubah</button><button class="btn sm primary" data-act="report" data-id="${p.id}">Laporan PDF</button></div>
    <h2 style="margin-top:0">${esc(p.name)} <span class="badge">${esc(p.status)}</span></h2>
    <div class="muted" style="margin-bottom:10px">${esc(p.client || 'Tanpa klien')}${p.service ? ' · ' + esc(p.service) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div>
    ${window.Studio ? window.Studio.projectLinks(p) : ''}
    <div class="card"><div class="row" style="padding:0;border:0"><div class="grow"><div class="s">Progres pekerjaan</div><div class="bar" style="height:8px"><i style="width:${Number(p.progress) || 0}%"></i></div></div><div class="amt">${Number(p.progress) || 0}%</div></div></div>
    <div class="grid g4">
      <div class="stat${(p.addenda || []).length ? ' click' : ''}" ${(p.addenda || []).length ? 'data-act="add-sec"' : ''}><div class="l">Nilai kontrak${s.addenda ? ' (setelah addendum)' : ''}</div><div class="v">${rp(s.contract)}</div>${s.addenda ? `<div class="s muted" style="font-size:11px">awal ${rp(s.base)} ${s.addenda > 0 ? '+' : '−'} ${rp(Math.abs(s.addenda))}</div>` : ''}</div>
      <div class="stat"><div class="l">Diterima</div><div class="v in">${rp(s.received)}</div></div>
      <div class="stat"><div class="l">Belum diterima</div><div class="v">${rp(s.remaining)}</div></div>
      <div class="stat"><div class="l">Biaya proyek</div><div class="v out">${rp(s.expense)}</div></div>
    </div>
    <div class="stat" style="margin-top:10px"><div class="l">Laba kasar (diterima − biaya)</div><div class="v ${s.profit < 0 ? 'out' : ''}">${rp(s.profit)}</div></div>
    <h2 id="addSec">Addendum · pekerjaan tambah / kurang</h2>
    <div class="card">${(p.addenda || []).filter((a) => !a.void).length ? (p.addenda || []).filter((a) => !a.void).map((a) => `<div class="row" style="align-items:flex-start"><div class="grow"><div class="t">Addendum ${a.no} · ${a.amount >= 0 ? 'Pekerjaan tambah' : 'Pekerjaan kurang'}</div>
        <div class="s">${fmtDate(a.date)} · ${esc(a.desc || '')}${a.ref ? ' · No. ' + esc(a.ref) : ''}</div>
        <div class="actions" style="margin:6px 0 0"><button class="btn sm" data-act="add-pdf" data-id="${p.id}" data-k="${a.id}">PDF addendum</button><button class="btn sm danger" data-act="add-del" data-id="${p.id}" data-k="${a.id}">Batalkan</button></div></div>
        <div class="amt ${a.amount >= 0 ? 'in' : 'out'}">${a.amount >= 0 ? '+' : '−'}${rp(Math.abs(a.amount))}</div></div>`).join('') + `<div class="row"><div class="grow t">Nilai kontrak awal ${rp(s.base)} → setelah addendum</div><div class="amt"><b>${rp(s.contract)}</b></div></div>` : '<div class="empty">Belum ada addendum. Catat di sini bila ada pekerjaan tambah/kurang yang mengubah nilai kontrak.</div>'}
      <div class="actions"><button class="btn sm primary" data-act="add-new" data-id="${p.id}">+ Addendum / pekerjaan tambah</button></div></div>
    <h2>Termin pembayaran</h2>
    <div class="card">
      ${s.sched.length ? s.sched.map((t) => `
      <div class="row" style="align-items:flex-start">
        <div class="grow"><div class="t">${esc(t.label)}${t.fixed != null && t.fixed !== '' ? '' : ' · ' + C.fmtNum(t.percent) + '%'} ${statusBadge(t, today)}</div>
          <div class="s">${rp(t.amount)} · dibayar ${rp(t.paid)} · jatuh tempo ${fmtDate(t.dueDate)}</div>
          <div class="actions" style="margin:6px 0 0">
            ${t.remaining > 0 ? `<button class="btn sm primary" data-act="pay-term" data-id="${t.id}">Catat pembayaran</button>` : ''}
            ${termInvoice(t.id) ? `<button class="btn sm" data-act="view-doc" data-id="${termInvoice(t.id).id}">Invoice ${esc(termInvoice(t.id).number)}</button>` : `<button class="btn sm" data-act="new-invoice" data-term="${t.id}">Buat invoice</button>`}
            ${t.remaining > 0 && !termInvoice(t.id) ? `<button class="btn sm" data-act="bill-term" data-id="${t.id}">${t.billed ? 'Batal tandai ditagih' : 'Tandai ditagih'}</button>` : ''}
          </div></div><div class="amt ${t.remaining ? '' : 'in'}">${rp(t.remaining ? t.remaining : t.amount)}</div></div>`).join('') : '<div class="empty">Belum ada termin.</div>'}
      ${s.sched.length && Math.abs(pctSum - 100) > 0.01 ? `<div class="note">Total persen termin ${C.fmtNum(pctSum)}%, belum 100%.</div>` : ''}
      <div class="actions"><button class="btn sm" data-act="edit-terms" data-id="${p.id}">Atur termin</button><button class="btn sm" data-act="new-invoice" data-project="${p.id}">Invoice nilai penuh</button>${of('invoice').some((x) => x.projectId === p.id) ? `<button class="btn sm" data-act="zip-docs" data-k="invoice" data-project="${p.id}">⤓ Semua invoice proyek (ZIP)</button>` : ''}</div>
    </div>
    <h2>Transaksi proyek</h2>
    <div class="card">${ptx.length ? ptx.map(txRow).join('') : '<div class="empty">Belum ada transaksi.</div>'}
      <div class="actions"><button class="btn sm primary" data-act="daily" data-kind="out" data-project="${p.id}">+ Pengeluaran proyek</button><button class="btn sm" data-act="daily" data-kind="in" data-project="${p.id}">+ Pemasukan proyek</button></div></div>`;
  }

  /* ----- Kas ----- */
  function txRow(t) {
    const acc = byId(t.accountId);
    return `<div class="row click" data-act="edit-tx" data-id="${t.id}">
      <div class="grow"><div class="t">${esc(t.category || (t.kind === 'in' ? 'Pemasukan' : 'Pengeluaran'))}${scopeBadge(acc)}</div>
      <div class="s">${fmtDate(t.date)} · ${esc(accName(t.accountId))}${projName(t.projectId) ? ' · ' + esc(projName(t.projectId)) : ''}${t.note ? ' · ' + esc(t.note) : ''}</div></div>
      <div class="amt ${t.kind === 'in' ? 'in' : 'out'}">${t.kind === 'in' ? '+' : '−'}${rp(t.amount)}${t.kind === 'in' ? `<div><span class="badge ${txReceipt(t.id) ? 'ok' : ''}" data-act="${txReceipt(t.id) ? 'view-doc' : 'new-receipt'}" data-id="${txReceipt(t.id) ? txReceipt(t.id).id : ''}" data-tx="${t.id}" style="cursor:pointer">${txReceipt(t.id) ? 'Kwitansi ✓' : '+ Kwitansi'}</span></div>` : ''}</div></div>`;
  }
  function dayGroups(txs) {
    const days = new Map();
    for (const t of txs) { if (!days.has(t.date)) days.set(t.date, []); days.get(t.date).push(t); }
    return [...days].map(([d, list]) => {
      const u = C.usahaTxs(of('account'), list), i = u.filter((t) => t.kind === 'in').reduce((a, t) => a + t.amount, 0), o = u.filter((t) => t.kind === 'out').reduce((a, t) => a + t.amount, 0);
      return `<div class="card"><div class="row" style="padding:0 0 8px;border:0"><div class="grow t">${fmtDate(d)}</div><div class="s">${i ? `<span class="in">+${rp(i)}</span>` : ''}${i && o ? ' · ' : ''}${o ? `<span class="out">−${rp(o)}</span>` : ''}</div></div>${list.map(txRow).join('')}</div>`;
    }).join('');
  }
  function vCash() {
    const accounts = of('account');
    let txs = of('tx');
    if (ui.month) txs = txs.filter((t) => C.monthKey(t.date) === ui.month);
    if (ui.kind) txs = txs.filter((t) => t.kind === ui.kind);
    if (ui.proj) txs = txs.filter((t) => (ui.proj === '-' ? !t.projectId : t.projectId === ui.proj));
    if (ui.acc) txs = txs.filter((t) => t.accountId === ui.acc);
    if (ui.q) { const q = ui.q.toLowerCase(); txs = txs.filter((t) => [t.category, t.note, accName(t.accountId), projName(t.projectId)].join(' ').toLowerCase().includes(q)); }
    txs.sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || 0) - (a.updatedAt || 0));
    const u = C.usahaTxs(accounts, txs);
    const inn = u.filter((t) => t.kind === 'in').reduce((s, t) => s + t.amount, 0), out = u.filter((t) => t.kind === 'out').reduce((s, t) => s + t.amount, 0);
    return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> ${ui.kind === 'in' ? 'Pemasukan' : ui.kind === 'out' ? 'Pengeluaran' : 'Cashflow'}</div><h2>${ui.kind === 'in' ? 'Pemasukan' : ui.kind === 'out' ? 'Pengeluaran' : 'Kas masuk &amp; keluar'}</h2>
    <div class="filters">
      <input type="month" id="fMonth" value="${esc(ui.month)}" aria-label="Bulan">
      <select id="fKind" aria-label="Jenis"><option value="">Semua</option><option value="in" ${ui.kind === 'in' ? 'selected' : ''}>Masuk</option><option value="out" ${ui.kind === 'out' ? 'selected' : ''}>Keluar</option></select>
      <select id="fAcc" aria-label="Akun kas"><option value="">Semua akun</option>${of('account').map((a) => opt(a.id, a.name, ui.acc === a.id)).join('')}</select>
      <select id="fProj" aria-label="Proyek"><option value="">Semua proyek</option><option value="-" ${ui.proj === '-' ? 'selected' : ''}>Tanpa proyek (kantor)</option>${of('project').map((p) => opt(p.id, p.name, ui.proj === p.id)).join('')}</select>
      <input type="search" id="fQ" placeholder="Cari…" value="${esc(ui.q)}">
    </div>
    <div class="actions" style="margin-top:0"><button class="btn primary" data-act="daily">+ Catat transaksi harian</button><button class="btn" data-act="ai-smart-tx">✨ Catat Cepat (AI / WA)</button><button class="btn" data-act="cash-report">Cetak laporan kas</button></div>
    <div class="grid"><div class="stat"><div class="l">Masuk</div><div class="v in">${rp(inn)}</div></div><div class="stat"><div class="l">Keluar</div><div class="v out">${rp(out)}</div></div></div>
    <div style="margin-top:12px">${txs.length ? dayGroups(txs) : '<div class="card empty">Tidak ada transaksi pada filter ini.</div>'}</div>
    <div class="muted" style="font-size:12px;margin-bottom:16px">Akun bertanda “pribadi” atau “arsip” tidak dihitung di total dan saldo.</div>
    ${liabPanel(false)}
`;
  }

  /* ----- Pengaturan ----- */
  function vSettings() {
    const accs = C.balances(of('account'), of('tx'));
    const c = cfg(), conn = DS.isConnected();
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    return `
    <h2>Usaha</h2><div class="card">
      <label>Nama usaha (tampil di kop)</label><input id="sBiz" value="${esc(c.businessName)}">
      <div class="actions"><button class="btn sm primary" data-act="save-biz">Simpan</button></div></div>
    <!--logo--><h2>Logo usaha</h2><div class="card">
      <div class="s muted">Dipakai di kop invoice, kwitansi, penawaran, dan laporan PDF. Gunakan PNG berlatar transparan bila ada.</div>
      <div class="s" style="margin-top:8px">${c.logo ? 'Logo unggahan sedang dipakai.' : 'Memakai logo bawaan.'}</div>
      <div class="actions"><label class="btn sm primary" style="margin:0;color:#fff">Unggah logo<input type="file" id="fLogo" accept="image/png,image/jpeg,image/webp" hidden></label>${c.logo ? '<button class="btn sm danger" data-act="logo-del">Kembali ke logo bawaan</button>' : ''}</div></div><!--/logo-->
    <h2>Invoice &amp; kwitansi</h2><div class="card">
      <div class="cols"><div><label>Kota (tanda tangan kwitansi)</label><input id="bCity" value="${esc(c.city)}"></div><div><label>Telepon</label><input id="bPhone" value="${esc(c.phone)}" inputmode="tel"></div></div>
      <div class="cols"><div><label>Email</label><input id="bEmail" value="${esc(c.email)}" inputmode="email"></div><div><label>Tagline</label><input id="bTag" value="${esc(c.tagline)}"></div></div>
      <div class="cols"><div><label>Bank</label><input id="bBank" value="${esc(c.bank)}"></div><div><label>Atas nama</label><input id="bAccName" value="${esc(c.accName)}"></div></div>
      <div class="cols"><div><label>No. rekening</label><input id="bAccNo" value="${esc(c.accNo)}" inputmode="numeric"></div><div><label>Jatuh tempo invoice (hari)</label><input id="bDays" value="${esc(c.payDays)}" inputmode="numeric"></div></div>
      <div class="cols"><div><label>Awalan nomor invoice</label><input id="bInvP" value="${esc(c.invPrefix)}"></div><div><label>Awalan nomor kwitansi</label><input id="bKwP" value="${esc(c.kwPrefix)}"></div></div>
      <div class="s muted" style="margin-top:6px">Contoh nomor: ${esc(C.docNumber(c.invPrefix, 1, C.isoDate()))} · ${esc(C.docNumber(c.kwPrefix, 1, C.isoDate()))}</div>
      <label>Catatan bawaan invoice</label><textarea id="bNotes" rows="3">${esc(c.invNotes)}</textarea>
      <div class="actions"><button class="btn sm primary" data-act="save-docset">Simpan</button></div></div>
    ${window.Studio ? window.Studio.settingsCard() : ''}
    ${window.WidempAIKeu ? window.WidempAIKeu.settingsCard() : ''}
    <h2>Akun kas</h2><div class="card">${accs.map((a) => `
      <div class="row click" data-act="edit-account" data-id="${a.id}"><div class="grow"><div class="t">${esc(a.name)}${scopeBadge(a)}</div><div class="s">Saldo awal ${rp(a.opening)}</div></div><div class="amt">${rp(a.balance)}</div></div>`).join('')}
      <div class="actions"><button class="btn sm" data-act="new-account">+ Tambah akun</button></div></div>
    <h2>Kategori</h2><div class="card">
      <label>Pemasukan (pisahkan dengan koma)</label><textarea id="cIn" rows="2">${esc(cats('in').join(', '))}</textarea>
      <label>Pengeluaran (pisahkan dengan koma)</label><textarea id="cOut" rows="3">${esc(cats('out').join(', '))}</textarea>
      <div class="actions"><button class="btn sm primary" data-act="save-cats">Simpan kategori</button></div></div>
    <h2>Sinkron Google Drive</h2><div class="card">
      <div class="s muted">Data tersimpan di folder “Widemp Atelier” pada Drive akun Google Anda dan disamakan antar perangkat. Tanpa internet, aplikasi tetap jalan; perubahan dikirim saat online.</div>
      <label>Google OAuth Client ID</label><input id="sClient" placeholder="xxxx.apps.googleusercontent.com" value="${esc(DS.clientId())}" autocapitalize="off" autocorrect="off">
      <div class="actions">
        <button class="btn primary" data-act="drive-connect">${conn ? 'Sinkron sekarang' : 'Hubungkan Drive'}</button>
        ${conn ? '<button class="btn danger" data-act="drive-off">Putuskan</button>' : ''}</div>
      <div class="s">${DS.lastSync() ? 'Terakhir sinkron: ' + new Date(DS.lastSync()).toLocaleString('id-ID') : 'Belum pernah sinkron.'}</div>
      ${ios ? '<div class="note">iPhone: tambahkan aplikasi ke Layar Utama (Bagikan → Tambah ke Layar Utama) agar data lokal tidak dibersihkan iOS. Jika login Google gagal dari ikon Layar Utama, hubungkan sekali lewat tab Safari biasa.</div>' : ''}</div>
    <h2>Cadangan</h2><div class="card">
      <div class="s muted">Salinan data dalam satu file JSON. Impor menggabungkan, tidak menghapus data yang ada.</div>
      <div class="actions"><button class="btn" data-act="export">Ekspor JSON</button><label class="btn" style="margin:0;color:var(--ink)">Impor JSON<input type="file" id="fImport" accept="application/json,.json" hidden></label></div></div>
    <h2>Excel per proyek</h2><div class="card"><div class="s muted">Unggah file "Data_Per_Proyek_Widemp.xlsx" yang sudah Anda isi. Anda akan melihat ringkasan perubahannya dulu sebelum diterapkan.</div>
      <div class="actions"><label class="btn primary" style="margin:0">Impor Excel per proyek<input type="file" id="fXl" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label></div></div>
    <div class="muted" style="font-size:12px;margin-top:6px">Widemp Atelier · tahap 3 (keuangan, invoice &amp; kwitansi, penawaran, RAB, database)</div>`;
  }

  /* ---------------- Form ---------------- */
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
  const head = (t) => `<h3>${t}</h3>`;
  const foot = (extra = '') => `<div class="actions" style="margin-top:16px"><button class="btn primary" type="submit">Simpan</button><button class="btn" type="button" data-act="close">Batal</button>${extra}</div>`;

  function projectForm(p, pre) {
    const CF = window.CostFee, cfm = (p && p.model === 'costfee') || (pre && pre.model === 'costfee');
    const presets = C.PRESETS.map((x, i) => opt(i, x.name, i === 0)).join('');
    openSheet(`<form data-form="project" data-id="${p ? p.id : ''}">${head(p ? 'Ubah proyek' : 'Proyek baru')}
      <label>Nama proyek</label><input name="name" required value="${esc(p ? p.name : '')}">
      <label>Klien</label><input name="client" value="${esc(p ? p.client : '')}">
      <label>Kontak / PIC (opsional)</label><input name="attn" placeholder="mis. Pa Arif (Owner)" value="${esc(p ? p.attn : '')}">
      <label>Alamat klien (opsional)</label><input name="address" value="${esc(p ? p.address : '')}">
      <div class="cols"><div><label>Jenis layanan</label><input name="service" placeholder="mis. Desain + pengawasan" value="${esc(p ? p.service : '')}"></div>
      <div><label>Progres pekerjaan (%)</label><input name="progress" inputmode="numeric" placeholder="0–100" value="${esc(p && p.progress != null ? p.progress : '')}"></div></div>
      ${CF ? CF.projectFields(p, pre) : ''}
      <label>Nilai kontrak (Rp)<span class="cf-only" ${cfm ? '' : 'hidden'}> — total management fee</span></label><input name="contract" class="money" inputmode="numeric" value="${fmtMoneyInput(p ? p.contract : '')}">
      ${p ? `<label>Status</label><select name="status">${['aktif', 'tunda', 'selesai', 'batal'].map((s) => opt(s, s, p.status === s)).join('')}</select>` : `<div class="lump-only" ${cfm ? 'hidden' : ''}><label>Skema termin</label><select name="preset">${presets}</select></div>`}
      <label>Catatan</label><input name="note" value="${esc(p ? p.note : '')}">
      ${foot(p ? '<button class="btn danger" type="button" data-act="del-project" data-id="' + p.id + '">Hapus</button>' : '')}</form>`);
  }

  function termRow(t = {}) {
    return `<div class="termrow" data-tid="${t.id || ''}"><input name="label" placeholder="Nama" value="${esc(t.label || '')}">
      <input name="percent" inputmode="decimal" placeholder="%" value="${t.percent != null ? t.percent : ''}">
      <input name="due" type="date" value="${esc(t.dueDate || '')}"><button class="btn sm danger" type="button" data-act="rm-term">✕</button></div>`;
  }
  function addendumForm(p) {
    const no = (p.addenda || []).length + 1, s = C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), of('tx'));
    openSheet(`<form data-form="addendum" data-id="${p.id}">${head('Addendum ' + no + ' · ' + esc(p.name))}
      <div class="s muted">Nilai kontrak saat ini ${rp(s.contract)}</div>
      <label>Jenis perubahan</label><select name="kind"><option value="tambah">Pekerjaan tambah (nilai kontrak naik)</option><option value="kurang">Pekerjaan kurang (nilai kontrak turun)</option></select>
      <label>Judul addendum</label><input name="desc" required placeholder="mis. Penambahan kanopi carport & pagar depan">
      <label>Tanggal</label><input type="date" name="date" required value="${C.isoDate()}">
      <h3 style="margin-top:16px;font-size:15px">Rincian pekerjaan</h3><div class="s muted" style="margin-bottom:6px">Seperti invoice: uraian, volume, satuan (m², m¹, m³, unit, ls), harga satuan.</div>
      <div id="items">${itemRow({ qty: 1, unit: 'm²' })}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="add-item">+ Item</button><b id="addTotal" style="margin-left:auto">Total addendum Rp 0</b></div>
      <div class="cols"><div><label>No. addendum / dokumen</label><input name="ref" placeholder="mis. ADD-01/WA/XII/2026"></div><div class="add-t"><label>Jatuh tempo tagihan</label><input type="date" name="due"></div></div>
      <div class="add-t"><label>Penagihan pekerjaan tambah</label><select name="bill"><option value="term">Jadi termin baru (bisa dibuat invoice sendiri)</option><option value="split">Dibagi ke termin yang belum dibayar sesuai persen</option></select></div>
      <div class="add-k note" hidden>Pekerjaan kurang mengurangi termin terakhir yang belum dibayar & belum diinvoice.</div>
      <label>Catatan / alasan</label><input name="note" placeholder="mis. permintaan klien, berita acara lapangan 12 Des">
      <label class="chk"><input type="checkbox" name="mkInv"> Buat invoice pekerjaan tambah setelah disimpan</label>
      ${foot()}</form>`);
  }
  async function addendumSave(p, d) {
    const items = readItems(sheet.querySelector('form[data-form=addendum]')).map((i) => Object.assign(i, { amount: Math.round((Number(i.qty) || 0) * (Number(i.price) || 0)) }));
    const amt = items.reduce((x, i) => x + i.amount, 0); if (!items.length || !amt) return toast('Isi minimal satu item dengan volume & harga'), false;
    const terms = of('term').filter((t) => t.projectId === p.id), txs = of('tx'), sched = C.projectSummary(p, terms, txs).sched;
    const id = C.uid(), no = (p.addenda || []).length + 1, a = { id, no, date: d.date, amount: d.kind === 'kurang' ? -amt : amt, items, desc: d.desc.trim(), ref: (d.ref || '').trim(), note: (d.note || '').trim(), adj: [] };
    let newTerm = null;
    if (d.kind === 'tambah' && d.bill === 'split') {
      const open = sched.filter((t) => t.remaining > 0 && !termInvoice(t.id) && !(t.fixed != null && t.fixed !== '')); const tot = open.reduce((x, t) => x + t.amount, 0);
      if (!open.length || !tot) return toast('Tidak ada termin persen yang belum dibayar. Pilih "Jadi termin baru".'), false;
      let acc = 0;
      for (let i = 0; i < open.length; i++) { const t = open[i], add = i === open.length - 1 ? amt - acc : Math.round(amt * t.amount / tot); acc += add; a.adj.push({ termId: t.id, prevFixed: t.fixed != null ? t.fixed : null }); await save('term', Object.assign({}, byId(t.id), { fixed: t.amount + add, note: ((byId(t.id).note || '') + ` (+${rp(add)} addendum ${no})`).trim() })); }
    } else if (d.kind === 'tambah') {
      const mx = Math.max(0, ...terms.map((t) => t.no || 0));
      newTerm = await save('term', { projectId: p.id, no: mx + 1, label: `Addendum ${no} – ${a.desc}`.slice(0, 80), percent: 0, fixed: amt, billed: false, dueDate: d.due || '', note: a.ref ? 'No. ' + a.ref : '', addendumId: id });
      a.termId = newTerm.id;
    } else {
      const cand = sched.slice().reverse().find((t) => t.remaining >= amt && !termInvoice(t.id));
      if (!cand) return toast('Tidak ada termin belum dibayar yang cukup untuk dikurangi ' + rp(amt) + '. Kurangi lewat Atur termin.'), false;
      a.adj.push({ termId: cand.id, prevFixed: cand.fixed != null ? cand.fixed : null });
      await save('term', Object.assign({}, byId(cand.id), { fixed: cand.amount - amt, note: ((byId(cand.id).note || '') + ` (−${rp(amt)} addendum ${no})`).trim() }));
    }
    await save('project', Object.assign({}, byId(p.id), { addenda: (byId(p.id).addenda || []).concat([a]) }));
    return newTerm || true;
  }
  async function addendumPdf(p, aid) {
    const a = (p.addenda || []).find((x) => x.id === aid), live = (p.addenda || []).filter((x) => !x.void && x.no <= a.no);
    const base = Number(p.contract) || 0, before = base + live.filter((x) => x.no < a.no).reduce((s2, x) => s2 + x.amount, 0), after = before + a.amount, c = cfg();
    return window.LaporanPDF.generic({ title: 'ADDENDUM ' + a.no, sub: (a.ref ? 'No. ' + a.ref + ' · ' : '') + PDFF.tanggal(a.date), heading: 'Addendum ' + a.no + ' — ' + (a.amount >= 0 ? 'Pekerjaan Tambah' : 'Pekerjaan Kurang'),
      meta: ['Proyek: ' + p.name + (p.client ? '   ·   Pemberi tugas: ' + p.client : ''), p.address ? 'Lokasi: ' + p.address : ''],
      boxes: [[['Nilai kontrak sebelum', rp(before)], ['Addendum ' + a.no, (a.amount >= 0 ? '+' : '−') + rp(Math.abs(a.amount)), a.amount >= 0 ? '#4f6a33' : '#9b5a3c'], ['Nilai kontrak baru', rp(after)]]],
      sections: [
        { title: 'Rincian pekerjaan ' + (a.amount >= 0 ? 'tambah' : 'kurang'), cols: [{ h: 'NO', w: 6 }, { h: 'URAIAN PEKERJAAN', w: 42 }, { h: 'VOLUME', w: 11, align: 'right' }, { h: 'SAT', w: 8 }, { h: 'HARGA SATUAN', w: 16, align: 'right' }, { h: 'JUMLAH', w: 17, align: 'right' }],
          rows: (a.items && a.items.length ? a.items : [{ desc: a.desc, qty: 1, unit: 'ls', price: Math.abs(a.amount) }]).map((it, i) => ({ cells: [String(i + 1), it.desc + (it.details ? ' — ' + it.details.split('\n').filter(Boolean).join(', ') : ''), C.fmtNum(it.qty), it.unit || '', rp(it.price), rp(Math.round((Number(it.qty) || 0) * (Number(it.price) || 0)))] }))
            .concat([{ bold: true, cells: ['', 'Total pekerjaan ' + (a.amount >= 0 ? 'tambah' : 'kurang'), '', '', '', (a.amount >= 0 ? '' : '−') + rp(Math.abs(a.amount))] }]) },
        { title: 'Riwayat nilai kontrak', cols: [{ h: 'DOKUMEN', w: 40 }, { h: 'TANGGAL', w: 20 }, { h: 'PERUBAHAN', w: 20, align: 'right' }, { h: 'NILAI KONTRAK', w: 20, align: 'right' }],
          rows: [{ cells: ['Kontrak awal', '-', '-', rp(base)] }].concat(live.reduce((acc, x) => { const prev = acc.length ? acc[acc.length - 1].v : base; acc.push({ v: prev + x.amount, cells: ['Addendum ' + x.no + (x.ref ? ' (' + x.ref + ')' : ''), PDFF.tanggal(x.date), (x.amount >= 0 ? '+' : '−') + rp(Math.abs(x.amount)), rp(prev + x.amount)], bold: x.id === a.id }); return acc; }, [])) },
        { title: 'Ketentuan', text: `Dengan addendum ini, nilai kontrak pekerjaan "${p.name}" berubah dari ${rp(before)} menjadi ${rp(after)}. ${a.amount >= 0 ? 'Pekerjaan tambah ditagihkan sesuai jadwal pembayaran yang disepakati.' : 'Nilai pekerjaan kurang diperhitungkan pada tagihan berikutnya.'} Ketentuan lain dalam kontrak/penawaran awal tetap berlaku.${a.note ? ' Catatan: ' + a.note : ''}` },
      ], sign: [['Pemberi tugas', p.client || '................................', p.attn || ''], ['Penyedia jasa', c.signerName || c.accName || c.businessName || 'Widemp Atelier', c.businessName || '']] }, bizInfo(), PDFF);
  }
  function termsForm(p) {
    const rows = C.scheduleAmounts(p, of('term').filter((t) => t.projectId === p.id));
    openSheet(`<form data-form="terms" data-id="${p.id}">${head('Atur termin')}
      <div class="muted s">Nilai kontrak ${rp(p.contract)}. Total persen harus 100%.</div>
      <label>Isi dari skema</label><select id="tPreset"><option value="">— pilih untuk mengganti —</option>${C.PRESETS.map((x, i) => opt(i, x.name)).join('')}</select>
      <div id="tRows" style="margin-top:10px">${rows.map(termRow).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="add-term">+ Termin</button><span class="s" id="tSum"></span></div>${foot()}</form>`);
    updTermSum();
  }
  function updTermSum() {
    const el = $('#tSum'); if (!el) return;
    const sum = [...sheet.querySelectorAll('.termrow [name=percent]')].reduce((s, i) => s + (parseFloat(String(i.value).replace(',', '.')) || 0), 0);
    el.textContent = 'Total ' + (Math.round(sum * 100) / 100) + '%'; el.className = 's ' + (Math.abs(sum - 100) < 0.01 ? 'in' : 'out');
  }

  function accountOptions(sel) { return of('account').map((a) => opt(a.id, a.name + (a.scope === 'pribadi' ? ' (pribadi)' : a.scope === 'arsip' ? ' (arsip)' : ''), a.id === sel)).join(''); }

  function txForm(t, preset = {}) {
    const kind = (t && t.kind) || preset.kind || 'in';
    const tx = t || {};
    openSheet(`<form data-form="tx" data-id="${tx.id || ''}">${head(t ? 'Ubah transaksi' : 'Catat transaksi')}
      <input type="hidden" name="kind" value="${kind}">
      <div class="seg" style="margin-top:8px"><button type="button" data-act="kind" data-k="in" class="${kind === 'in' ? 'on in' : ''}">Masuk</button><button type="button" data-act="kind" data-k="out" class="${kind === 'out' ? 'on out' : ''}">Keluar</button></div>
      <label>Tanggal</label><input type="date" name="date" required value="${esc(tx.date || C.isoDate())}">
      <label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${fmtMoneyInput(tx.amount)}">
      <label>Kategori</label><select name="category"></select>
      <label>Akun</label><select name="accountId">${accountOptions(tx.accountId || 'acc-bank')}</select>
      <label>Proyek (opsional)</label><select name="projectId"><option value="">— tanpa proyek —</option>${of('project').map((p) => opt(p.id, p.name, p.id === (tx.projectId || preset.projectId))).join('')}</select>
      <div id="termWrap"><label>Untuk termin</label><select name="termId"></select></div>
      <div id="rabWrap"><label>Item RAB (untuk kurva S &amp; kontrol biaya)</label><select name="rabItemId"></select></div>
      <div id="liabWrap"><label>Bayar kewajiban (opsional)</label><select name="liabilityId"><option value="">— bukan cicilan —</option>${of('liability').map((l) => opt(l.id, l.name, l.id === (tx.liabilityId || preset.liabilityId))).join('')}</select></div>
      <label>Catatan</label><input name="note" value="${esc(tx.note || '')}">
      ${foot(t ? '<button class="btn danger" type="button" data-act="del-tx" data-id="' + tx.id + '">Hapus</button>' : '')}</form>`);
    const f = sheet.querySelector('form'); f.dataset.cat = tx.category || preset.category || ''; f.dataset.term = tx.termId || ''; f.dataset.rab = tx.rabItemId || '';
    if (!t && preset.amount) f.amount.value = fmtMoneyInput(preset.amount);
    refreshTx(f);
  }
  function curRab(pid) {
    const l = of('rab').filter((r) => r.projectId === pid);
    if (!l.length) return null;
    const vn = (r) => { const m = String(r.version || '').match(/^V?(\d+)(?:\.(\d+))?/i); return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : 0; };
    const fin = l.find((r) => r.final), after = l.filter((r) => r.cco);
    if (after.length) return after.sort((a, b) => vn(b) - vn(a) || (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    return fin || l.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  }
  function refreshTx(f) {
    const kind = f.kind.value, catSel = f.category, cur = f.dataset.cat || catSel.value;
    const list = cats(kind).slice(); if (cur && !list.includes(cur)) list.push(cur);
    catSel.innerHTML = list.map((c) => opt(c, c, c === cur)).join('');
    $('#liabWrap', f).hidden = kind !== 'out' || !of('liability').length;
    const wrap = $('#termWrap', f), pid = f.projectId.value;
    wrap.hidden = !(kind === 'in' && pid);
    if (!wrap.hidden) {
      const p = byId(pid), s = C.projectSummary(p, of('term').filter((t) => t.projectId === pid), of('tx'));
      let keep = f.termId.value || f.dataset.term;
      if (!keep && !f.dataset.id) { const open = s.sched.find((t) => t.remaining > 0); if (open) keep = open.id; }
      f.termId.innerHTML = '<option value="">— tidak terkait termin —</option>' + s.sched.filter((t) => t.remaining > 0 || t.id === keep).map((t) => opt(t.id, `${t.label} (sisa ${rp(t.remaining)})`, t.id === keep)).join('');
    } else f.termId.innerHTML = '';
    const rw = $('#rabWrap', f), rab = kind === 'out' && pid ? curRab(pid) : null;
    rw.hidden = !rab;
    if (rab) {
      const keep = f.rabItemId.value || f.dataset.rab, divs = [];
      (rab.items || []).forEach((it) => { const d = it.division || 'Lain-lain'; let g = divs.find((x) => x.n === d); if (!g) divs.push(g = { n: d, l: [] }); g.l.push(it); });
      f.rabItemId.innerHTML = '<option value="">— bukan item RAB —</option>' + divs.map((g) => `<optgroup label="${esc(g.n)}">${g.l.map((it) => { const k = it.baseId || it.id; return opt(k, (it.desc || '(tanpa uraian)') + (it.room ? ' · ' + it.room : ''), k === keep); }).join('')}</optgroup>`).join('');
    } else f.rabItemId.innerHTML = '';
    f.dataset.cat = '';
  }

  const lastProj = () => { try { return localStorage.getItem('wk_last_proj') || ''; } catch (e) { return ''; } };
  function dayRow(pre = {}) {
    const kind = pre.kind || 'out', pid = pre.projectId != null ? pre.projectId : lastProj();
    return `<div class="dayrow card" style="padding:10px;margin-bottom:8px">
      <div class="dayrow-top">
        <div><label style="margin-top:0">Jenis</label><select name="d_kind">${opt('out', 'Keluar', kind === 'out')}${opt('in', 'Masuk', kind === 'in')}</select></div>
        <div><label style="margin-top:0">Proyek</label><select name="d_proj"><option value="">— kantor / umum —</option>${of('project').filter((p) => p.status !== 'batal').map((p) => opt(p.id, p.name, p.id === pid)).join('')}</select></div>
        <button class="btn sm danger dayrow-rm" type="button" data-act="rm-dayrow" aria-label="Hapus baris">✕</button></div>
      <div class="dayrow-mid">
        <div><label>Kategori</label><select name="d_cat"></select></div>
        <div><label>Jumlah (Rp)</label><input name="d_amt" class="money" inputmode="numeric" value=""></div></div>
      <div class="d_term"><label>Masuk ke termin</label><select name="d_term"></select></div>
      <label>Catatan</label><input name="d_note" placeholder="mis. beli semen, ongkos tukang">
    </div>`;
  }
  function refreshDayRow(r) {
    const kind = r.querySelector('[name=d_kind]').value, pid = r.querySelector('[name=d_proj]').value, cs = r.querySelector('[name=d_cat]');
    const cur = cs.dataset.kind === kind && cs.dataset.touched ? cs.value : '';
    const def = kind === 'in' ? (pid ? 'Pembayaran proyek' : '') : (pid ? 'Material' : 'Operasional kantor');
    cs.innerHTML = cats(kind).map((c) => opt(c, c, c === (cur || def))).join(''); cs.dataset.kind = kind;
    const tw = r.querySelector('.d_term'), ts = r.querySelector('[name=d_term]');
    tw.hidden = !(kind === 'in' && pid);
    if (!tw.hidden) {
      const p = byId(pid), sm = C.projectSummary(p, of('term').filter((t) => t.projectId === pid), of('tx')), open = sm.sched.filter((t) => t.remaining > 0);
      ts.innerHTML = '<option value="">— tidak terkait termin —</option>' + open.map((t, i) => opt(t.id, `${t.label} (sisa ${rp(t.remaining)})`, i === 0)).join('');
    } else ts.innerHTML = '';
  }
  function dailyForm(pre = {}) {
    openSheet(`<form data-form="daily">${head('Transaksi harian')}
      <div class="muted s">Catat beberapa transaksi sekaligus. Yang dipilih proyeknya langsung masuk ke proyek itu.</div>
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${C.isoDate()}"></div>
      <div><label>Akun</label><select name="accountId">${accountOptions('acc-bank')}</select></div></div>
      <div id="dayRows" style="margin-top:12px">${dayRow(pre)}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="add-dayrow">+ Baris</button><span class="s" id="dayTotal"></span></div>
      ${foot()}</form>`);
    sheet.querySelectorAll('.dayrow').forEach(refreshDayRow); updDayTotal();
  }
  function updDayTotal() {
    const el = $('#dayTotal'); if (!el) return;
    let i = 0, o = 0;
    sheet.querySelectorAll('.dayrow').forEach((r) => { const a = C.parseNum(r.querySelector('[name=d_amt]').value); if (r.querySelector('[name=d_kind]').value === 'in') i += a; else o += a; });
    el.innerHTML = `${i ? `<span class="in">Masuk ${rp(i)}</span>` : ''}${i && o ? ' · ' : ''}${o ? `<span class="out">Keluar ${rp(o)}</span>` : ''}`;
  }
  async function submitDaily(f) {
    const rows = [...f.querySelectorAll('.dayrow')].map((r) => ({
      kind: r.querySelector('[name=d_kind]').value, projectId: r.querySelector('[name=d_proj]').value, category: r.querySelector('[name=d_cat]').value,
      amount: C.parseNum(r.querySelector('[name=d_amt]').value), termId: r.querySelector('[name=d_term]').value, note: r.querySelector('[name=d_note]').value.trim(),
    })).filter((r) => r.amount > 0);
    if (!rows.length) { toast('Isi jumlah minimal satu baris'); return false; }
    const date = f.date.value, accountId = f.accountId.value;
    const list = rows.map((r) => ['tx', { kind: r.kind, date, amount: r.amount, category: r.category, accountId, projectId: r.projectId, termId: r.kind === 'in' && r.projectId ? r.termId : '', liabilityId: '', note: r.note }]);
    const billed = new Set(rows.filter((r) => r.kind === 'in' && r.termId).map((r) => r.termId));
    billed.forEach((tid) => { const t = byId(tid); if (t && !t.billed) list.push(['term', Object.assign({}, t, { billed: true, billedDate: C.isoDate() })]); });
    await saveMany(list);
    const lp = rows[rows.length - 1].projectId; try { localStorage.setItem('wk_last_proj', lp); } catch (e) { /* abaikan */ }
    return rows.length;
  }

  function payForm(term) {
    const p = byId(term.projectId);
    const s = C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), of('tx')).sched.find((t) => t.id === term.id);
    openSheet(`<form data-form="pay" data-id="${term.id}">${head('Catat pembayaran')}
      <div class="muted s">${esc(p.name)} · ${esc(term.label)} · sisa ${rp(s.remaining)}</div>
      <label>Tanggal diterima</label><input type="date" name="date" required value="${C.isoDate()}">
      <label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${fmtMoneyInput(s.remaining)}">
      <label>Masuk ke akun</label><select name="accountId">${accountOptions('acc-bank')}</select>
      <label>Catatan</label><input name="note" placeholder="mis. transfer BCA">
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px"><input type="checkbox" name="mkReceipt" checked style="width:auto"> Buat kwitansi setelah disimpan</label>${foot()}</form>`);
  }

  function accountForm(a) {
    openSheet(`<form data-form="account" data-id="${a ? a.id : ''}">${head(a ? 'Ubah akun' : 'Akun baru')}
      <label>Nama akun</label><input name="name" required value="${esc(a ? a.name : '')}">
      <label>Lingkup</label><select name="scope">${opt('usaha', 'Usaha', !a || !a.scope || a.scope === 'usaha')}${opt('pribadi', 'Pribadi (tidak masuk laporan usaha)', a && a.scope === 'pribadi')}${opt('arsip', 'Arsip (penerimaan lama, tidak menambah saldo)', a && a.scope === 'arsip')}</select>
      <label>Saldo awal (Rp)</label><input name="opening" class="money" inputmode="numeric" value="${fmtMoneyInput(a ? a.opening : '')}">
      ${foot(a ? '<button class="btn danger" type="button" data-act="del-account" data-id="' + a.id + '">Hapus</button>' : '')}</form>`);
  }

  /* ---------------- Submit form ---------------- */
  sheet.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, d = Object.fromEntries(new FormData(f)), id = f.dataset.id || undefined, kind = f.dataset.form;
    try {
      if (kind === 'project') {
        const old = id ? byId(id) : null;
        const cfx = window.CostFee ? window.CostFee.projectData(d, old) : {};
        if (cfx.model !== 'costfee' && !C.parseNum(d.contract)) return toast('Nilai kontrak belum diisi');
        const p = await save('project', Object.assign({}, old, cfx, { id, name: d.name.trim(), client: d.client.trim(), attn: (d.attn || '').trim(), address: (d.address || '').trim(), service: (d.service || '').trim(), progress: Math.max(0, Math.min(100, Math.round(C.parseDec(d.progress)))), contract: C.parseNum(d.contract), note: d.note.trim(), status: d.status || (old && old.status) || 'aktif', createdAt: (old && old.createdAt) || Date.now() }));
        if (!old && cfx.model !== 'costfee') {
          const pcts = C.PRESETS[Number(d.preset) || 0].percents, labels = C.makeTermLabels(pcts);
          for (let i = 0; i < pcts.length; i++) await save('term', { projectId: p.id, no: i + 1, label: labels[i], percent: pcts[i], billed: false, dueDate: '' });
          ui.pid = p.id; history.pushState({ pid: p.id }, '');
        }
        if (window.CostFee) await window.CostFee.afterProjectSave(p, old);
        if (!old && cfx.model === 'costfee') { ui.tab = 'proj'; ui.pid = p.id; ui.cft = 'ringkas'; history.pushState({ pid: p.id }, ''); }
      } else if (kind === 'addendum') {
        const p = byId(id), r = await addendumSave(p, d); if (!r) return;
        closeSheet(); render(); toast('Addendum tersimpan');
        if (d.mkInv && r !== true) invoiceForm(null, { termId: r.id, projectId: p.id });
        return;
      } else if (kind === 'terms') {
        const rows = [...f.querySelectorAll('.termrow')].map((r) => ({ tid: r.dataset.tid, label: r.querySelector('[name=label]').value.trim(), percent: parseFloat(r.querySelector('[name=percent]').value.replace(',', '.')) || 0, due: r.querySelector('[name=due]').value }));
        const sum = rows.reduce((s, r) => s + r.percent, 0);
        if (!rows.length || Math.abs(sum - 100) > 0.01) return toast('Total persen harus 100% (sekarang ' + C.fmtNum(sum) + '%)');
        if (rows.some((r) => !r.label)) return toast('Nama termin tidak boleh kosong');
        const txs = of('tx'), keep = new Set(rows.map((r) => r.tid).filter(Boolean));
        const dropped = of('term').filter((t) => t.projectId === id && !keep.has(t.id));
        if (dropped.some((t) => C.paidFor(txs, t.id) > 0)) return toast('Termin yang sudah ada pembayarannya tidak bisa dihapus');
        for (const t of dropped) await del(t.id);
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i], old = r.tid ? byId(r.tid) : null;
          await save('term', Object.assign({}, old, { id: r.tid || undefined, projectId: id, no: i + 1, label: r.label, percent: r.percent, fixed: old && old.fixed != null && C.fmtNum(old.percent) === C.fmtNum(r.percent) ? old.fixed : null, dueDate: r.due, billed: old ? !!old.billed : false }));
        }
      } else if (kind === 'tx') {
        const amount = C.parseNum(d.amount); if (!amount) return toast('Jumlah belum diisi');
        const old = id ? byId(id) : null;
        await save('tx', Object.assign({}, old, { id, kind: d.kind, date: d.date, amount, category: d.category, accountId: d.accountId, projectId: d.projectId || '', termId: d.kind === 'in' && d.projectId ? d.termId || '' : '', liabilityId: d.kind === 'out' ? d.liabilityId || '' : '', rabItemId: d.kind === 'out' && d.projectId ? d.rabItemId || '' : '', note: d.note.trim() }));
        if (d.kind === 'in' && d.termId) await markBilled(d.termId);
      } else if (kind === 'pay') {
        const term = byId(id), amount = C.parseNum(d.amount); if (!amount) return toast('Jumlah belum diisi');
        const tx = await save('tx', { kind: 'in', date: d.date, amount, category: 'Pembayaran proyek', accountId: d.accountId, projectId: term.projectId, termId: term.id, note: (d.note.trim() ? d.note.trim() + ' · ' : '') + term.label });
        await markBilled(term.id);
        if (d.mkReceipt) { render(); receiptForm(null, tx); return; }
      } else if (kind === 'invoice' || kind === 'receipt') {
        const rec = await (kind === 'invoice' ? submitInvoice(f, d, id) : submitReceipt(d, id));
        if (!rec) return;
        render(); docView(rec); toast('Tersimpan'); return;
      } else if (kind === 'daily') {
        const n = await submitDaily(f); if (!n) return;
        closeSheet(); render(); toast(`${n} transaksi tersimpan`); return;
      } else if (kind === 'liab') {
        const old = id ? byId(id) : null;
        await save('liability', Object.assign({}, old, { id, name: d.name.trim(), total: C.parseNum(d.total), paidBefore: C.parseNum(d.paidBefore), monthly: C.parseNum(d.monthly), category: d.category, note: d.note.trim() }));
      } else if (kind === 'emp') {
        const old = id ? byId(id) : null;
        await save('employee', Object.assign({}, old, { id, name: d.name.trim(), role: (d.role || '').trim(), start: d.start || '', base: C.parseNum(d.base), allow: C.parseNum(d.allow), phone: (d.phone || '').trim(), bank: (d.bank || '').trim(), active: !!d.active }));
      } else if (kind === 'sal') {
        const old = id ? byId(id) : null, e = byId(d.employeeId);
        const rec = Object.assign({}, old, { id: id || C.uid(), employeeId: e.id, name: e.name, role: e.role || '', period: d.period, date: d.date, accountId: d.accountId,
          base: C.parseNum(d.base), allow: C.parseNum(d.allow), bonus: C.parseNum(d.bonus), deduct: C.parseNum(d.deduct), deductNote: (d.deductNote || '').trim() });
        rec.net = salNet(rec); if (rec.net <= 0) return toast('Gaji bersih harus lebih dari 0');
        if (!old && of('salary').some((x) => x.employeeId === e.id && x.period === rec.period) && !confirm('Gaji ' + e.name + ' untuk ' + monthName(rec.period) + ' sudah pernah dibayar. Tetap catat lagi?')) return;
        if (!rec.seq) { rec.seq = C.nextSeq(of('salary'), rec.date); rec.number = C.docNumber('SLP/WA', rec.seq, rec.date); }
        const txId = rec.txId || C.uid(); rec.txId = txId;
        await saveMany([['tx', Object.assign({}, byId(txId) || {}, { id: txId, kind: 'out', date: rec.date, amount: rec.net, category: 'Gaji & honor', accountId: rec.accountId, projectId: '', termId: '', liabilityId: '', salaryId: rec.id, note: 'Gaji ' + rec.name + ' – ' + monthName(rec.period) })], ['salary', rec]]);
      } else if (kind === 'taxset') {
        await save('config', Object.assign({}, R.get('config') || {}, { id: 'config', tax: { umkm: !!d.umkm, sbu: !!d.sbu } }));
      } else if (kind === 'taxproj') {
        const p = byId(id); await save('project', Object.assign({}, p, { taxCat: d.taxCat || '', taxWithheld: !!d.taxWithheld }));
      } else if (kind === 'taxpay') {
        const amount = C.parseNum(d.amount); if (!amount) return toast('Jumlah belum diisi');
        const key = f.dataset.key, [mk, tk] = key.split('|');
        await save('tx', { kind: 'out', date: d.date, amount, category: 'Pajak', accountId: d.accountId, projectId: '', termId: '', liabilityId: '', taxKey: key, note: (tk === 'umkm' ? 'PPh Final 0,5% masa ' : 'PPh Final jasa konstruksi masa ') + monthName(mk) + (d.ntpn ? ' · NTPN ' + d.ntpn.trim() : '') });
      } else if (kind === 'account') {
        const old = id ? byId(id) : null;
        await save('account', Object.assign({}, old, { id, name: d.name.trim(), scope: d.scope, opening: C.parseNum(d.opening) }));
      } else if (window.CostFee && kind.startsWith('cf-')) {
        const r = await window.CostFee.submit(kind, f, d, id);
        if (r !== 'done') return;
      } else if (window.Studio) {
        const r = await window.Studio.submit(kind, f, d, id);
        if (r !== 'done') return;
      }
      closeSheet(); render(); toast('Tersimpan');
    } catch (err) { console.error(err); toast('Gagal menyimpan: ' + err.message); }
  });
  async function markBilled(termId) {
    const t = byId(termId); if (t && !t.billed) await save('term', Object.assign({}, t, { billed: true, billedDate: C.isoDate() }));
  }

  /* ---------------- Klik & input ---------------- */
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchSheet(); } });
  document.addEventListener('click', async (e) => {
    const tab = e.target.closest('#tabs button');
    if (tab && tab.dataset.tab === 'more') { moreSheet(); return; }
    if (tab) { ui.kind = ''; ui.tab = tab.dataset.tab; ui.pid = null; ui.qid = null; ui.rid = null; render(); window.scrollTo(0, 0); return; }
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act, id = el.dataset.id;
    switch (a) {
      case 'close': closeSheet(); break;
      case 'xl-apply': xlApply(); break;
      case 'go-dash': e.preventDefault(); ui.tab = 'dash'; ui.pid = null; ui.qid = null; ui.rid = null; render(); window.scrollTo(0, 0); break;
      case 'go-cash': ui.tab = 'cash'; ui.pid = null; ui.month = ''; ui.kind = ''; render(); window.scrollTo(0, 0); break;
      case 'open-project': closeSheet(); ui.tab = 'proj'; ui.qid = null; ui.rid = null; ui.pid = id; history.pushState({ pid: id }, ''); render(); window.scrollTo(0, 0); break;
      case 'back': history.back(); break;
      case 'new-project': projectForm(null); break;
      case 'edit-project': projectForm(byId(id)); break;
      case 'del-project': {
        if (of('tx').some((t) => t.projectId === id)) return toast('Proyek punya transaksi. Ubah statusnya menjadi “batal”.');
        if (!confirm('Hapus proyek ini beserta termin-nya?')) return;
        for (const t of of('term').filter((t) => t.projectId === id)) await del(t.id);
        await del(id); closeSheet(); ui.pid = null; render(); break;
      }
      case 'edit-terms': termsForm(byId(id)); break;
      case 'add-new': addendumForm(byId(id)); break;
      case 'zip-docs': {
        const k = el.dataset.k || 'invoice', pid = el.dataset.project, list = of(k).filter((x) => !pid || x.projectId === pid).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.seq || 0) - (b.seq || 0));
        if (!list.length || !window.ZipStore) break;
        const lab = el.textContent; el.disabled = true;
        try {
          const files = []; let n = 0;
          for (const r of list) { el.textContent = `Menyiapkan ${++n}/${list.length}…`; const b = await makePdf(r); files.push([String(r.number || r.id).replace(/[\\/:*?"<>|]+/g, '-') + '.pdf', new Uint8Array(await b.arrayBuffer())]); }
          const z = new Blob([window.ZipStore(files)], { type: 'application/zip' }), p = pid && byId(pid), name = `${k === 'invoice' ? 'Invoice' : 'Kwitansi'}_${p ? slug(p.name) : 'Semua'}_${C.isoDate()}.zip`;
          const u = URL.createObjectURL(z), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
          toast(files.length + ' PDF diunduh (ZIP)');
        } catch (e2) { console.error(e2); toast('Gagal: ' + e2.message); }
        el.disabled = false; el.textContent = lab; break;
      }
      case 'add-sec': { const h = document.getElementById('addSec'); if (h) h.scrollIntoView({ behavior: 'smooth' }); break; }
      case 'add-pdf': { const p = byId(id); el.disabled = true; try { const blob = await addendumPdf(p, el.dataset.k), a2 = p.addenda.find((x) => x.id === el.dataset.k), name = `Addendum_${a2.no}_${slug(p.name)}.pdf`, f = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [f], title: name }); } catch (e2) {} }
        else { const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } } catch (e2) { toast('Gagal: ' + e2.message); } el.disabled = false; break; }
      case 'add-del': {
        const p = byId(id), a = (p.addenda || []).find((x) => x.id === el.dataset.k), txs = of('tx');
        if (a.termId && (C.paidFor(txs, a.termId) > 0 || termInvoice(a.termId))) { toast('Termin addendum ini sudah diinvoice/dibayar. Hapus invoice/pembayarannya dulu.'); break; }
        if ((a.adj || []).some((j) => termInvoice(j.termId) || C.paidFor(txs, j.termId) > 0)) { toast('Termin yang disesuaikan addendum ini sudah diinvoice/dibayar.'); break; }
        if (!confirm('Batalkan Addendum ' + a.no + ' (' + rp(a.amount) + ')? Termin dikembalikan seperti sebelumnya.')) break;
        if (a.termId) await del(a.termId);
        for (const j of a.adj || []) { const t = byId(j.termId); if (t) await save('term', Object.assign({}, t, { fixed: j.prevFixed, note: String(t.note || '').replace(new RegExp(' ?\\([+−][^)]*addendum ' + a.no + '\\)'), '') })); }
        await save('project', Object.assign({}, p, { addenda: p.addenda.map((x) => (x.id === a.id ? Object.assign({}, x, { void: true }) : x)) }));
        render(); toast('Addendum dibatalkan'); break; }
      case 'add-term': $('#tRows').insertAdjacentHTML('beforeend', termRow()); updTermSum(); break;
      case 'rm-term': el.closest('.termrow').remove(); updTermSum(); break;
      case 'pay-term': payForm(byId(id)); break;
      case 'bill-term': { const t = byId(id); await save('term', Object.assign({}, t, { billed: !t.billed, billedDate: t.billed ? '' : C.isoDate() })); render(); break; }
      case 'new-tx': txForm(null, { kind: el.dataset.kind, projectId: el.dataset.project }); break;
      case 'edit-tx': txForm(byId(id)); break;
      case 'del-tx': if (confirm('Hapus transaksi ini?')) { const sx = byId(id); if (sx && sx.salaryId && byId(sx.salaryId)) await del(sx.salaryId); await del(id); closeSheet(); render(); toast('Dihapus'); } break;
      case 'kind': { const f = el.closest('form'); f.kind.value = el.dataset.k; f.category.innerHTML = ''; f.querySelectorAll('.seg button').forEach((b) => { b.className = b.dataset.k === el.dataset.k ? 'on ' + b.dataset.k : ''; }); refreshTx(f); break; }
      case 'new-account': accountForm(null); break;
      case 'edit-account': accountForm(byId(id)); break;
      case 'del-account':
        if (of('tx').some((t) => t.accountId === id)) return toast('Akun sudah dipakai transaksi, tidak bisa dihapus');
        if (confirm('Hapus akun ini?')) { await del(id); closeSheet(); render(); } break;
      case 'save-biz': await save('config', Object.assign({}, cfg(), { id: 'config', businessName: $('#sBiz').value.trim() || 'Widemp Atelier' })); render(); toast('Tersimpan'); break;
      case 'save-cats': {
        const split = (s) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
        await save('config', Object.assign({}, cfg(), { id: 'config', cats: { in: split($('#cIn').value), out: split($('#cOut').value) } })); toast('Kategori tersimpan'); break;
      }
      case 'new-invoice': e.stopPropagation(); if (window.CostFee && el.dataset.term && !window.CostFee.guardInvoice(el.dataset.term)) break; invoiceForm(null, { termId: el.dataset.term, projectId: el.dataset.project }); break;
      case 'new-receipt': e.stopPropagation(); receiptForm(null, el.dataset.tx ? byId(el.dataset.tx) : null); break;
      case 'view-doc': e.stopPropagation(); docView(byId(id)); break;
      case 'edit-doc': { const r = byId(id); r.type === 'invoice' ? invoiceForm(r) : receiptForm(r); break; }
      case 'del-doc': if (confirm('Hapus dokumen ini?')) { await del(id); closeSheet(); render(); toast('Dihapus'); } break;
      case 'pdf-dl': case 'pdf-share': case 'pdf-drive': pdfAction(a, byId(id), el); break;
      case 'add-item': $('#items').insertAdjacentHTML('beforeend', itemRow({ qty: 1 })); updInvTotal(); break;
      case 'rm-item': el.closest('.itemrow').remove(); updInvTotal(); break;
      case 'doc-kind': ui.docKind = el.dataset.k; render(); break;
      case 'save-docset': {
        const v = (i) => $(i).value.trim();
        await save('config', Object.assign({}, R.get('config') || {}, { id: 'config', city: v('#bCity'), phone: v('#bPhone'), email: v('#bEmail'), tagline: v('#bTag'), bank: v('#bBank'), accName: v('#bAccName'), accNo: v('#bAccNo'), payDays: Number(v('#bDays')) || 0, invPrefix: v('#bInvP') || 'INV', kwPrefix: v('#bKwP') || 'KWC', invNotes: $('#bNotes').value.trim() }));
        render(); toast('Tersimpan'); break;
      }
      case 'daily': dailyForm({ projectId: el.dataset.project, kind: el.dataset.kind }); break;
      case 'add-dayrow': { const rows = $('#dayRows'), last = rows.lastElementChild; rows.insertAdjacentHTML('beforeend', dayRow(last ? { kind: last.querySelector('[name=d_kind]').value, projectId: last.querySelector('[name=d_proj]').value } : {})); refreshDayRow(rows.lastElementChild); rows.lastElementChild.querySelector('[name=d_amt]').focus(); break; }
      case 'rm-dayrow': if (sheet.querySelectorAll('.dayrow').length > 1) { el.closest('.dayrow').remove(); updDayTotal(); } break;
      case 'report': reportSheet('one', id); break;
      case 'report-all': reportSheet('all'); break;
      case 'cash-report': cashReportSheet(); break;
      case 'rep-dl': case 'rep-print': case 'rep-share': case 'rep-drive': reportAction(a, el); break;
      case 'logo-del': { const c = Object.assign({}, R.get('config') || {}, { id: 'config' }); delete c.logo; await save('config', c); render(); toast('Logo bawaan dipakai lagi'); break; }
      case 'new-liab': liabForm(null); break;
      case 'edit-liab': liabForm(byId(id)); break;
      case 'del-liab': if (of('tx').some((t) => t.liabilityId === id) && !confirm('Kewajiban ini punya pembayaran tercatat. Pembayarannya tetap ada sebagai pengeluaran. Hapus?')) return; if (confirm('Hapus kewajiban ini?')) { await del(id); closeSheet(); render(); } break;
      case 'pay-liab': { const l = byId(id), sm = C.liabilitySummary(l, of('tx'), C.monthKey(C.isoDate())); txForm(null, { kind: 'out', liabilityId: l.id, category: l.category, amount: Math.min(l.monthly || sm.remaining, sm.remaining) }); break; }
      case 'gaji-seg': ui.gajiSeg = el.dataset.k; render(); break;
      case 'emp-new': empForm(); break;
      case 'emp-edit': empForm(byId(id)); break;
      case 'emp-del': if (confirm('Hapus karyawan ini? Riwayat gajinya tetap ada.')) { await del(id); closeSheet(); render(); } break;
      case 'sal-new': salForm(null, id); break;
      case 'sal-edit': salForm(byId(id)); break;
      case 'sal-del': { const x = byId(id); if (confirm('Hapus penggajian ini? Pengeluaran di Kas ikut terhapus.')) { if (x.txId && byId(x.txId)) await del(x.txId); await del(id); closeSheet(); render(); toast('Dihapus'); } break; }
      case 'sal-pdf': salPdf(byId(id), el); break;
      case 'drill': finDrill(el.dataset.k); break;
      case 'k-nav': kNav(el.dataset.k); break;
      case 'k-navc': closeSheet(); kNav(el.dataset.k); break;
      case 'k-export': e.stopPropagation(); exportMenu(el); break;
      case 'k-csv': exportCsv(); break;
      case 'k-eye': e.stopPropagation(); try { localStorage.setItem('wk_hide', hideAmt() ? '0' : '1'); } catch (err) { /* abaikan */ } render(); break;
      case 'k-flow': ui.flowMode = el.dataset.k; render(); break;
      case 'k-flowbig': { const r = rangeOf(ui.period).cur; openSheet(`<div class="sbody kbig"><div style="display:flex;gap:8px;align-items:center">${head('Arus kas · ' + esc(r.label))}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div>${(ui.flowMode || 'arus') === 'proj' ? projFlowSVG(r) : flowSVG(window._kflow || [], ui.flowMode || 'arus')}</div>`, true); bindFlowChart(sheet.querySelector('.kflow')); break; }
      case 'k-payliab': { const d = dueList().filter((x) => x.kind === 'liab'); if (d.length === 1) { const l = byId(d[0].id), sm = C.liabilitySummary(l, of('tx'), C.monthKey(C.isoDate())); txForm(null, { kind: 'out', liabilityId: l.id, category: l.category, amount: Math.min(l.monthly || sm.remaining, sm.remaining) }); } else kNav('hutang'); break; }
      case 'k-pmenu': e.stopPropagation(); projMenu(id, el); break;
      case 'k-rab': ui.tab = 'quote'; ui.pid = null; render(); toast('Pilih RAB proyek di menu Penawaran & RAB'); break;
      case 'k-archive': { const p = byId(id); if (p.status === 'selesai') { await save('project', Object.assign({}, p, { status: 'aktif' })); toast('Proyek diaktifkan lagi'); } else if (confirm('Arsipkan proyek "' + p.name + '"? Statusnya menjadi Selesai.')) { await save('project', Object.assign({}, p, { status: 'selesai' })); toast('Proyek diarsipkan'); } render(); break; }
      case 'k-search': searchSheet(); break;
      case 'k-bell': notifSheet(); break;
      case 'k-fab': {
        const m = el.parentElement.querySelector('.kfab-m'); m.querySelectorAll('.kfab-ctx').forEach((b) => b.remove());
        // tombol + milik halaman (RAB baru, Tambah item, Harga baru, dll.) ditaruh paling atas
        [...view.querySelectorAll('.fab[data-act]')].reverse().forEach((b) => { const n = document.createElement('button'); n.className = 'kfab-ctx'; Object.keys(b.dataset).forEach((k) => { n.dataset[k] = b.dataset[k]; }); n.innerHTML = '<span>＋</span>' + esc(b.getAttribute('aria-label') || 'Tambah'); m.prepend(n); });
        el.parentElement.classList.toggle('open'); break;
      }
      case 'go-pajak': ui.tab = 'pajak'; ui.pid = null; render(); window.scrollTo(0, 0); break;
      case 'tax-set': taxSetForm(); break;
      case 'tax-proj': taxProjForm(byId(id)); break;
      case 'tax-pay': taxPayForm(el.dataset.k, Number(el.dataset.amt) || 0); break;
      case 'drive-connect': driveConnect(); break;
      case 'drive-off': DS.disconnect(); render(); toast('Terputus dari Drive (data lokal tetap ada)'); break;
      case 'export': exportJson(); break;
      default: if (window.WidempAIKeu && a.startsWith('ai-')) await window.WidempAIKeu.click(a, el, e); else if (window.CostFee && a.startsWith('cf-')) await window.CostFee.click(a, el, e); else if (window.Studio) await window.Studio.click(a, el, e);
    }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.classList.contains('money')) t.value = fmtMoneyInput(t.value);
    if (t.matches('.termrow [name=percent]')) updTermSum();
    if (t.closest('form[data-form=invoice],form[data-form=addendum]')) updInvTotal();
    if (t.closest('form[data-form=daily]')) updDayTotal();
    if (t.classList.contains('sal-n') && t.form) salRefresh(t.form);
    if (window.Studio) window.Studio.input(e);
    if (window.CostFee) window.CostFee.input(e);
    if (t.id === 'fQ') { ui.q = t.value; clearTimeout(render._t); render._t = setTimeout(() => { render(); const q = $('#fQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (window.Studio && window.Studio.change(e)) return;
    if (window.CostFee && window.CostFee.change(e)) return;
    if (e.target.form && e.target.form.dataset.form === 'invoice' && !e.target.form.dataset.id && (e.target.name === 'termId' || e.target.name === 'xterm')) {
      const f = e.target.form; if (e.target.name === 'termId') $('#invMulti').innerHTML = invMultiHtml({ projectId: f.projectId.value, termId: f.termId.value }); if (f.termId.value) invTermItems(f); return; }
    if (e.target.name === 'kind' && e.target.form && e.target.form.dataset.form === 'addendum') { const k = e.target.value === 'kurang'; e.target.form.querySelectorAll('.add-t').forEach((x) => { x.hidden = k; }); e.target.form.querySelectorAll('.add-k').forEach((x) => { x.hidden = !k; }); const mk = e.target.form.querySelector('[name=mkInv]'); if (mk) mk.closest('label').hidden = k; return; }
    if (t.id === 'fPeriod') { ui.period = t.value; try { localStorage.setItem('wk_period', t.value); } catch (err) { /* abaikan */ } render(); }
    else if (t.classList && t.classList.contains('sal-n') && t.form) salRefresh(t.form);
    else if (t.id === 'salEmp' && t.form && !t.form.dataset.id) { const e = byId(t.value); if (e) { t.form.base.value = fmtMoneyInput(e.base || 0); t.form.allow.value = fmtMoneyInput(e.allow || 0); salRefresh(t.form); } }
    else if (t.id === 'fTaxYear') { ui.taxYear = t.value; render(); }
    else if (t.id === 'fMonth') { ui.month = t.value; render(); }
    else if (t.id === 'fKind') { ui.kind = t.value; render(); }
    else if (t.id === 'fProj') { ui.proj = t.value; render(); }
    else if (t.id === 'fAcc') { ui.acc = t.value; render(); }
    else if (t.id === 'fLogo' && t.files[0]) {
      makeLogo(t.files[0]).then((logo) => save('config', Object.assign({}, R.get('config') || {}, { id: 'config', logo })))
        .then(() => { render(); toast('Logo tersimpan, dipakai di semua PDF'); }).catch((err) => toast('Logo gagal: ' + err.message));
    }
    else if (t.closest && t.closest('#cashRep')) updCashPrev();
    else if (t.matches && t.matches('.dayrow [name=d_cat]')) t.dataset.touched = '1';
    else if (t.matches && t.matches('.dayrow [name=d_kind], .dayrow [name=d_proj]')) refreshDayRow(t.closest('.dayrow'));
    else if (t.id === 'fImport') importJson(t.files[0]);
    else if (t.id === 'fXl') { xlImport(t.files[0]); t.value = ''; }
    else if (t.id === 'tPreset' && t.value !== '') {
      const pcts = C.PRESETS[Number(t.value)].percents, labels = C.makeTermLabels(pcts), box = $('#tRows');
      const used = [...box.querySelectorAll('.termrow')].some((r) => r.dataset.tid && C.paidFor(of('tx'), r.dataset.tid) > 0);
      if (used) { toast('Sudah ada pembayaran; ubah persen manual saja'); t.value = ''; return; }
      box.innerHTML = pcts.map((p, i) => termRow({ label: labels[i], percent: p })).join(''); updTermSum();
    } else if (t.name === 'projectId' && t.form && t.form.dataset.form === 'invoice') { invFillProject(t.form); }
    else if (t.name === 'projectId' && t.form && t.form.dataset.form === 'receipt') { const p = byId(t.value); if (p) { t.form.from.value = clientLine(p); t.form.projectLabel.value = p.name; } }
    else if (t.name === 'projectId' && t.form) { t.form.dataset.term = ''; refreshTx(t.form); }
    else if (t.name === 'liabilityId' && t.form) { const l = byId(t.value); if (l) { t.form.dataset.cat = l.category || ''; refreshTx(t.form); if (!C.parseNum(t.form.amount.value) && l.monthly) t.form.amount.value = fmtMoneyInput(l.monthly); } }
  });
  window.addEventListener('popstate', (e) => { const st = e.state || {}; ui.pid = st.pid || null; ui.qid = st.qid || null; ui.rid = st.rid || null; closeSheet(); render(); });

  /* ---------------- Invoice & kwitansi ---------------- */
  const termInvoice = (termId) => of('invoice').find((i) => i.termId === termId || (i.termIds || []).includes(termId));
  const txReceipt = (txId) => of('receipt').find((r) => r.txId === txId);
  const clientLine = (p) => (p.client || '') + (p.attn ? ` (${p.attn.replace(/\s*\(.*\)$/, '')})` : '');
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + (Number(n) || 0)); return C.isoDate(d); };
  const PDFF = { rp: C.fmtRp, num: C.fmtNum, terbilang: C.terbilang, tanggal: C.tanggalPanjang, invoiceTotals: C.invoiceTotals };

  function vDocs() {
    const k = ui.docKind;
    const list = of(k).sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.seq || 0) - (a.seq || 0));
    return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> Invoice &amp; Kwitansi</div><h2>Invoice &amp; kwitansi</h2>
    ${list.length ? `<div class="actions" style="margin-top:0"><button class="btn sm" data-act="zip-docs" data-k="${k}">⤓ Unduh semua ${k === 'invoice' ? 'invoice' : 'kwitansi'} (${list.length} PDF, ZIP)</button></div>` : ''}
    <div class="seg" style="margin-bottom:12px"><button data-act="doc-kind" data-k="invoice" class="${k === 'invoice' ? 'on in' : ''}">Invoice</button><button data-act="doc-kind" data-k="receipt" class="${k === 'receipt' ? 'on in' : ''}">Kwitansi</button></div>
    <div class="card">${list.length ? list.map((d) => {
      const amt = d.type === 'invoice' ? C.invoiceTotals(d).total : d.amount;
      const who = d.type === 'invoice' ? d.billTo : d.from;
      return `<div class="row click" data-act="view-doc" data-id="${d.id}"><div class="grow"><div class="t">${esc(d.number)}</div>
        <div class="s">${fmtDate(d.date)} · ${esc(who || '-')}${d.projectLabel ? ' · ' + esc(d.projectLabel) : ''}</div></div><div class="amt">${rp(amt)}</div></div>`;
    }).join('') : `<div class="empty">Belum ada ${k === 'invoice' ? 'invoice' : 'kwitansi'}.<br>${k === 'invoice' ? 'Buat dari halaman proyek (per termin) atau ketuk +.' : 'Buat saat mencatat pembayaran, atau ketuk +.'}</div>`}</div>
    <button class="fab" data-act="${k === 'invoice' ? 'new-invoice' : 'new-receipt'}" aria-label="Dokumen baru">+</button>`;
  }

  // sembunyikan tombol + mengambang saat mengetik supaya tidak menutupi kolom di sisi kanan
  document.addEventListener('focusin', (e) => { if (e.target.matches && e.target.matches('input,textarea,select,[contenteditable]')) { clearTimeout(window.__kbT); document.body.classList.add('typing'); } });
  document.addEventListener('focusout', () => { clearTimeout(window.__kbT); window.__kbT = setTimeout(() => { const a = document.activeElement; if (!a || !a.matches || !a.matches('input,textarea,select,[contenteditable]')) document.body.classList.remove('typing'); }, 250); });
  function itemRow(it = {}) {
    return `<div class="itemrow card" style="padding:10px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:8px"><label style="margin:0;flex:1">Uraian</label><button class="btn sm danger" type="button" data-act="rm-item" aria-label="Hapus item" style="padding:4px 10px">✕ Hapus</button></div><input name="i_desc" value="${esc(it.desc || '')}" placeholder="mis. Design Arsitektural / DED / RAB (m²)">
      <label>Rincian (satu per baris, opsional)</label><textarea name="i_det" rows="2" placeholder="Modeling 2D&#10;Modeling 3D">${esc(it.details || '')}</textarea>
      <div class="irow-g">
        <div><label>Qty</label><input name="i_qty" inputmode="decimal" value="${esc(it.qty != null ? C.fmtNum(it.qty) : '1')}"></div>
        <div><label>Satuan</label><input name="i_unit" value="${esc(it.unit || '')}" placeholder="m²"></div>
        <div class="irow-p"><label>Harga satuan (Rp)</label><input name="i_price" class="money" inputmode="numeric" value="${fmtMoneyInput(it.price)}"></div></div></div>`;
  }
  function readItems(f) {
    return [...f.querySelectorAll('.itemrow')].map((r) => ({
      desc: r.querySelector('[name=i_desc]').value.trim(), details: r.querySelector('[name=i_det]').value.trim(),
      qty: C.parseDec(r.querySelector('[name=i_qty]').value), unit: r.querySelector('[name=i_unit]').value.trim(), price: C.parseNum(r.querySelector('[name=i_price]').value),
    })).filter((i) => i.desc || i.price);
  }
  function updInvTotal() {
    const fa = sheet.querySelector('form[data-form=addendum]'), ea = $('#addTotal');
    if (fa && ea) { const t = readItems(fa).reduce((x, i) => x + Math.round((Number(i.qty) || 0) * (Number(i.price) || 0)), 0); ea.textContent = 'Total addendum ' + rp(t); return; }
    const f = sheet.querySelector('form[data-form=invoice]'); const el = $('#invTotal'); if (!f || !el) return;
    const t = C.invoiceTotals({ items: readItems(f), discount: C.parseNum(f.discount.value), taxPct: C.parseDec(f.taxPct.value) });
    el.textContent = 'Total ' + rp(t.total);
  }

  function invoiceForm(inv, pre = {}) {
    const c = cfg(), today = C.isoDate();
    let d = inv;
    if (!d) {
      const term = pre.termId ? byId(pre.termId) : null;
      const p = byId((term && term.projectId) || pre.projectId) || null;
      d = { date: today, dueDate: c.payDays ? addDays(today, c.payDays) : '', projectId: p ? p.id : '', termId: term ? term.id : '', notes: c.invNotes, discount: 0, taxPct: 0, items: [] };
      if (p) Object.assign(d, { billTo: p.client || '', attn: p.attn || '', address: p.address || '', projectLabel: p.name });
      if (term) {
        const s = C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), of('tx')).sched.find((t) => t.id === term.id);
        d.items = [{ desc: term.fixed != null && term.fixed !== '' ? `${term.label} – ${p.name}` : `${term.label} (${C.fmtNum(term.percent)}%) – ${p.name}`, details: term.addendumId ? `Pekerjaan tambah sesuai addendum${term.note ? ' ' + term.note : ''}` : `Nilai kontrak ${rp(C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), []).contract)}`, qty: 1, price: s ? s.remaining || s.amount : 0 }];
        const ad = term && term.addendumId && (p.addenda || []).find((x) => x.id === term.addendumId);
        if (ad && (ad.items || []).length) d.items = ad.items.map((i) => ({ desc: i.desc, details: i.details, qty: i.qty, unit: i.unit, price: i.price }));
      } else if (p) d.items = [{ desc: p.name, qty: 1, price: p.contract }];
      else d.items = [{ qty: 1 }];
    }
    const seq = inv ? inv.seq : C.nextSeq(of('invoice'), d.date);
    const number = inv ? inv.number : C.docNumber(c.invPrefix, seq, d.date);
    const projects = of('project');
    const terms = d.projectId ? C.scheduleAmounts(byId(d.projectId), of('term').filter((t) => t.projectId === d.projectId)) : [];
    openSheet(`<form data-form="invoice" data-id="${inv ? inv.id : ''}" data-seq="${seq}">${head(inv ? 'Ubah invoice' : 'Invoice baru')}
      <label>Nomor invoice</label><input name="number" required value="${esc(number)}">
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${esc(d.date)}"></div><div><label>Jatuh tempo</label><input type="date" name="dueDate" value="${esc(d.dueDate || '')}"></div></div>
      <label>Proyek</label><select name="projectId"><option value="">— tanpa proyek —</option>${projects.map((p) => opt(p.id, p.name, p.id === d.projectId)).join('')}</select>
      <label>Untuk termin</label><select name="termId"><option value="">— tidak terkait termin —</option>${terms.map((t) => opt(t.id, `${t.label} (${t.percent}%)`, t.id === d.termId)).join('')}</select>
      <div id="invMulti">${invMultiHtml(d)}</div>
      <label>Ditagihkan kepada (Bill to)</label><input name="billTo" required value="${esc(d.billTo || '')}">
      <label>Kontak / PIC</label><input name="attn" value="${esc(d.attn || '')}">
      <label>Alamat</label><input name="address" value="${esc(d.address || '')}">
      <label>Nama proyek di invoice</label><input name="projectLabel" value="${esc(d.projectLabel || '')}">
      <h3 style="margin-top:16px;font-size:15px">Item</h3><div id="items">${d.items.map(itemRow).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="add-item">+ Item</button></div>
      <div class="cols"><div><label>Diskon (Rp)</label><input name="discount" class="money" inputmode="numeric" value="${fmtMoneyInput(d.discount)}"></div><div><label>Pajak (%)</label><input name="taxPct" inputmode="decimal" value="${esc(d.taxPct ? C.fmtNum(d.taxPct) : '')}" placeholder="0"></div></div>
      <div class="stat" style="margin-top:10px"><div class="v" id="invTotal"></div></div>
      <label>Catatan</label><textarea name="notes" rows="3">${esc(d.notes || '')}</textarea>
      ${foot()}</form>`);
    updInvTotal();
  }
  // tagih beberapa termin sekaligus dalam satu invoice
  function invMultiHtml(d) {
    if (!d.projectId || !d.termId) return '';
    const p = byId(d.projectId); if (!p || p.model === 'costfee') return '';
    const sched = C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), of('tx')).sched, sel = new Set(d.termIds && d.termIds.length ? d.termIds : [d.termId]);
    const opts = sched.filter((t) => t.id !== d.termId && t.remaining > 0 && (!termInvoice(t.id) || sel.has(t.id)));
    return opts.length ? `<div class="card" style="padding:10px;margin-top:8px"><div class="s muted" style="margin-bottom:4px">Tagih sekaligus termin lain dalam invoice ini:</div>${opts.map((t) => `<label class="chk" style="margin-top:4px"><input type="checkbox" name="xterm" value="${t.id}" ${sel.has(t.id) ? 'checked' : ''}> ${esc(t.label)}${t.fixed != null && t.fixed !== '' ? '' : ' (' + C.fmtNum(t.percent) + '%)'} · ${rp(t.remaining)}</label>`).join('')}</div>` : '';
  }
  function invTermItems(f) {
    const p = byId(f.projectId.value); if (!p) return;
    const ids = [f.termId.value].concat([...f.querySelectorAll('[name=xterm]:checked')].map((x) => x.value)).filter(Boolean);
    const sched = C.projectSummary(p, of('term').filter((t) => t.projectId === p.id), of('tx')).sched;
    const items = ids.map((id) => { const t = sched.find((x) => x.id === id); if (!t) return null; const ad = t.addendumId && (p.addenda || []).find((x) => x.id === t.addendumId);
      if (ad && (ad.items || []).length) return ad.items.map((i) => ({ desc: i.desc, details: i.details, qty: i.qty, unit: i.unit, price: i.price }));
      return [{ desc: t.fixed != null && t.fixed !== '' ? `${t.label} – ${p.name}` : `${t.label} (${C.fmtNum(t.percent)}%) – ${p.name}`, qty: 1, unit: 'ls', price: t.remaining || t.amount }]; }).filter(Boolean).flat();
    if (items.length) { $('#items').innerHTML = items.map(itemRow).join(''); updInvTotal(); }
  }
  function invFillProject(f) {
    const p = byId(f.projectId.value);
    const terms = p ? C.scheduleAmounts(p, of('term').filter((t) => t.projectId === p.id)) : [];
    const mm = $('#invMulti'); if (mm) mm.innerHTML = '';
    f.termId.innerHTML = '<option value="">— tidak terkait termin —</option>' + terms.map((t) => opt(t.id, `${t.label} (${t.percent}%)`)).join('');
    if (p) { f.billTo.value = p.client || ''; f.attn.value = p.attn || ''; f.address.value = p.address || ''; f.projectLabel.value = p.name; }
  }
  async function submitInvoice(f, d, id) {
    const items = readItems(f);
    if (!items.length) { toast('Isi minimal satu item'); return null; }
    const old = id ? byId(id) : null;
    const dup = of('invoice').find((x) => x.number === d.number.trim() && x.id !== id);
    if (dup && !confirm(`Nomor ${d.number} sudah dipakai. Tetap simpan?`)) return null;
    const rec = await save('invoice', Object.assign({}, old, {
      id, number: d.number.trim(), seq: old ? old.seq : Number(f.dataset.seq) || 1, date: d.date, dueDate: d.dueDate, projectId: d.projectId, termId: d.projectId ? d.termId : '',
      termIds: d.projectId && d.termId ? [d.termId].concat([...f.querySelectorAll('[name=xterm]:checked')].map((x) => x.value)) : [],
      billTo: d.billTo.trim(), attn: d.attn.trim(), address: d.address.trim(), projectLabel: d.projectLabel.trim(),
      items, discount: C.parseNum(d.discount), taxPct: C.parseDec(d.taxPct), notes: d.notes.trim(),
    }));
    for (const tid of (rec.termIds && rec.termIds.length ? rec.termIds : [rec.termId]).filter(Boolean)) {
      const t = byId(tid);
      if (t) await save('term', Object.assign({}, t, { billed: true, billedDate: t.billedDate || rec.date, dueDate: rec.dueDate || t.dueDate }));
    }
    return rec;
  }

  function receiptForm(r, tx) {
    const c = cfg();
    let d = r;
    if (!d) {
      d = { date: C.isoDate(), method: 'Transfer' };
      if (tx) {
        const p = byId(tx.projectId), t = byId(tx.termId), acc = byId(tx.accountId);
        Object.assign(d, { date: tx.date, amount: tx.amount, txId: tx.id, projectId: tx.projectId || '', desc: t ? t.label : tx.category, method: acc && /tunai|cash/i.test(acc.name) ? 'Tunai' : 'Transfer' });
        if (p) Object.assign(d, { from: clientLine(p), projectLabel: p.name });
      }
    }
    const seq = r ? r.seq : C.nextSeq(of('receipt'), d.date);
    const number = r ? r.number : C.docNumber(c.kwPrefix, seq, d.date);
    openSheet(`<form data-form="receipt" data-id="${r ? r.id : ''}" data-seq="${seq}" data-tx="${esc(d.txId || '')}">${head(r ? 'Ubah kwitansi' : 'Kwitansi baru')}
      <label>Nomor kwitansi</label><input name="number" required value="${esc(number)}">
      <label>Tanggal</label><input type="date" name="date" required value="${esc(d.date)}">
      <label>Proyek</label><select name="projectId"><option value="">— tanpa proyek —</option>${of('project').map((p) => opt(p.id, p.name, p.id === d.projectId)).join('')}</select>
      <label>Telah diterima dari</label><input name="from" required value="${esc(d.from || '')}">
      <label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${fmtMoneyInput(d.amount)}">
      <label>Proyek (tertulis di kwitansi)</label><input name="projectLabel" value="${esc(d.projectLabel || '')}">
      <label>Uraian pembayaran</label><input name="desc" value="${esc(d.desc || '')}" placeholder="mis. Termin 1">
      <label>Metode pembayaran</label><select name="method">${['Transfer', 'Tunai', 'QRIS', 'Cek / Giro'].map((m) => opt(m, m, m === d.method)).join('')}</select>
      ${d.txId ? '' : '<div class="note">Kwitansi ini tidak mencatat kas. Untuk mencatat uang masuk, gunakan “Catat pembayaran” di proyek.</div>'}
      ${foot()}</form>`);
  }
  async function submitReceipt(d, id) {
    const amount = C.parseNum(d.amount); if (!amount) { toast('Jumlah belum diisi'); return null; }
    const old = id ? byId(id) : null, f = sheet.querySelector('form');
    const dup = of('receipt').find((x) => x.number === d.number.trim() && x.id !== id);
    if (dup && !confirm(`Nomor ${d.number} sudah dipakai. Tetap simpan?`)) return null;
    return save('receipt', Object.assign({}, old, {
      id, number: d.number.trim(), seq: old ? old.seq : Number(f.dataset.seq) || 1, date: d.date, projectId: d.projectId, txId: (old && old.txId) || f.dataset.tx || '',
      from: d.from.trim(), amount, projectLabel: d.projectLabel.trim(), desc: d.desc.trim(), method: d.method,
    }));
  }

  function docView(r) {
    if (!r) return;
    const inv = r.type === 'invoice', amt = inv ? C.invoiceTotals(r).total : r.amount;
    const canShare = !!(navigator.canShare && navigator.share);
    openSheet(`<form data-form="view">${head(esc(r.number))}
      <div class="muted s">${inv ? 'Invoice' : 'Kwitansi'} · ${fmtDate(r.date)}</div>
      <div class="card" style="margin-top:10px">
        <div class="row"><div class="grow s">${inv ? 'Ditagihkan kepada' : 'Diterima dari'}</div><div class="t">${esc(inv ? r.billTo : r.from)}</div></div>
        ${r.projectLabel ? `<div class="row"><div class="grow s">Proyek</div><div>${esc(r.projectLabel)}</div></div>` : ''}
        ${inv && r.dueDate ? `<div class="row"><div class="grow s">Jatuh tempo</div><div>${fmtDate(r.dueDate)}</div></div>` : ''}
        <div class="row"><div class="grow s">${inv ? 'Total' : 'Jumlah'}</div><div class="amt">${rp(amt)}</div></div>
        <div class="s muted" style="padding-top:6px;font-style:italic">${esc(C.terbilang(amt))}</div></div>
      <div class="actions">
        <button class="btn primary" type="button" data-act="pdf-dl" data-id="${r.id}">Unduh PDF</button>
        <button class="btn" type="button" data-act="ai-wa-doc" data-id="${r.id}">💬 Kirim WA</button>
        ${canShare ? `<button class="btn" type="button" data-act="pdf-share" data-id="${r.id}">Bagikan</button>` : ''}
        ${DS.isConnected() ? `<button class="btn" type="button" data-act="pdf-drive" data-id="${r.id}">Simpan ke Drive</button>` : ''}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="edit-doc" data-id="${r.id}">Ubah</button><button class="btn sm danger" type="button" data-act="del-doc" data-id="${r.id}">Hapus</button><button class="btn sm" type="button" data-act="close">Tutup</button></div>
      ${r.driveSaved ? `<div class="s muted">Tersimpan di Drive: ${new Date(r.driveSaved).toLocaleString('id-ID')}</div>` : ''}</form>`);
  }
  /* ---------- Laporan PDF ---------- */
  const termStatus = (t, today) => (t.remaining <= 0 && t.amount > 0 ? 'Lunas' : t.billed ? (t.dueDate && t.dueDate < today ? 'Terlambat' : 'Ditagih') : 'Belum ditagih');
  function reportData(p) {
    const terms = of('term').filter((t) => t.projectId === p.id), txsAll = of('tx'), today = C.isoDate();
    const summary = C.projectSummary(p, terms, txsAll);
    const txs = txsAll.filter((t) => t.projectId === p.id).sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => Object.assign({}, t, { termLabel: t.termId && byId(t.termId) ? byId(t.termId).label : '' }));
    const cat = new Map(); txs.filter((t) => t.kind === 'out').forEach((t) => cat.set(t.category || 'Lainnya', (cat.get(t.category || 'Lainnya') || 0) + t.amount));
    const docs = of('invoice').filter((x) => x.projectId === p.id).map((x) => ({ kind: 'Invoice', number: x.number, date: x.date, desc: x.termId && byId(x.termId) ? byId(x.termId).label : '', amount: C.invoiceTotals(x).total }))
      .concat(of('receipt').filter((x) => x.projectId === p.id).map((x) => ({ kind: 'Kwitansi', number: x.number, date: x.date, desc: x.desc, amount: x.amount })))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return { project: p, summary, terms: summary.sched.map((t) => Object.assign({}, t, { status: termStatus(t, today) })), txs, docs, catTotals: [...cat].sort((a, b) => b[1] - a[1]), printedAt: today };
  }
  function allReport() {
    const terms = of('term'), txs = of('tx');
    const rows = of('project').filter((p) => p.status !== 'batal').sort((a, b) => (STORD[a.status] ?? 9) - (STORD[b.status] ?? 9) || a.name.localeCompare(b.name))
      .map((p) => ({ project: p, summary: C.projectSummary(p, terms.filter((t) => t.projectId === p.id), txs) }));
    const tot = { contract: 0, received: 0, remaining: 0, expense: 0, profit: 0 };
    rows.forEach(({ summary: s }) => { for (const k in tot) tot[k] += s[k]; });
    return { rows, tot };
  }
  /* periode laporan kas: minggu (Senin–Minggu) atau bulan */
  function periodOf(kind, from, to) {
    const t = new Date(C.isoDate() + 'T00:00:00'), iso = C.isoDate;
    const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    if (kind === 'w0') return { start: iso(mon), end: iso(addD(mon, 6)), label: 'Minggu ini' };
    if (kind === 'w1') { const m = addD(mon, -7); return { start: iso(m), end: iso(addD(m, 6)), label: 'Minggu lalu' }; }
    if (kind === 'm0') { const a = new Date(t.getFullYear(), t.getMonth(), 1), b = new Date(t.getFullYear(), t.getMonth() + 1, 0); return { start: iso(a), end: iso(b), label: C.BULAN_PANJANG[a.getMonth()] + ' ' + a.getFullYear() }; }
    if (kind === 'm1') { const a = new Date(t.getFullYear(), t.getMonth() - 1, 1), b = new Date(t.getFullYear(), t.getMonth(), 0); return { start: iso(a), end: iso(b), label: C.BULAN_PANJANG[a.getMonth()] + ' ' + a.getFullYear() }; }
    if (kind === 'mm' && from) { const [y, m] = from.split('-').map(Number); const a = new Date(y, m - 1, 1), b = new Date(y, m, 0); return { start: iso(a), end: iso(b), label: C.BULAN_PANJANG[m - 1] + ' ' + y }; }
    if (kind === 'cr' && from && to) return from <= to ? { start: from, end: to, label: 'Periode pilihan' } : { start: to, end: from, label: 'Periode pilihan' };
    return null;
  }
  function cashData(r) {
    const accAll = of('account'), all = of('tx'), acc = r.accountId ? byId(r.accountId) : null;
    // satu akun: hitung akun itu saja (termasuk bila bertanda pribadi/arsip)
    const accounts = acc ? [Object.assign({}, acc, { scope: 'usaha' })] : accAll;
    const prevDay = (() => { const x = new Date(r.start + 'T00:00:00'); x.setDate(x.getDate() - 1); return C.isoDate(x); })();
    const byAccount = acc ? [] : accAll.filter((a) => (a.scope || 'usaha') === 'usaha').map((a) => {
      const one = [Object.assign({}, a)], tx = all.filter((t) => t.accountId === a.id && t.date >= r.start && t.date <= r.end);
      return { name: a.name, opening: C.balanceAt(one, all, prevDay), in: tx.filter((t) => t.kind === 'in').reduce((x, t) => x + t.amount, 0), out: tx.filter((t) => t.kind === 'out').reduce((x, t) => x + t.amount, 0), closing: C.balanceAt(one, all, r.end) };
    });
    const txs = C.usahaTxs(accounts, all).filter((t) => t.date >= r.start && t.date <= r.end)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0))
      .map((t) => Object.assign({}, t, { projectName: projName(t.projectId), accName: (byId(t.accountId) || {}).name || '' }));
    const group = (kind) => { const m = new Map(); txs.filter((t) => t.kind === kind).forEach((t) => m.set(t.category || 'Lainnya', (m.get(t.category || 'Lainnya') || 0) + t.amount)); return [...m].sort((a, b) => b[1] - a[1]); };
    const pm = new Map();
    txs.forEach((t) => { const k = t.projectName || 'Kantor / umum'; const v = pm.get(k) || { name: k, in: 0, out: 0 }; v[t.kind] += t.amount; pm.set(k, v); });
    return Object.assign({}, r, { opening: C.balanceAt(accounts, all, prevDay), closing: C.balanceAt(accounts, all, r.end), txs, catIn: group('in'), catOut: group('out'),
      byProject: [...pm.values()].sort((a, b) => (b.in + b.out) - (a.in + a.out)), byAccount, accountName: acc ? acc.name : '', printedAt: C.isoDate() });
  }
  function cashReportSheet() {
    const canShare = !!(navigator.canShare && navigator.share);
    const btns = ['rep-dl:Unduh PDF:primary', 'rep-print:Buka / cetak:'].concat(canShare ? ['rep-share:Bagikan:'] : []).concat(DS.isConnected() ? ['rep-drive:Simpan ke Drive:'] : []);
    openSheet(`<form data-form="view" id="cashRep">${head('Laporan kas')}
      <div class="muted s">Pemasukan dan pengeluaran usaha dalam satu periode: saldo awal–akhir, per kategori, per proyek, dan rincian transaksi.</div>
      <label>Akun kas</label><select name="acc" id="cashAcc"><option value="">Semua akun usaha</option>${of('account').map((a) => opt(a.id, a.name + (a.scope === 'pribadi' ? ' (pribadi)' : a.scope === 'arsip' ? ' (arsip)' : ''), a.id === ui.cashAcc)).join('')}</select>
      <label>Periode</label><select name="per" id="cashPer">${[['w0', 'Minggu ini'], ['w1', 'Minggu lalu'], ['m0', 'Bulan ini'], ['m1', 'Bulan lalu'], ['mm', 'Pilih bulan…'], ['cr', 'Pilih tanggal…']].map(([k, l]) => opt(k, l, k === (ui.cashPer || 'm0'))).join('')}</select>
      <div id="cashMonth" hidden><label>Bulan</label><input type="month" name="month" value="${C.monthKey(C.isoDate())}"></div>
      <div id="cashRange" class="cols" hidden><div><label>Dari</label><input type="date" name="from" value="${C.isoDate()}"></div><div><label>Sampai</label><input type="date" name="to" value="${C.isoDate()}"></div></div>
      <div class="s" id="cashPrev" style="margin-top:8px"></div>
      <div class="actions" style="margin-top:14px">${btns.map((b) => { const [a, l, c] = b.split(':'); return `<button class="btn ${c}" type="button" data-act="${a}" data-kind="cash">${l}</button>`; }).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="close">Tutup</button></div></form>`);
    updCashPrev();
  }
  function cashRange() {
    const f = $('#cashRep'); if (!f) return null;
    const r = periodOf(f.per.value, f.per.value === 'mm' ? f.month.value : f.from.value, f.to.value);
    return r ? Object.assign(r, { accountId: f.acc.value }) : null;
  }
  function updCashPrev() {
    const f = $('#cashRep'); if (!f) return;
    ui.cashPer = f.per.value; ui.cashAcc = f.acc.value;
    $('#cashMonth').hidden = f.per.value !== 'mm'; $('#cashRange').hidden = f.per.value !== 'cr';
    const r = cashRange(), el = $('#cashPrev'); if (!r) { el.textContent = ''; return; }
    const dt = cashData(r), i = dt.txs.filter((t) => t.kind === 'in').reduce((a, t) => a + t.amount, 0), o = dt.txs.filter((t) => t.kind === 'out').reduce((a, t) => a + t.amount, 0);
    el.innerHTML = `${fmtDate(r.start)} – ${fmtDate(r.end)} · ${dt.txs.length} transaksi · <span class="in">masuk ${rp(i)}</span> · <span class="out">keluar ${rp(o)}</span>`;
  }
  const slug = (x) => String(x || '').replace(/[^\w\s.-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50);
  function reportSheet(kind, id) {
    const p = id ? byId(id) : null;
    const title = p ? 'Laporan ' + p.name : 'Rekap semua proyek';
    const canShare = !!(navigator.canShare && navigator.share);
    openSheet(`<form data-form="view">${head(esc(title))}
      <div class="muted s">${p ? 'Ringkasan keuangan, termin, semua transaksi, biaya per kategori, dan dokumen proyek ini.' : 'Nilai kontrak, pembayaran, sisa tagihan, biaya, dan laba semua proyek dalam satu tabel.'}</div>
      <div class="actions" style="margin-top:14px">
        <button class="btn primary" type="button" data-act="rep-dl" data-kind="${kind}" data-id="${id || ''}">Unduh PDF</button>
        <button class="btn" type="button" data-act="rep-print" data-kind="${kind}" data-id="${id || ''}">Buka / cetak</button>
        ${canShare ? `<button class="btn" type="button" data-act="rep-share" data-kind="${kind}" data-id="${id || ''}">Bagikan</button>` : ''}
        ${DS.isConnected() ? `<button class="btn" type="button" data-act="rep-drive" data-kind="${kind}" data-id="${id || ''}">Simpan ke Drive</button>` : ''}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="close">Tutup</button></div></form>`);
  }
  async function reportAction(a, el) {
    const kind = el.dataset.kind, p = el.dataset.id ? byId(el.dataset.id) : null;
    const printWin = a === 'rep-print' ? window.open('', '_blank') : null; // dibuka langsung saat diketuk agar tidak diblokir
    const label = el.textContent; el.disabled = true; el.textContent = 'Menyiapkan…';
    try {
      let blob, name;
      if (kind.startsWith('cf')) { const o = await window.CostFee.report(kind, p); blob = o.blob; name = o.name; }
      else if (kind === 'cash') { const r = cashRange(); if (!r) throw new Error('Pilih periode dulu'); const dt = cashData(r); blob = await window.LaporanPDF.cashflow(dt, bizInfo(), PDFF); name = `Laporan_Kas_${dt.accountName ? slug(dt.accountName) + '_' : ''}${r.start}_sd_${r.end}.pdf`; }
      else if (kind === 'one') { blob = await window.LaporanPDF.project(reportData(p), bizInfo(), PDFF); name = `Laporan_${slug(p.name)}_${C.isoDate()}.pdf`; }
      else { const r = allReport(); blob = await window.LaporanPDF.allProjects(r.rows, r.tot, bizInfo(), PDFF, C.isoDate()); name = `Rekap_Keuangan_Proyek_${C.isoDate()}.pdf`; }
      const url = URL.createObjectURL(blob);
      if (a === 'rep-dl') { const l = document.createElement('a'); l.href = url; l.download = name; document.body.appendChild(l); l.click(); l.remove(); }
      else if (a === 'rep-print') { if (printWin) printWin.location.href = url; else window.location.href = url; }
      else if (a === 'rep-share') { const file = new File([blob], name, { type: 'application/pdf' }); if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }); else toast('Perangkat ini tidak mendukung berbagi file'); }
      else if (a === 'rep-drive') { if (!navigator.onLine) throw new Error('Sedang offline'); await DS.uploadFile('Laporan', name, blob); toast('Tersimpan di Drive: Widemp Atelier/Laporan'); }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (err) {
      if (printWin) printWin.close();
      if (!(err && err.name === 'AbortError')) { console.error(err); toast('Gagal: ' + err.message); }
    } finally { el.disabled = false; el.textContent = label; }
  }
  const pdfName = (r) => `${r.type === 'invoice' ? 'Invoice' : 'Kwitansi'}_${r.number.replace(/[\\/:*?"<>|]+/g, '-')}_${(r.type === 'invoice' ? r.billTo : r.from || '').replace(/[^\w\s.-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40)}.pdf`;
  // rekap pembayaran kontrak untuk invoice termin: sudah diterima, termin yang ditagih, sisa
  function invRecap(r) {
    const p = r.projectId && byId(r.projectId); if (!p || p.model === 'costfee') return null;
    const ids = new Set((r.termIds && r.termIds.length ? r.termIds : [r.termId]).filter(Boolean)), day = r.date || '9999-12-31';
    // posisi per tanggal invoice: pembayaran sebelum tanggal invoice (pembayaran di hari yang sama untuk termin lain ikut)
    const txs = of('tx').filter((t) => t.projectId === p.id && (t.date < day || (t.date === day && !ids.has(t.termId))));
    const terms = of('term').filter((t) => t.projectId === p.id), T = C.invoiceTotals(r), net = T.subtotal - T.discount;
    if (ids.size && terms.length) {
      const s = C.projectSummary(p, terms, txs);
      const rows = s.sched.map((t) => ({ label: t.label + (t.fixed != null && t.fixed !== '' ? '' : ' (' + C.fmtNum(t.percent) + '%)'), amount: t.amount, paid: t.paid,
        status: ids.has(t.id) ? 'now' : t.paid >= t.amount && t.amount > 0 ? 'paid' : t.paid > 0 ? 'part' : (termInvoice(t.id) && termInvoice(t.id).date <= day) ? 'billed' : 'open' }));
      return { contract: s.contract, base: s.base, addenda: s.addenda, rows, received: s.received, billed: net, total: T.total, after: Math.max(0, s.contract - s.received - net) };
    }
    // proyek tanpa termin (mis. tagihan per jam / per kunjungan): rekap tagihan proyek
    const prev = of('invoice').filter((x) => x.projectId === p.id && x.id !== r.id && ((x.date || '') < day || ((x.date || '') === day && (x.seq || 0) < (r.seq || 0))))
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.seq || 0) - (b.seq || 0));
    const nv = (x) => { const t = C.invoiceTotals(x); return t.subtotal - t.discount; };
    const prevTot = prev.reduce((a, x) => a + nv(x), 0), recv = txs.filter((t) => t.kind === 'in').reduce((a, t) => a + (Number(t.amount) || 0), 0);
    const rows = prev.map((x) => ({ label: x.number + ' · ' + fmtDate(x.date), amount: nv(x), status: 'prev' })).concat([{ label: r.number + ' (invoice ini)', amount: net, status: 'now' }]);
    return { stmt: true, contract: prevTot + net, rows, received: recv, billed: net, total: T.total, prevOpen: Math.max(0, prevTot - recv), after: Math.max(0, prevTot + net - recv) };
  }
  const makePdf = (r) => (r.type === 'invoice' ? window.WidempPDF.invoice(Object.assign({}, r, { recap: invRecap(r) }), bizInfo(), PDFF) : window.WidempPDF.receipt(r, bizInfo(), PDFF));
  async function pdfAction(a, r, btn) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Menyiapkan…';
    try {
      const blob = await makePdf(r), name = pdfName(r);
      if (a === 'pdf-dl') {
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else if (a === 'pdf-share') {
        const file = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: r.number });
        else toast('Perangkat ini tidak mendukung berbagi file');
      } else if (a === 'pdf-drive') {
        if (!navigator.onLine) throw new Error('Sedang offline');
        await DS.uploadFile(r.type === 'invoice' ? 'Invoice' : 'Kwitansi', name, blob);
        const saved = await save(r.type, Object.assign({}, r, { driveSaved: Date.now() }));
        docView(saved); toast('Tersimpan di Drive'); return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.error(err); toast('Gagal: ' + err.message);
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  /* ---------------- Logo unggahan → data gambar untuk PDF ---------------- */
  async function deflateB64(bytes) {
    if (!window.CompressionStream) throw new Error('Browser ini belum mendukung; pakai Chrome atau Edge terbaru');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function makeLogo(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Gambar tidak bisa dibaca')); i.src = url; });
      const k = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3), al = new Uint8Array(w * h);
      for (let i = 0, j = 0, n = 0; i < px.length; i += 4, j += 3, n++) { rgb[j] = px[i]; rgb[j + 1] = px[i + 1]; rgb[j + 2] = px[i + 2]; al[n] = px[i + 3]; }
      return { w, h, rgb: await deflateB64(rgb), alpha: await deflateB64(al) };
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------------- Cadangan ---------------- */
  function exportJson() {
    const blob = new Blob([JSON.stringify({ app: 'widemp-keuangan', schema: 1, exportedAt: Date.now(), records: all() }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `widemp-backup-${C.isoDate()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /* ---------------- Impor Excel "Data per proyek" ---------------- */
  const XL_SKIP = ['Petunjuk', 'Ringkasan', 'Daftar'];
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  function xlDate(v, warn, where) {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); }
    let s = String(v).trim().replace(/\.$/, ''), y, m, d, mm;
    if ((mm = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+mm[1], +mm[2], +mm[3]];
    else if ((mm = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) [d, m, y] = [+mm[1], +mm[2], +mm[3] < 100 ? 2000 + +mm[3] : +mm[3]];
    else if ((mm = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s*(\d{4})?$/))) { d = +mm[1]; m = MON[mm[2].slice(0, 3).toLowerCase()]; y = mm[3] ? +mm[3] : 0; }
    if (!m || !d) { warn.push(where + ': tanggal "' + s + '" tidak terbaca, dikosongkan'); return ''; }
    if (!y) { y = +C.isoDate().slice(0, 4); warn.push(where + ': "' + s + '" tanpa tahun, dianggap ' + y); }
    const last = new Date(y, m, 0).getDate();
    if (d > last) { warn.push(where + ': "' + s + '" tidak ada, dipakai ' + last + '/' + m + '/' + y); d = last; }
    if (y < 2024 || y > 2035) warn.push(where + ': tahun ' + y + ' — mungkin salah ketik');
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  const xlNum = (v) => typeof v === 'number' ? v : v ? Number(String(v).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0 : 0;
  const xlNorm = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
  function xlPlan(book) {
    const warns = [], items = [], projects = of('project'), accs = of('account');
    const accBy = (n) => { const a = accs.find((x) => xlNorm(x.name) === xlNorm(n)); return a ? a.id : ((accs.find((x) => (x.scope || 'usaha') === 'usaha') || accs[0] || {}).id || ''); };
    for (const name of book.order) {
      if (XL_SKIP.includes(name)) continue;
      const S = book.sheets[name], g = (c, r) => S[c + r];
      const info = {};
      for (let r = 4; r <= 20; r++) if (typeof g('B', r) === 'string') info[g('B', r).trim().toLowerCase()] = g('C', r);
      const pname = String(info['nama proyek'] || '').trim();
      if (!pname) { if (name !== 'Proyek Baru') warns.push(name + ': nama proyek kosong, sheet dilewati'); continue; }
      const sec = {};
      for (let r = 1; r <= 600; r++) { const a = g('A', r); if (typeof a === 'string') { const m = a.match(/^([1-4])\.\s/); if (m) sec[m[1]] = r; } }
      if (!sec[1] || !sec[2] || !sec[3]) { warns.push(name + ': format tabel tidak dikenali, sheet dilewati'); continue; }
      const rows = (key) => { const out = [], stop = Math.min(...['1', '2', '3', '4'].map((k) => sec[k]).filter((x) => x > sec[key]), 9999); for (let r = sec[key] + 2; r < stop; r++) { if (['B', 'C', 'D', 'E'].some((c) => /^total/i.test(String(g(c, r) || '')))) break; out.push(r); } return out; };
      const W = (r, c) => name + ' ' + c + r;
      const terms = rows('1').map((r) => ({ r, label: g('B', r), pct: xlNum(g('C', r)), fixed: xlNum(g('D', r)), due: xlDate(g('E', r), warns, W(r, 'E')) })).filter((t) => t.label || t.pct || t.fixed);
      const ins = rows('2').map((r) => ({ r, date: xlDate(g('B', r), warns, W(r, 'B')), no: xlNum(g('C', r)), amount: xlNum(g('D', r)), category: g('E', r) || 'Pembayaran proyek', accountId: accBy(g('F', r)), note: String(g('G', r) || '') })).filter((x) => x.amount > 0);
      const outs = rows('3').map((r) => ({ r, date: xlDate(g('B', r), warns, W(r, 'B')), category: g('C', r) || 'Lainnya', amount: xlNum(g('E', r)), accountId: accBy(g('F', r)), note: [g('D', r), g('G', r) ? 'Vendor: ' + g('G', r) : '', g('H', r)].filter(Boolean).join(' · ') })).filter((x) => x.amount > 0);
      [...ins, ...outs].forEach((x) => { if (!x.date) { x.date = C.isoDate(); warns.push(W(x.r, 'B') + ': tanggal kosong, dipakai hari ini'); } });
      const p = projects.find((x) => xlNorm(x.name) === xlNorm(pname)) || projects.find((x) => xlNorm(name) && xlNorm(x.name).startsWith(xlNorm(name)));
      const contract = xlNum(info['nilai kontrak']);
      const rec = ins.reduce((s, x) => s + x.amount, 0);
      if (contract && rec > contract) warns.push(name + ': uang diterima (' + rp(rec) + ') lebih besar dari nilai kontrak (' + rp(contract) + ')');
      ins.forEach((x) => { if (x.no && !terms[x.no - 1]) warns.push(W(x.r, 'C') + ': termin ke-' + x.no + ' tidak ada di tabel termin'); });
      items.push({ name, p, pname, info, contract, terms, ins, outs });
    }
    return { items, warns };
  }
  async function xlImport(file) {
    if (!file) return;
    try {
      if (!window.XLSXRead) throw new Error('pembaca Excel belum dimuat');
      const plan = xlPlan(await XLSXRead(file)); ui._xl = plan;
      const cur = (p, k) => p ? of('tx').filter((t) => t.projectId === p.id && t.kind === k) : [];
      const sum = (l) => l.reduce((s, x) => s + x.amount, 0);
      openSheet(`<div class="sbody">${head('Impor dari Excel')}<div class="s muted">File: ${esc(file.name)} · ${plan.items.length} proyek terbaca. Data proyek di aplikasi akan disamakan persis dengan Excel (termin, pemasukan, pengeluaran, kontrak, progres).</div>
        <div style="max-height:46vh;overflow:auto;margin:10px 0">${plan.items.map((it) => {
          const ci = cur(it.p, 'in'), co = cur(it.p, 'out'), gone = (old, rows) => { const used = new Set(); rows.forEach((x) => { const o = old.find((t) => !used.has(t.id) && t.date === x.date && t.amount === x.amount); if (o) used.add(o.id); }); return old.length - used.size; }, dl = gone(ci, it.ins) + gone(co, it.outs); it._del = dl; const ch = (a, b) => a !== b ? ' <b style="color:var(--wd-or2,#f0461b)">(sekarang ' + rp(a) + ')</b>' : '';
          return `<div class="row"><div class="grow"><div class="t">${esc(it.pname)} ${it.p ? '' : '<span class="badge bill">baru</span>'}</div>
            <div class="s">Kontrak ${rp(it.contract)}${it.p ? ch(it.p.contract || 0, it.contract) : ''} · ${it.terms.length} termin<br>Masuk ${it.ins.length}× ${rp(sum(it.ins))}${ch(sum(ci), sum(it.ins))}<br>Keluar ${it.outs.length}× ${rp(sum(it.outs))}${ch(sum(co), sum(it.outs))}${dl ? `<br><b style="color:#e5484d">${dl} transaksi di aplikasi akan dihapus (tidak ada di Excel)</b>` : ''}</div></div></div>`; }).join('')}</div>
        ${(() => { const t = plan.items.reduce((s, it) => s + (it._del || 0), 0); return t ? `<div class="note" style="border-color:#e5484d"><b>${t} transaksi akan dihapus</b> karena tidak ada di Excel. Pastikan ini file Excel <b>terbaru</b>, bukan file lama.</div>` : ''; })()}
        ${plan.warns.length ? `<div class="note" style="max-height:24vh;overflow:auto"><b>Perlu dicek (${plan.warns.length}):</b><br>${plan.warns.map(esc).join('<br>')}</div>` : ''}
        <div class="actions" style="margin-top:14px"><button class="btn primary" type="button" data-act="xl-apply">Terapkan ke aplikasi</button><button class="btn" type="button" data-act="close">Batal</button></div></div>`);
    } catch (e) { toast('Gagal membaca Excel: ' + e.message); }
  }
  async function xlApply() {
    const plan = ui._xl; if (!plan) return;
    const list = [], ST = { berjalan: 'aktif', ditunda: 'tunda', selesai: 'selesai', batal: 'batal' };
    for (const it of plan.items) {
      const p0 = it.p || { status: 'aktif', createdAt: Date.now() }, pid = p0.id || C.uid();
      const jp = String(it.info['jenis pajak'] || '').toLowerCase();
      let prog = xlNum(it.info['progres pekerjaan']); if (prog <= 1) prog = prog * 100;
      list.push(['project', Object.assign({}, p0, { id: pid, name: it.pname, client: String(it.info['klien'] || p0.client || ''), address: String(it.info['lokasi'] || p0.address || ''),
        service: String(it.info['jenis layanan'] || p0.service || ''), status: ST[String(it.info['status'] || '').toLowerCase()] || p0.status || 'aktif', contract: it.contract,
        progress: Math.round(prog), taxCat: /konsultansi/.test(jp) ? 'kk' : /pekerjaan konstruksi/.test(jp) ? 'pk' : jp ? 'umkm' : (p0.taxCat || ''),
        start: xlDate(it.info['tanggal mulai'], [], '') || p0.start || '', end: xlDate(it.info['target selesai'], [], '') || p0.end || '' })]);
      const oldT = of('term').filter((t) => t.projectId === pid).sort((a, b) => (a.no || 0) - (b.no || 0)), tIds = [];
      it.terms.forEach((t, i) => {
        const o = oldT[i] || {}, id = o.id || C.uid(); tIds.push(id);
        const pct = t.fixed ? (it.contract ? t.fixed / it.contract * 100 : 0) : (t.pct > 1 ? t.pct : t.pct * 100);
        list.push(['term', Object.assign({}, o, { id, projectId: pid, no: i + 1, label: String(t.label || 'Termin ' + (i + 1)), percent: Math.round(pct * 10000) / 10000, fixed: t.fixed || 0, dueDate: t.due })]);
      });
      oldT.slice(it.terms.length).forEach((o) => list.push(['term', Object.assign({}, o, { deleted: true })]));
      for (const [kind, rowsX] of [['in', it.ins], ['out', it.outs]]) {
        const old = of('tx').filter((t) => t.projectId === pid && t.kind === kind), used = new Set();
        rowsX.forEach((x) => {
          const o = old.find((t) => !used.has(t.id) && t.date === x.date && t.amount === x.amount) || {};
          if (o.id) used.add(o.id);
          const tx = Object.assign({}, o, { id: o.id || C.uid(), kind, date: x.date, amount: x.amount, category: x.category, accountId: x.accountId, projectId: pid, note: x.note || (o.note || '') });
          if (kind === 'in') tx.termId = x.no && tIds[x.no - 1] ? tIds[x.no - 1] : '';
          else { tx.termId = o.termId || ''; tx.liabilityId = o.liabilityId || ''; }
          list.push(['tx', tx]);
        });
        old.filter((t) => !used.has(t.id)).forEach((t) => list.push(['tx', Object.assign({}, t, { deleted: true })]));
      }
    }
    await saveMany(list); ui._xl = null; closeSheet(); render();
    toast(plan.items.length + ' proyek diperbarui dari Excel');
  }

  async function importJson(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'widemp-keuangan' || !Array.isArray(data.records)) throw new Error('Bukan file cadangan Widemp');
      const recs = data.records.filter((r) => r && r.id && r.type);
      const m = C.mergeRecords(all(), recs);
      await applyMerged(m.records); toast(`Impor selesai (${m.toLocal} data diperbarui)`); queueSync(); if (recs.some((r) => r.lib)) queueLibPush(500);
    } catch (err) { toast('Impor gagal: ' + err.message); }
  }

  /* ---------------- Sinkron Drive ---------------- */
  let syncing = false, syncState = { kind: '', text: 'Siap sinkron' }, syncTimer = null;
  function paintPending() {
    let b = $('#pendingBar');
    const show = DS.isConnected() && syncState.kind === 'err';
    if (!show) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'pendingBar'; b.className = 'note'; b.style.cssText = 'max-width:1240px;margin:10px auto 0;display:flex;gap:10px;align-items:center;justify-content:space-between'; document.querySelector('header.top').after(b); }
    b.innerHTML = `<span>${dirtyAt() ? 'Ada perubahan yang belum terkirim ke perangkat lain.' : 'Sinkron berhenti sementara (login Google berakhir). Data tetap aman di perangkat ini.'}</span><button class="btn sm primary" type="button" id="pendingBtn">Sinkron sekarang</button>`;
    $('#pendingBtn').onclick = () => runSync(true);
  }
  function paintSync() {
    const p = $('#syncPill'); if (!p) return;
    let s = syncState;
    if (!DS.isConnected()) s = { kind: '', text: 'Belum terhubung' };
    p.className = 'avatar ' + (s.kind || ''); p.title = s.text; $('#syncText').textContent = s.text;
    p.firstChild.textContent = (cfg().businessName || 'WA').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  }
  let syncAgain = false;
  async function runSync(interactive, quiet) {
    if (!DS.isConnected()) return;
    if (syncing) { syncAgain = true; return; }
    if (!navigator.onLine) { syncState = { kind: '', text: 'Offline · tersimpan lokal' }; return paintSync(); }
    syncing = true; syncState = { kind: 'busy', text: 'Menyinkron…' }; paintSync();
    const startedAt = Date.now();
    try {
      await DS.sync(() => all().filter((r) => !r.lib), applyMerged, interactive, { dirty: !!dirtyAt() });
      libCheck(interactive);
      if (dirtyAt() && dirtyAt() <= startedAt) localStorage.removeItem(DIRTY);
      syncState = { kind: 'ok', text: 'Tersinkron ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) };
      if (interactive && !quiet) toast('Sinkron selesai');
    } catch (err) {
      console.warn('sync', err);
      syncState = { kind: 'err', text: /login|Izin/i.test(err.message) ? 'Ketuk untuk sinkron' : 'Gagal sinkron' };
      if (interactive && !quiet) toast(err.message);
    } finally { syncing = false; paintSync(); paintPending(); if (syncAgain) { syncAgain = false; setTimeout(() => runSync(false), 50); } if (ui.tab === 'set' || (ui.tab === 'data' && ui.dataSeg === 'set')) render(); }
  }
  const DIRTY = 'wk_dirty_at';
  const dirtyAt = () => Number(localStorage.getItem(DIRTY)) || 0;
  function queueSync() {
    if (!DS.isConnected()) return;
    try { localStorage.setItem(DIRTY, String(Date.now())); } catch (e) { /* abaikan */ }
    clearTimeout(syncTimer); syncState = { kind: 'busy', text: 'Menyimpan…' }; paintSync(); syncTimer = setTimeout(() => runSync(false), 250);
  }
  setInterval(() => { if (!document.hidden && DS.isConnected() && DS.hasToken() && navigator.onLine) runSync(false); }, 20000);
  // Login Google hanya berlaku ±1 jam. Begitu habis, ketukan pertama di mana saja memperbarui login otomatis
  // (browser hanya mengizinkan jendela login dari ketukan), lalu langsung sinkron — tidak perlu cari tombol.
  let lastAutoLogin = 0;
  document.addEventListener('click', (e) => {
    if (!DS.isConnected() || DS.hasToken() || syncing || !navigator.onLine || Date.now() - lastAutoLogin < 90000) return;
    if (e.target.closest('#syncPill,#pendingBtn')) return;
    lastAutoLogin = Date.now(); runSync(true, true);
  }, true);
  async function driveConnect() {
    const id = ($('#sClient') && $('#sClient').value.trim()) || '';
    if (id) localStorage.setItem(DS.K.client, id);
    if (!DS.clientId()) return toast('Isi Client ID Google dulu (lihat panduan)');
    try {
      if (!DS.isConnected()) { await DS.connect(); }
      await runSync(true);
    } catch (err) { toast(err.message); }
  }
  $('#syncPill').addEventListener('click', () => { if (!DS.isConnected()) { ui.tab = 'data'; ui.dataSeg = 'set'; ui.pid = null; ui.qid = null; ui.rid = null; render(); } else runSync(true); });
  window.addEventListener('online', () => runSync(false));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && DS.isConnected() && Date.now() - DS.lastSync() > 15000) runSync(false); });
  window.addEventListener('focus', () => { if (DS.isConnected() && Date.now() - DS.lastSync() > 15000) runSync(false); });

  /* ---------------- API untuk modul Studio (penawaran, RAB, database) ---------------- */
  if (window.CostFee) window.CostFee.init({ R, ui, of, byId, save, del, cfg, bizInfo, openSheet, closeSheet, toast, render, esc, fmtDate, opt, head, foot, fmtMoneyInput, PDFF, DS, txRow, pmData, pmUrl, accountOptions, receiptForm, projectForm,
    async ensureCat(kind, name) { const c = cfg(), list = cats(kind); if (list.includes(name)) return; const cc = Object.assign({}, c.cats || { in: cats('in'), out: cats('out') }); cc[kind] = list.concat([name]); await save('config', Object.assign({}, R.get('config') || {}, { id: 'config', cats: cc })); } });
  if (window.Studio) window.Studio.init({ R, ui, of, byId, save, del, cfg, bizInfo, openSheet, closeSheet, toast, render, esc, fmtDate, opt, head, foot, fmtMoneyInput, PDFF, DS, vSettings });
  if (window.WidempAIKeu) window.WidempAIKeu.init({ R, ui, of, byId, save, saveMany, cfg, bizInfo, cats, openSheet, closeSheet, toast, render, esc, fmtDate, opt, head, fmtMoneyInput, C });

  /* ---------------- Mulai ---------------- */
  (async function init() {
    try {
      db = await openDB();
      (await idbAll()).forEach((r) => R.set(r.id, r));
      await seed();
      const cf = R.get('config');
      if (false && cf && cf.cats && !cf.catsV3 && cf.updatedAt > 0) {
        const out = cf.cats.out.slice(); for (const c of ['Pembangunan kantor', 'Cicilan rumah kantor', 'Cicilan hutang']) if (!out.includes(c)) out.splice(Math.max(0, out.length - 1), 0, c);
        await save('config', Object.assign({}, cf, { cats: Object.assign({}, cf.cats, { out }), catsV2: true, catsV3: true }));
      }
      if (false && !window.WF_EDITION && cf && cf.updatedAt > 0 && !cf.kasV1) {
        const cash = R.get('acc-cash');
        if (cash && !cash.deleted && cash.name === 'Kas tunai') await save('account', Object.assign({}, cash, { name: 'Petty Cash' }));
        if (!R.has('acc-pusat')) await save('account', { id: 'acc-pusat', name: 'Kas Pusat', scope: 'usaha', opening: 0 });
        if (!R.has('acc-ops')) await save('account', { id: 'acc-ops', name: 'Kas Operasional', scope: 'usaha', opening: 0 });
        await save('config', Object.assign({}, R.get('config'), { kasV1: true }));
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (err) {
      view.innerHTML = '<div class="card">Penyimpanan lokal tidak bisa dibuka: ' + esc(err.message) + '<br>Jangan gunakan mode privat/penyamaran.</div>';
      return;
    }
    render();
    libBundled();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      const hadSW = !!navigator.serviceWorker.controller; let reloading = false;
      // versi baru terpasang -> muat ulang sekali supaya menu & fitur baru langsung tampil
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadSW || reloading) return; reloading = true; location.reload(); });
      navigator.serviceWorker.register('sw.js').then((reg) => reg.update()).catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}); });
    }
    if (DS.isConnected()) { DS.warmup(); setTimeout(() => runSync(false), 600); }
    window.__app = { R, ui, render, runSync };
  })();
})();
