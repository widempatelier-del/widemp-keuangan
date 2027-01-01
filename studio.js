/* Widemp Studio — antarmuka Penawaran, RAB, dan Database (klien, harga, analisa) */
(() => {
  'use strict';
  const S = window.SCore, C = window.Core, $ = (s, r = document) => r.querySelector(s);
  let W = null; // API dari app.js (diisi saat init)
  const esc = (s) => W.esc(s), rp = (n) => C.fmtRp(n), nf = C.fmtNum;
  const opt = (v, l, sel) => W.opt(v, l, sel);
  const money = (v) => W.fmtMoneyInput(v);
  const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const cf4 = (n) => { const [i, d] = String(Math.round((Number(n) || 0) * 10000) / 10000).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + d : ''); };
  const STATUS = { draft: ['Draf', ''], dikirim: ['Dikirim', 'bill'], disetujui: ['Disetujui', 'ok'], ditolak: ['Ditolak', 'late'] };
  const deep = (o) => JSON.parse(JSON.stringify(o || null));
  const lockedR = () => { const r = W.ui.rid && W.byId(W.ui.rid); if (r && r.final) { W.toast('RAB final terkunci. Buat versi tambah/kurang untuk mengubah.'); return true; } return false; };

  // nilai desimal: "4,5", "1.250,5" atau rumus volume "4*3,5*0,3"
  function evalQty(s) {
    s = String(s == null ? '' : s).trim(); if (!s) return 0;
    if (/^[\d.]+(,\d+)?$/.test(s)) return C.parseDec(s);
    const e = s.replace(/×|x/gi, '*').replace(/:/g, '/').replace(/,/g, '.');
    if (!/^[\d.+\-*/()\s]+$/.test(e)) return NaN;
    try { const v = Function('"use strict";return (' + e + ')')(); return Number.isFinite(v) ? Math.round(v * 10000) / 10000 : NaN; } catch (err) { return NaN; }
  }
  const RF = () => window.RabF;
  const saveRab = (r) => W.save('rab', RF() ? RF().evalRab(r) : r);
  const isExpr = (s) => /[+\-*/x×:()]/i.test(String(s || '').replace(/^-/, ''));

  /* ---------------- data ---------------- */
  const prices = () => new Map(W.of('price').map((p) => [p.id, p]));
  const clients = () => W.of('client').sort((a, b) => a.name.localeCompare(b.name));
  const quotes = () => W.of('quote').sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.seq || 0) - (a.seq || 0));
  const rabs = () => W.of('rab').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const cfg = () => W.cfg();
  const qPrefix = (tpl) => `${cfg().qtnPrefix || 'QTN/WA'}-${S.TEMPLATES[tpl].code}`;
  const qNumber = (tpl, date) => { const seq = C.nextSeq(W.of('quote').filter((q) => q.tpl === tpl), date); return { seq, number: C.docNumber(qPrefix(tpl), seq, date) }; };

  async function ensureClient(name, extra = {}) {
    name = String(name || '').trim(); if (!name) return '';
    const ex = W.of('client').find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (ex) return ex.id;
    const c = await W.save('client', Object.assign({ name }, extra)); return c.id;
  }

  /* ---------------- seed ---------------- */
  const SEEDS = () => [...S.SEED_PRICES, ...S.SEED_AHSP].map((r) => Object.assign({ updatedAt: 0 }, deep(r)));

  /* =============== TAB PENAWARAN & RAB =============== */
  function vQuotes() {
    const ui = W.ui;
    if (ui.qid) return vQuoteDetail();
    if (ui.rid) return vRabDetail();
    const k = ui.qKind || 'quote';
    let body = '';
    if (k === 'quote') {
      const list = quotes().filter((q) => !ui.qFilter || q.status === ui.qFilter);
      const st = Object.keys(STATUS).map((s) => `<button data-act="s-qfilter" data-k="${s}" class="${ui.qFilter === s ? 'on in' : ''}">${STATUS[s][0]}</button>`).join('');
      body = `<div style="display:flex;justify-content:flex-end;margin-bottom:10px"><button class="btn primary" data-act="s-new-q">＋ Buat penawaran</button></div><div class="seg sm" style="margin-bottom:10px"><button data-act="s-qfilter" data-k="" class="${!ui.qFilter ? 'on in' : ''}">Semua</button>${st}</div>
      <div class="card">${list.length ? list.map((q) => { const T = S.quoteTotals(q); return `
        <div class="row click" data-act="s-open-q" data-id="${q.id}"><div class="grow"><div class="t">${esc(q.client || 'Tanpa klien')} <span class="badge ${STATUS[q.status || 'draft'][1]}">${STATUS[q.status || 'draft'][0]}</span></div>
        <div class="s">${esc(q.number)} · ${esc(S.qLabel(q))}${q.projectName ? ' · ' + esc(q.projectName) : ''} · ${W.fmtDate(q.date)}</div></div><div class="amt">${rp(T.total)}</div></div>`; }).join('')
        : '<div class="empty">Belum ada penawaran.<br>Ketuk + untuk membuat, atau buat dari RAB.</div>'}</div>
      <button class="fab" data-act="s-new-q" aria-label="Penawaran baru">+</button>`;
    } else {
      const list = rabs();
      body = `<div style="display:flex;justify-content:flex-end;margin-bottom:10px"><button class="btn primary" data-act="s-new-r">＋ Buat RAB baru</button></div><div class="card">${list.length ? list.map((r) => { const T = S.rabTotals(r); return `
        <div class="row click" data-act="s-open-r" data-id="${r.id}"><div class="grow"><div class="t">${esc(r.projectName || 'RAB tanpa nama')}</div>
        <div class="s">${esc(r.client || 'Tanpa klien')} · ${(r.items || []).length} item · ${esc(r.version || 'V1.0')} · ${W.fmtDate(r.date)}</div></div><div class="amt">${rp(T.grand)}</div></div>`; }).join('')
        : '<div class="empty">Belum ada RAB.<br>Ketuk + untuk menyusun RAB pertama.</div>'}</div>
      <button class="fab" data-act="s-new-r" aria-label="RAB baru">+</button>`;
    }
    return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> Penawaran &amp; RAB</div><h2>Penawaran &amp; RAB</h2>
      <div class="seg" style="margin-bottom:12px"><button data-act="s-qkind" data-k="quote" class="${k === 'quote' ? 'on in' : ''}">Penawaran</button><button data-act="s-qkind" data-k="rab" class="${k === 'rab' ? 'on in' : ''}">RAB / BOQ</button></div>${body}`;
  }

  /* ---------- Penawaran: detail ---------- */
  function vQuoteDetail() {
    const q = W.byId(W.ui.qid);
    if (!q || q.deleted) { W.ui.qid = null; return vQuotes(); }
    const T = S.quoteTotals(q), TPL = S.TEMPLATES[q.tpl], st = STATUS[q.status || 'draft'];
    const canShare = !!(navigator.canShare && navigator.share);
    let no = 0;
    const secs = T.secs.map((s, si) => `
      <div class="sech"><b>${LET[si]}. ${esc(s.title)}</b>${q.tpl === 'cf' ? '' : `<button class="linkbtn" data-act="s-sec" data-i="${si}">Ubah</button>`}</div>
      ${s.items.map((it, ii) => { no++; return `<div class="row click" data-act="s-qitem" data-s="${si}" data-i="${ii}"><div class="grow"><div class="t">${no}. ${esc(it.title || '(tanpa judul)')}</div>
        <div class="s">${nf(it.qty)} ${esc(it.unit || '')} × ${rp(it.price)}${it.calc === 'fee' ? ' (biaya B)' : it.calc === 'cont' ? ' (dasar B)' : ''}</div></div><div class="amt">${rp(it.amount)}</div></div>`; }).join('')}
      <div class="row"><div class="grow"><button class="btn sm" data-act="s-qitem" data-s="${si}" data-i="-1">+ Item</button></div><div class="amt muted">Subtotal ${LET[si]} ${rp(s.total)}</div></div>`).join('');
    const rab = q.rabId ? W.byId(q.rabId) : null, proj = q.projectId ? W.byId(q.projectId) : null;
    const sched = (q.tpl === 'cf' || q.tpl === 'pv')
      ? (q.mechanism || []).map((m) => `<div class="row"><div class="grow"><div class="t">${esc(m.comp)}</div><div class="s">${esc(m.when)} · ${esc(m.note)}</div></div></div>`).join('')
      : S.scheduleAmounts(q, T.contract).map((r, i) => `<div class="row"><div class="grow"><div class="t">Termin ${i + 1} · ${nf(r.percent)}%</div><div class="s">${esc(r.desc)}</div></div><div class="amt">${rp(r.amount)}</div></div>`).join('');
    const sumPct = (q.schedule || []).reduce((s, r) => s + (Number(r.percent) || 0), 0);
    return `
    <div class="actions" style="margin-top:0"><button class="btn sm" data-act="back">← Kembali</button><button class="btn sm" data-act="s-q-info">Ubah info</button><button class="btn sm" data-act="s-q-dup">Duplikat</button></div>
    <h2 style="margin-top:0">${esc(q.number)} <span class="badge ${st[1]}">${st[0]}</span></h2>
    ${S.hasPv(q) ? (() => { const vp = S.visitPlan(q); return vp ? `<div class="note" style="margin-bottom:10px">Kontrak kunjungan: <b>${vp.count} kunjungan × ${rp(vp.rate)}</b> = ${rp(vp.count * vp.rate)} · jadwal ${esc(S.VFREQ[vp.freq] || '')}${vp.start ? ' · mulai ' + W.fmtDate(vp.start) : ''}. Ubah jumlah/tarif lewat item “Kunjungan Pengawasan Lapangan”, jadwal lewat Ubah info. Setelah disetujui, kunjungan dicatat & ditagih dari Widemp Proyek → Kunjungan Pengawasan.</div>` : '<div class="note" style="margin-bottom:10px">Tambahkan item bersatuan <b>kunjungan</b> (jumlah = jumlah kunjungan, harga = tarif per kunjungan).</div>'; })() : ''}
    <div class="muted" style="margin-bottom:10px">${esc(S.qLabel(q))} · ${esc(q.client || 'Tanpa klien')}${q.projectName ? ' · ' + esc(q.projectName) : ''}${q.location ? ' · ' + esc(q.location) : ''}${q.area ? ' · ± ' + nf(q.area) + ' m²' : ''}</div>
    <div class="stat"><div class="l">${esc(TPL.totalLabel.charAt(0) + TPL.totalLabel.slice(1).toLowerCase())}</div><div class="v">${rp(T.total)}</div>
      ${q.tpl === 'cf' ? `<div class="s muted">Fee jasa ${rp(T.fee)} · estimasi biaya proyek ${rp(T.cost)}</div>` : ''}
      ${TPL.perM2 && Number(q.area) ? `<div class="s muted">± ${rp(Math.round(T.total / q.area))} / m²</div>` : ''}</div>
    <div class="actions">
      <button class="btn primary" data-act="s-pdf" data-k="q" data-m="dl" data-id="${q.id}">Unduh PDF</button>
      <button class="btn" data-act="ai-wa-quote" data-id="${q.id}">💬 Kirim WA</button>
      ${canShare ? `<button class="btn" data-act="s-pdf" data-k="q" data-m="share" data-id="${q.id}">Bagikan</button>` : ''}
      ${W.DS.isConnected() ? `<button class="btn" data-act="s-pdf" data-k="q" data-m="drive" data-id="${q.id}">Simpan ke Drive</button>` : ''}</div>
    <div class="card"><div class="s muted" style="margin-bottom:6px">Status penawaran</div>
      <div class="actions" style="margin:0">
        ${q.status !== 'dikirim' && q.status !== 'disetujui' ? '<button class="btn sm" data-act="s-q-status" data-k="dikirim">Tandai dikirim</button>' : ''}
        ${q.status !== 'disetujui' ? '<button class="btn sm primary" data-act="s-q-approve">Disetujui → buat proyek</button>' : ''}
        ${q.status !== 'ditolak' && q.status !== 'disetujui' ? '<button class="btn sm" data-act="s-q-status" data-k="ditolak">Ditolak</button>' : ''}
        ${q.status && q.status !== 'draft' && q.status !== 'disetujui' ? '<button class="btn sm" data-act="s-q-status" data-k="draft">Kembalikan ke draf</button>' : ''}
        ${proj && !proj.deleted ? `<button class="btn sm" data-act="open-project" data-id="${proj.id}">Buka proyek: ${esc(proj.name)}</button>` : ''}
        ${rab && !rab.deleted ? `<button class="btn sm" data-act="s-open-r" data-id="${rab.id}">Buka RAB</button>` : ''}</div></div>
    <h2>Rincian biaya</h2>
    <div class="card">${secs}
      ${q.tpl === 'cf' ? '' : '<div class="actions"><button class="btn sm" data-act="s-sec" data-i="-1">+ Bagian</button></div>'}
      <div class="row"><div class="grow s">${q.tpl === 'cf' ? 'Diskon fee' : 'Diskon'}</div><div class="amt">${T.discount ? '− ' + rp(T.discount) : '-'}</div></div>
      <div class="row"><div class="grow s">PPN ${Number(q.taxPct) ? nf(q.taxPct) + '%' : '(tidak dikenakan)'}</div><div class="amt">${rp(T.tax)}</div></div>
      <div class="row"><div class="grow t">${esc(TPL.totalLabel)}</div><div class="amt">${rp(T.total)}</div></div>
      <div class="actions"><button class="btn sm" data-act="s-q-disc">Diskon &amp; PPN</button></div></div>
    ${q.tpl === 'desain' ? `<h2>Tahapan &amp; hasil pekerjaan</h2><div class="card">${(q.stages || []).map((s, i) => `<div class="row"><div class="grow"><div class="t">${i + 1}. ${esc(s.name)}</div><div class="s">${esc(s.result)}</div></div><div class="amt s">${esc(s.time)}</div></div>`).join('')}
      <div class="actions"><button class="btn sm" data-act="s-q-rows" data-k="stages">Ubah tahapan</button></div></div>` : ''}
    <h2>${q.tpl === 'cf' || q.tpl === 'pv' ? 'Mekanisme pembayaran' : 'Jadwal pembayaran'}</h2>
    <div class="card">${sched || '<div class="empty">Belum ada.</div>'}
      ${q.tpl !== 'cf' && q.tpl !== 'pv' && Math.abs(sumPct - 100) > 0.01 ? `<div class="note">Total persen termin ${nf(sumPct)}%, belum 100%.</div>` : ''}
      <div class="actions"><button class="btn sm" data-act="s-q-rows" data-k="${q.tpl === 'cf' || q.tpl === 'pv' ? 'mechanism' : 'schedule'}">Ubah</button></div></div>
    <h2>Lingkup, syarat &amp; ketentuan</h2>
    <div class="card"><div class="s">${esc(fillQ(q, q.scope)).slice(0, 260)}${fillQ(q, q.scope).length > 260 ? '…' : ''}</div>
      <div class="s muted" style="margin-top:6px">${S.parseTerms(q.terms).filter((t) => t.h).length} pasal syarat &amp; ketentuan</div>
      <div class="actions"><button class="btn sm" data-act="s-q-text">Ubah lingkup &amp; S&amp;K</button></div></div>
    <div class="actions"><button class="btn sm danger" data-act="s-q-del">Hapus penawaran</button></div>`;
  }
  const fillQ = (q, s) => S.fillTokens(s, q, cfg()).replace(/\{jenis\}/g, q.buildingType || 'bangunan').replace(/\{lokasi\}/g, q.location || 'lokasi proyek');

  function clientFields(d) {
    const list = clients();
    return `<label>Klien / perusahaan</label><input name="client" list="clientList" required value="${esc(d.client || '')}" autocomplete="off">
      <datalist id="clientList">${list.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>`;
  }
  function fillFromClient(f) {
    const c = W.of('client').find((x) => x.name.toLowerCase() === String(f.client.value).trim().toLowerCase());
    if (!c) return;
    if (f.attn && !f.attn.value) f.attn.value = [c.pic, c.title].filter(Boolean).join(' / ');
    if (f.address && !f.address.value) f.address.value = c.address || '';
    if (f.contact && !f.contact.value) f.contact.value = [c.phone, c.email].filter(Boolean).join(' / ');
  }

  function newQuoteSheet(fromRab) {
    const tpls = fromRab ? ['db', 'cf', 'pi'] : Object.keys(S.TEMPLATES);
    W.openSheet(`<form data-form="s-newq" data-rab="${fromRab ? fromRab.id : ''}">${W.head(fromRab ? 'Penawaran dari RAB' : 'Penawaran baru')}
      ${fromRab ? `<div class="s muted">${esc(fromRab.projectName || '')} · ${rp(S.rabTotals(fromRab).grand)}</div>` : ''}
      <label>Jenis penawaran</label>${fromRab ? '' : '<div class="s muted" style="margin:-2px 0 6px">Boleh centang lebih dari satu untuk menggabungkan beberapa jasa dalam satu penawaran. Jenis paling atas yang dicentang jadi jenis utama (jadwal pembayaran &amp; syarat). Cost &amp; Fee tidak bisa digabung.</div>'}
      <div class="pick">${tpls.map((k, i) => `<label class="pickopt"><input type="${fromRab ? 'radio' : 'checkbox'}" name="tpl" value="${k}" ${i === 0 ? 'checked' : ''}><span><b>${esc(S.TEMPLATES[k].label)}</b><small>${esc(S.TEMPLATES[k].subtitle)}${fromRab ? ' · ' + ({ db: 'total per divisi, sudah termasuk overhead & profit', cf: 'material, upah, alat, subkon dari analisa', pi: 'tiap item RAB jadi baris penawaran' }[k]) : ''}</small></span></label>`).join('')}</div>
      ${!fromRab && rabs().length ? `<label>Ambil rincian dari RAB (opsional)</label><select name="rabId"><option value="">— tanpa RAB —</option>${rabs().map((r) => opt(r.id, (r.projectName || 'RAB') + ' · ' + rp(S.rabTotals(r).grand))).join('')}</select>
        <div class="s muted">RAB hanya dipakai untuk Design &amp; Build, Cost &amp; Fee, dan Produksi Interior.</div>` : ''}
      ${W.foot()}</form>`);
  }

  function quoteInfoForm(q) {
    const TPL = S.TEMPLATES[q.tpl];
    W.openSheet(`<form data-form="s-qinfo" data-id="${q.id}">${W.head('Info penawaran')}
      <label>Nomor penawaran</label><input name="number" required value="${esc(q.number)}">
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${esc(q.date)}"></div><div><label>Berlaku (hari)</label><input name="validDays" inputmode="numeric" value="${esc(q.validDays || 14)}"></div></div>
      ${clientFields(q)}
      <label>PIC / jabatan</label><input name="attn" value="${esc(q.attn || '')}" placeholder="mis. Bapak Arif / Owner">
      <label>Alamat</label><input name="address" value="${esc(q.address || '')}">
      <label>Telepon / email</label><input name="contact" value="${esc(q.contact || '')}">
      <label>Nama proyek</label><input name="projectName" value="${esc(q.projectName || '')}">
      <div class="cols"><div><label>Lokasi</label><input name="location" value="${esc(q.location || '')}"></div><div><label>Luas area (m²)</label><input name="area" inputmode="decimal" value="${esc(q.area ? nf(q.area) : '')}"></div></div>
      ${S.hasPv(q) ? `<div class="cols"><div><label>Jadwal kunjungan</label><select name="visitFreq">${Object.entries(S.VFREQ).map(([k, l]) => opt(k, l, (q.visitFreq || 'mingguan') === k)).join('')}</select></div><div><label>Kunjungan pertama</label><input type="date" name="visitStart" value="${esc(q.visitStart || '')}"></div></div>` : ''}
      <label>Jenis bangunan (untuk kalimat lingkup)</label><input name="buildingType" value="${esc(q.buildingType || '')}" placeholder="mis. rumah tinggal 2 lantai">
      ${q.tpl === 'cf' || q.tpl === 'desain' || q.tpl === 'pw' ? '' : '<div class="s muted">Item ber-satuan m² ikut berubah bila luas area diubah.</div>'}
      <div class="cols"><div><label>Penanda tangan</label><input name="signerName" value="${esc(q.signerName || '')}"></div><div><label>Jabatan</label><input name="signerTitle" value="${esc(q.signerTitle || '')}"></div></div>
      ${W.foot()}</form>`);
    void TPL;
  }

  function qItemForm(q, si, ii) {
    const it = ii >= 0 ? q.sections[si].items[ii] : { qty: 1, unit: 'ls', price: 0 };
    const calc = it.calc;
    W.openSheet(`<form data-form="s-qitem" data-id="${q.id}" data-s="${si}" data-i="${ii}">${W.head(ii >= 0 ? 'Ubah item' : 'Item baru')}
      <div class="s muted">${LET[si]}. ${esc(q.sections[si].title)}</div>
      <label>Uraian pekerjaan</label><input name="title" required value="${esc(it.title || '')}">
      <label>Keterangan (baris kecil di bawah uraian)</label><textarea name="desc" rows="2">${esc(it.desc || '')}</textarea>
      <div class="cols"><div><label>${calc ? 'Persen (%)' : 'Volume'}</label><input name="qty" inputmode="decimal" value="${esc(nf(it.qty))}"></div>
      <div><label>Satuan</label><input name="unit" value="${esc(it.unit || '')}" ${calc ? 'readonly' : ''}></div></div>
      ${calc ? `<div class="note">Harga satuan dihitung otomatis dari ${calc === 'fee' ? 'total estimasi biaya proyek (B)' : 'jumlah item B lainnya'}.</div>` : `<label>Harga satuan (Rp)</label><input name="price" class="money" inputmode="numeric" value="${money(it.price)}">`}
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px"><input type="checkbox" name="area" ${it.area ? 'checked' : ''} style="width:auto"> Volume mengikuti luas area penawaran</label>
      ${W.foot(ii >= 0 && !calc ? '<button class="btn danger" type="button" data-act="s-qitem-del">Hapus</button>' : '')}</form>`);
  }

  function secForm(q, si) {
    const s = si >= 0 ? q.sections[si] : { title: '' };
    W.openSheet(`<form data-form="s-sec" data-id="${q.id}" data-i="${si}">${W.head(si >= 0 ? 'Ubah bagian' : 'Bagian baru')}
      <label>Judul bagian</label><input name="title" required value="${esc(s.title)}" placeholder="mis. PEKERJAAN TAMBAHAN">
      ${si >= 0 ? `<div class="actions"><button class="btn sm" type="button" data-act="s-sec-move" data-d="-1">Naikkan</button><button class="btn sm" type="button" data-act="s-sec-move" data-d="1">Turunkan</button></div>` : ''}
      ${W.foot(si >= 0 ? '<button class="btn danger" type="button" data-act="s-sec-del">Hapus bagian</button>' : '')}</form>`);
  }

  function discForm(q) {
    W.openSheet(`<form data-form="s-qdisc" data-id="${q.id}">${W.head('Diskon & PPN')}
      <label>Diskon (Rp)</label><input name="discount" class="money" inputmode="numeric" value="${money(q.discount)}">
      <label>PPN (%)</label><input name="taxPct" inputmode="decimal" value="${esc(q.taxPct ? nf(q.taxPct) : '')}" placeholder="0">
      <div class="s muted">Kosongkan PPN bila harga belum termasuk pajak.</div>${W.foot()}</form>`);
  }

  const ROWDEF = {
    schedule: { title: 'Jadwal pembayaran', cols: [['desc', 'Ketentuan', 3], ['percent', '%', 1]] },
    stages: { title: 'Tahapan pekerjaan', cols: [['name', 'Pekerjaan', 2], ['result', 'Hasil', 3], ['time', 'Waktu', 1.2]] },
    mechanism: { title: 'Mekanisme pembayaran', cols: [['comp', 'Komponen', 1.5], ['when', 'Waktu', 2], ['note', 'Keterangan', 3]] },
  };
  const rowHtml = (def, r = {}) => `<div class="rowed card" style="padding:8px;margin-bottom:6px">${def.cols.map(([k, l]) => `<label style="margin-top:2px">${l}</label>${k === 'percent' ? `<input name="${k}" inputmode="decimal" value="${esc(r[k] != null ? nf(r[k]) : '')}">` : `<textarea name="${k}" rows="${k === 'desc' || k === 'note' || k === 'result' ? 2 : 1}">${esc(r[k] || '')}</textarea>`}`).join('')}
    <div class="actions" style="margin:6px 0 0"><button class="btn sm danger" type="button" data-act="s-row-rm">Hapus baris</button></div></div>`;
  function rowsForm(q, key) {
    const def = ROWDEF[key];
    W.openSheet(`<form data-form="s-rows" data-id="${q.id}" data-k="${key}">${W.head(def.title)}
      <div id="sRows">${(q[key] || []).map((r) => rowHtml(def, r)).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="s-row-add" data-k="${key}">+ Baris</button>${key === 'schedule' ? '<span class="s" id="sPct"></span>' : ''}</div>${W.foot()}</form>`);
    updPct();
  }
  function updPct() {
    const el = $('#sPct'); if (!el) return;
    const sum = [...document.querySelectorAll('#sRows [name=percent]')].reduce((s, i) => s + C.parseDec(i.value), 0);
    el.textContent = 'Total ' + nf(sum) + '%'; el.className = 's ' + (Math.abs(sum - 100) < 0.01 ? 'in' : 'out');
  }

  function textForm(q) {
    const tk = /\{(\w+)\}/g, used = new Set(); let m;
    const src = [q.scope, q.terms, ...(q.mechanism || []).map((x) => x.note)].join('\n');
    while ((m = tk.exec(src))) used.add(m[1]);
    const F = [['workDays', 'Waktu pelaksanaan (hari)', 'hariKerja'], ['designWeeks', 'Waktu desain (minggu)', 'mingguDesain'], ['visits', 'Kunjungan lapangan (kali)', 'kunjungan'], ['maintDays', 'Masa pemeliharaan (hari)', 'pemeliharaan'], ['warrantyMonths', 'Garansi (bulan)', 'garansi'], ['approvalLimit', 'Batas belanja tanpa persetujuan (Rp)', 'batasBelanja']].filter((x) => used.has(x[2]));
    W.openSheet(`<form data-form="s-qtext" data-id="${q.id}">${W.head('Lingkup, syarat & ketentuan')}
      ${F.length ? `<div class="cols">${F.map(([k, l]) => `<div><label>${l}</label><input name="${k}" ${k === 'approvalLimit' ? 'class="money"' : ''} inputmode="numeric" value="${k === 'approvalLimit' ? money(q[k]) : esc(q[k] || '')}"></div>`).join('')}</div>` : ''}
      <label>Lingkup pekerjaan</label><textarea name="scope" rows="5">${esc(q.scope || '')}</textarea>
      <label>Catatan di bawah tabel biaya</label><textarea name="tableNote" rows="2">${esc(q.tableNote != null ? q.tableNote : S.TEMPLATES[q.tpl].tableNote || '')}</textarea>
      <label>Syarat &amp; ketentuan</label><textarea name="terms" rows="14" style="font-size:13px">${esc(q.terms || '')}</textarea>
      <div class="note">Format: baris "1. Judul pasal", lalu butir "a. isi". Kata dalam kurung kurawal seperti {kota} atau {hariKerja} diisi otomatis dari kolom di atas.</div>
      <div class="actions"><button class="btn sm" type="button" data-act="s-terms-reset">Kembalikan S&amp;K bawaan</button></div>
      ${W.foot()}</form>`);
  }

  async function approveQuote(q) {
    if (q.projectId && W.byId(q.projectId) && !W.byId(q.projectId).deleted) {
      await W.save('quote', Object.assign({}, q, { status: 'disetujui' })); W.render(); return W.toast('Penawaran disetujui');
    }
    const P = S.projectFromQuote(q);
    if (!P.contract) return W.toast('Nilai penawaran masih 0');
    if (S.hasPv(q) && !P.visitPlan) return W.toast('Belum ada item bersatuan "kunjungan" di penawaran');
    if (!confirm(q.tpl === 'pv' || (S.hasPv(q) && S.tplsOf(q).length > 1) ? `Buat proyek "${q.projectName || q.client}" — pengawasan ${P.visitPlan.count} kunjungan × ${rp(P.visitPlan.rate)} (total ${rp(P.contract)})? Tagihan dibuat per kunjungan dari Widemp Proyek.` : `Buat proyek "${q.projectName || q.client}" dengan nilai kontrak ${rp(P.contract)} dan ${P.terms.length} termin?`)) return;
    const clientId = q.clientId || await ensureClient(q.client);
    const p = await W.save('project', {
      name: q.projectName || q.client || q.number, client: q.client || '', attn: q.attn || '', address: q.address || '', service: S.TEMPLATES[q.tpl].label,
      progress: 0, contract: P.contract, status: 'aktif', createdAt: Date.now(), quoteId: q.id, clientId, location: q.location || '', visitPlan: P.visitPlan || undefined,
      note: `Dari penawaran ${q.number}` + (q.tpl === 'cf' ? ' (nilai kontrak = fee jasa; biaya proyek dibayar sesuai realisasi)' : q.tpl === 'pv' ? ` (pengawasan ${P.visitPlan.count} kunjungan × ${rp(P.visitPlan.rate)}, ditagih per kunjungan)` : ''),
    });
    for (let i = 0; i < P.terms.length; i++) await W.save('term', { projectId: p.id, no: i + 1, label: P.terms[i].label, percent: P.terms[i].percent, fixed: P.terms[i].fixed != null ? P.terms[i].fixed : null, billed: false, dueDate: '', note: P.terms[i].note || '' });
    await W.save('quote', Object.assign({}, q, { status: 'disetujui', projectId: p.id, clientId, approvedAt: C.isoDate() }));
    if (q.rabId && W.byId(q.rabId)) await saveRab(Object.assign({}, W.byId(q.rabId), { projectId: p.id }));
    W.toast('Proyek dibuat di Keuangan');
    W.ui.qid = null; W.ui.tab = 'proj'; W.ui.pid = p.id; history.pushState({ pid: p.id }, ''); W.render(); window.scrollTo(0, 0);
  }

  /* ---------- RAB: detail ---------- */
  function vRabDetail() {
    const r = W.byId(W.ui.rid);
    if (!r || r.deleted) { W.ui.rid = null; return vQuotes(); }
    const T = S.rabTotals(r), view = W.ui.rView || (window.innerWidth >= 900 ? 'grid' : 'item');
    const canShare = !!(navigator.canShare && navigator.share);
    let body = '';
    if (view === 'grid') body = vRabGrid(r);
    else if (view === 'rap') body = vRabRap(r);
    else if (view === 'item') {
      body = T.divs.length ? T.divs.map((g) => `<div class="sech"><b>${esc(g.name)}</b><span class="muted s">${rp(g.total)}</span></div>
        ${g.rooms.map((rm) => `${rm.name ? `<div class="subh"><b>${esc(rm.name)}</b><span class="muted s">${rp(rm.total)}</span><button class="linkbtn" data-act="s-room-ren" data-k="${esc(rm.name)}">Ganti nama</button></div>` : ''}${rm.items.map((it) => { const idx = r.items.findIndex((x) => x.id === it.id); return `<div class="row click" data-act="s-ritem" data-i="${idx}"><div class="grow"><div class="t">${esc(it.desc || '(tanpa uraian)')}${it.ahspId ? '' : ' <span class="badge">manual</span>'}</div>
          <div class="s">${nf(it.qty)} ${esc(it.unit || '')} × ${rp(it.price)}${it.remark ? ' · ' + esc(it.remark) : ''}</div></div><div class="amt">${rp(it.total)}</div></div>`; }).join('')}`).join('')}`).join('')
        : '<div class="empty">Belum ada item.<br>Ketuk + lalu pilih analisa dan isi volume.</div>';
    } else if (view === 'div') {
      body = T.divs.map((g, i) => `<div class="row"><div class="grow"><div class="t">${i + 1}. ${esc(g.name)}</div><div class="bar"><i style="width:${Math.round(g.pct)}%"></i></div></div><div class="amt">${rp(g.total)}<div class="s muted">${nf(Math.round(g.pct * 100) / 100)}%</div></div></div>${g.rooms.filter((rm) => rm.name).map((rm) => `<div class="row" style="padding-left:16px"><div class="grow s">${esc(rm.name)}</div><div class="amt s">${rp(rm.total)}</div></div>`).join('')}`).join('') || '<div class="empty">Belum ada item.</div>';
    } else {
      const R = S.rabResources(r);
      body = `<div class="grid" style="margin-bottom:10px">${Object.keys(S.KINDS).filter((k) => R.by[k]).map((k) => `<div class="stat"><div class="l">${S.KINDS[k]}</div><div class="v" style="font-size:15px">${rp(R.by[k])}</div></div>`).join('')}</div>` +
        (R.list.length ? R.list.map((x) => `<div class="row"><div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${S.KINDS[x.kind] || x.kind} · ${nf(Math.round(x.qty * 100) / 100)} ${esc(x.unit)} × ${rp(x.price)}</div></div><div class="amt">${rp(x.cost)}</div></div>`).join('') : '<div class="empty">Belum ada item dari analisa.</div>') +
        (R.by.subkon && R.list.every((x) => x.kind !== 'subkon') ? '' : '');
    }
    const stale = staleCount(r);
    return `
    <div class="actions" style="margin-top:0"><button class="btn sm" data-act="back">← Kembali</button><button class="btn sm" data-act="s-r-info">Ubah info</button><button class="btn sm" data-act="s-r-dup">Duplikat / versi baru</button>${r.projectId && !r.final && !r.cco ? '<button class="btn sm" data-act="s-r-final">Tetapkan RAB final</button>' : ''}${r.final || r.cco ? '<button class="btn sm" data-act="s-r-cco">Buat versi tambah/kurang</button>' : ''}</div>
    ${r.final ? '<div class="note">RAB final (disepakati' + (r.finalAt ? ' ' + W.fmtDate(r.finalAt) : '') + ') terkunci sebagai nilai kontrak awal. Pekerjaan tambah/kurang dibuat lewat <b>Buat versi tambah/kurang</b>; aplikasi pemantau proyek membandingkan keduanya per item.</div>' : ''}
    <h2 style="margin-top:0">${esc(r.projectName || 'RAB')} <span class="badge">${esc(r.version || 'V1.0')}</span>${r.final ? ' <span class="badge ok">FINAL · kontrak</span>' : ''}${r.cco ? ' <span class="badge bill">Tambah/kurang</span>' : ''}</h2>
    <div class="muted" style="margin-bottom:10px">${esc(r.client || 'Tanpa klien')}${r.location ? ' · ' + esc(r.location) : ''} · ${W.fmtDate(r.date)}</div>
    <div class="grid g4">
      <div class="stat"><div class="l">Subtotal BOQ</div><div class="v">${rp(T.subtotal)}</div></div>
      <div class="stat"><div class="l">Overhead ${nf(r.ohPct || 0)}% + profit ${nf(r.profitPct || 0)}%</div><div class="v">${rp(T.overhead + T.profit)}</div></div>
      <div class="stat"><div class="l">Pajak ${nf(r.taxPct || 0)}%</div><div class="v">${rp(T.tax)}</div></div>
      <div class="stat"><div class="l">Grand total</div><div class="v">${rp(T.grand)}</div></div></div>
    <div class="actions">
      <button class="btn primary" data-act="s-rpdf" data-m="dl">Unduh PDF</button>
      ${canShare ? '<button class="btn" data-act="s-rpdf" data-m="share">Bagikan</button>' : ''}
      ${W.DS.isConnected() ? '<button class="btn" data-act="s-rpdf" data-m="drive">Simpan ke Drive</button>' : ''}
      <button class="btn" data-act="s-r-quote">Buat penawaran</button>
      <button class="btn sm" data-act="s-r-cost">Overhead, profit &amp; catatan</button></div>
    ${stale ? `<div class="note">${stale} item memakai harga lama dari database. <button class="linkbtn" data-act="s-r-refresh">Perbarui harga</button></div>` : ''}
    <div class="seg sm" style="margin:12px 0 10px"><button data-act="s-rview" data-k="grid" class="${view === 'grid' ? 'on in' : ''}">Spreadsheet</button><button data-act="s-rview" data-k="item" class="${view === 'item' ? 'on in' : ''}">Item</button><button data-act="s-rview" data-k="div" class="${view === 'div' ? 'on in' : ''}">Rekap divisi</button><button data-act="s-rview" data-k="res" class="${view === 'res' ? 'on in' : ''}">Material &amp; upah</button><button data-act="s-rview" data-k="rap" class="${view === 'rap' ? 'on in' : ''}">RAP &amp; margin</button></div>
    ${view === 'grid' || view === 'rap' ? body : `<div class="card">${body}</div>`}
    ${r.projectId && W.byId(r.projectId) && !W.byId(r.projectId).deleted ? `<div class="actions"><button class="btn sm" data-act="open-project" data-id="${r.projectId}">Buka proyek</button></div>` : ''}
    <div class="actions"><button class="btn sm danger" data-act="s-r-del">Hapus RAB</button></div>
    ${view === 'item' && !r.final ? '<button class="fab" data-act="s-ritem" data-i="-1" aria-label="Tambah item">+</button>' : ''}`;
  }
  function staleCount(r) {
    const pm = prices();
    return (r.items || []).filter((it) => { const a = it.ahspId && W.byId(it.ahspId); return a && !a.deleted && !it.manualPrice && S.snapshot(a, pm).price !== Number(it.price); }).length;
  }

  function rabInfoForm(r) {
    const d = r || { date: C.isoDate(), version: 'V1.0', ohPct: cfg().rabOh != null ? cfg().rabOh : 5, profitPct: cfg().rabProfit != null ? cfg().rabProfit : 10, location: cfg().city || 'Cianjur' };
    W.openSheet(`<form data-form="s-rinfo" data-id="${r ? r.id : ''}">${W.head(r ? 'Info RAB' : 'RAB baru')}
      <label>Nama proyek</label><input name="projectName" required value="${esc(d.projectName || '')}">
      ${clientFields(d)}
      <label>Lokasi</label><input name="location" value="${esc(d.location || '')}">
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" value="${esc(d.date || C.isoDate())}"></div><div><label>Versi</label><input name="version" value="${esc(d.version || 'V1.0')}"></div></div>
      <label>Proyek di Keuangan (opsional)</label><select name="projectId"><option value="">— belum ada —</option>${W.of('project').map((p) => opt(p.id, p.name, p.id === d.projectId)).join('')}</select>
      ${r ? '' : `<div class="cols"><div><label>Overhead / contingency (%)</label><input name="ohPct" inputmode="decimal" value="${esc(nf(d.ohPct))}"></div><div><label>Profit / fee (%)</label><input name="profitPct" inputmode="decimal" value="${esc(nf(d.profitPct))}"></div></div>`}
      ${W.foot()}</form>`);
  }
  function rabCostForm(r) {
    W.openSheet(`<form data-form="s-rcost" data-id="${r.id}">${W.head('Overhead, profit & catatan')}
      <div class="cols"><div><label>Contingency / overhead (%)</label><input name="ohPct" inputmode="decimal" value="${esc(nf(r.ohPct || 0))}"></div><div><label>Profit / fee (%)</label><input name="profitPct" inputmode="decimal" value="${esc(nf(r.profitPct || 0))}"></div></div>
      <label>Pajak (%)</label><input name="taxPct" inputmode="decimal" value="${esc(r.taxPct ? nf(r.taxPct) : '')}" placeholder="0">
      <label>Catatan / asumsi (tercetak di PDF)</label><textarea name="notes" rows="5" placeholder="Spesifikasi, asumsi, pekerjaan yang termasuk / tidak termasuk">${esc(r.notes || '')}</textarea>
      ${W.foot()}</form>`);
  }

  function ahspOptions(sel, q) {
    const pm = prices(), words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    let list = W.of('ahsp').filter((a) => a.id === sel || words.every((w) => (a.name + ' ' + (a.code || '') + ' ' + (a.division || '')).toLowerCase().includes(w)));
    const more = list.length > 250; if (more) list = list.filter((a) => a.id === sel).concat(list.filter((a) => a.id !== sel).slice(0, 250));
    const groups = {};
    list.forEach((a) => { const g = (a.group === 'interior' ? 'Interior · ' : '') + (a.division || 'Lain-lain'); (groups[g] = groups[g] || []).push(a); });
    return Object.keys(groups).sort((a, b) => a.localeCompare(b)).map((g) => `<optgroup label="${esc(g)}">${groups[g].sort((a, b) => a.name.localeCompare(b.name)).map((a) => opt(a.id, `${a.name} (${a.unit}) · ${rp(S.ahspCalc(a, pm).total)}`, a.id === sel)).join('')}</optgroup>`).join('') + (more ? '<option disabled>… ketik kata kunci untuk mempersempit</option>' : '');
  }
  function rItemForm(r, idx) {
    const it = idx >= 0 ? r.items[idx] : { qty: '', division: W.ui.lastDiv || 'Persiapan' };
    W.openSheet(`<form data-form="s-ritem" data-id="${r.id}" data-i="${idx}">${W.head(idx >= 0 ? 'Ubah item RAB' : 'Item RAB baru')}
      <label>Analisa harga satuan</label><input type="search" id="ahQ" placeholder="Cari analisa, mis. plafon gypsum / cat tembok / downlight" autocomplete="off" style="margin-bottom:6px"><select name="ahspId"><option value="">— manual / lump sum —</option>${ahspOptions(it.ahspId)}</select>
      <div class="cols"><div><label>Divisi</label><select name="division">${S.DIVISIONS.map((d) => opt(d, d, d === it.division)).join('')}</select></div><div><label>Satuan</label><input name="unit" value="${esc(it.unit || '')}"></div></div>
      <label>Ruangan / sub bab (opsional)</label><input name="room" list="roomList" value="${esc(it.room != null ? it.room : (idx < 0 ? W.ui.lastRoom || '' : ''))}" placeholder="mis. Kamar Tidur Utama, Dapur" autocomplete="off">
      <datalist id="roomList">${[...new Set((r.items || []).map((x) => (x.room || '').trim()).filter(Boolean).concat(ROOMS))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <label>Uraian / item</label><input name="desc" required value="${esc(it.desc || '')}">
      <label>Spesifikasi (opsional)</label><input name="spec" value="${esc(it.spec || '')}" placeholder="mis. merk / tipe / ukuran">
      <label>Volume — boleh rumus, mis. 4*3,5*0,3 atau =B3*2 (nomor baris)</label><input name="qty" inputmode="text" value="${esc(it.qtyF && RF() ? '=' + RF().toAddress(it.qtyF, new Map((r.items || []).map((x, i) => [x.id, i]))) : it.qtyExpr || (it.qty !== '' && it.qty != null ? nf(it.qty) : ''))}" autocomplete="off"><div class="s" id="qtyOut"></div>
      <label>Harga satuan (Rp)</label><input name="price" class="money" inputmode="numeric" value="${money(it.price)}">
      <div class="s muted" id="priceNote"></div>
      <div id="compBox"></div>
      <label>Keterangan (remarks)</label><input name="remark" value="${esc(it.remark || '')}">
      <div class="stat" style="margin-top:10px"><div class="v" id="rTotal"></div></div>
      ${W.foot(idx >= 0 ? '<button class="btn danger" type="button" data-act="s-ritem-del">Hapus</button>' : '')}</form>`);
    const f = $('form[data-form=s-ritem]');
    f.dataset.manual = it.manualPrice ? '1' : '';
    rItemRefresh(f, false);
  }
  const ROOMS = ['Ruang Tamu', 'Ruang Keluarga', 'Ruang Makan', 'Dapur', 'Kamar Tidur Utama', 'Kamar Tidur Anak', 'Kamar Tidur Tamu', 'Kamar Mandi', 'Ruang Kerja', 'Mushola', 'Foyer', 'Teras', 'Carport', 'Area Laundry'];
  function rItemRefresh(f, fromAhsp) {
    const a = f.ahspId.value ? W.byId(f.ahspId.value) : null;
    const box = $('#compBox', f), note = $('#priceNote', f);
    if (a) {
      const k = S.ahspCalc(a, prices());
      if (fromAhsp) { f.desc.value = a.name; f.unit.value = a.unit; f.division.value = S.DIVISIONS.includes(a.division) ? a.division : 'Custom'; f.price.value = money(k.total); f.dataset.manual = ''; }
      box.innerHTML = `<div class="mini">${k.lines.map((l) => `<div><span>${esc(l.name)}${l.empty ? ' <b class="out">harga 0</b>' : ''}</span><span>${cf4(l.coef)} ${esc(l.unit)}</span><span>${rp(l.total)}</span></div>`).join('')}
        <div class="tot"><span>Harga analisa</span><span></span><span>${rp(k.total)}</span></div></div>`;
      note.textContent = C.parseNum(f.price.value) !== k.total ? 'Harga diubah manual (berbeda dari analisa).' : k.empties ? `${k.empties} komponen belum ada harganya. Isi di tab Data → Harga.` : '';
    } else { box.innerHTML = ''; note.textContent = ''; }
    let q = evalQty(f.qty.value);
    if (RF() && RF().isFormula(f.qty.value)) { const r0 = W.byId(f.dataset.id), it0 = (r0.items || [])[Number(f.dataset.i)] || {}; const rr = deep(r0); const tmp = { id: it0.id || '__new', qtyF: RF().toInternal(f.qty.value.trim().slice(1), rr.items.map((x) => x.id)), price: 0 };
      const i0 = Number(f.dataset.i); if (i0 >= 0) rr.items[i0] = Object.assign({}, rr.items[i0], tmp); else rr.items.push(tmp); RF().evalRab(rr); const t2 = rr.items.find((x) => x.id === tmp.id); q = t2.qtyErr ? NaN : t2.qty;
      $('#qtyOut', f).textContent = t2.qtyErr ? 'Rumus: ' + t2.qtyErr : '= ' + nf(q) + ' ' + f.unit.value; }
    else $('#qtyOut', f).textContent = Number.isNaN(q) ? 'Rumus tidak valid' : isExpr(f.qty.value) ? '= ' + nf(q) + ' ' + f.unit.value : '';
    $('#rTotal', f).textContent = 'Jumlah ' + rp(Math.round((Number.isNaN(q) ? 0 : q) * C.parseNum(f.price.value)));
  }

  function rabPdfSheet(r) {
    W.openSheet(`<form data-form="s-rpdf" data-id="${r.id}" data-m="${W.ui._rpdfMode || 'dl'}">${W.head('PDF RAB / BOQ')}
      <div class="s muted">Halaman RAB/BOQ dan rekap per divisi selalu disertakan.</div>
      <label class="chk"><input type="checkbox" name="composition" ${cfg().rabPdfComp ? 'checked' : ''}> Tampilkan komposisi biaya (material / upah / alat) di bawah rekap</label>
      <label class="chk"><input type="checkbox" name="analysis" ${cfg().rabPdfAnalysis ? 'checked' : ''}> Lampirkan analisa harga satuan</label>
      <label class="chk"><input type="checkbox" name="resources" ${cfg().rabPdfRes ? 'checked' : ''}> Lampirkan rekap kebutuhan material &amp; upah</label>
      <div class="s muted">Untuk klien biasanya cukup tanpa lampiran. Lampiran berguna untuk tim lapangan dan belanja material.</div>
      <div class="actions" style="margin-top:16px"><button class="btn primary" type="submit">Buat PDF</button><button class="btn" type="button" data-act="close">Batal</button></div></form>`);
  }

  /* =============== TAB DATA =============== */
  function vData() {
    const seg = W.ui.dataSeg || 'client';
    const tabs = [['client', 'Klien'], ['price', 'Harga'], ['ahsp', 'Analisa'], ['set', 'Pengaturan']];
    const head = `<div class="seg sm" style="margin-bottom:12px">${tabs.map(([k, l]) => `<button data-act="s-dseg" data-k="${k}" class="${seg === k ? 'on in' : ''}">${l}</button>`).join('')}</div>`;
    if (seg === 'set') return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> Pengaturan</div>` + head + W.vSettings();
    return `<div class="kcrumb" style="margin-top:8px">Keuangan <span>/</span> Data &amp; Pengaturan</div><h2>Database</h2>${head}` + (seg === 'client' ? vClients() : seg === 'price' ? vPrices() : vAhsp());
  }
  function vClients() {
    const q = (W.ui.dq || '').toLowerCase();
    const list = clients().filter((c) => !q || [c.name, c.pic, c.address, c.phone].join(' ').toLowerCase().includes(q));
    const projs = W.of('project'), qs = W.of('quote');
    return `<div class="filters"><input type="search" id="sDq" placeholder="Cari klien…" value="${esc(W.ui.dq || '')}"></div>
      <div class="card">${list.length ? list.map((c) => {
        const np = projs.filter((p) => p.clientId === c.id || (p.client || '').toLowerCase() === c.name.toLowerCase()).length;
        const nq = qs.filter((x) => x.clientId === c.id || (x.client || '').toLowerCase() === c.name.toLowerCase()).length;
        return `<div class="row click" data-act="s-client" data-id="${c.id}"><div class="grow"><div class="t">${esc(c.name)}</div>
        <div class="s">${esc([c.pic, c.phone, c.address].filter(Boolean).join(' · ') || '-')}</div></div><div class="amt s">${np} proyek<br>${nq} penawaran</div></div>`; }).join('')
        : '<div class="empty">Belum ada klien.</div>'}</div>
      <div class="actions"><button class="btn sm" data-act="s-client-import">Ambil klien dari proyek yang ada</button></div>
      <button class="fab" data-act="s-client" aria-label="Klien baru">+</button>`;
  }
  function clientForm(c) {
    const d = c || {};
    W.openSheet(`<form data-form="s-client" data-id="${c ? c.id : ''}">${W.head(c ? 'Ubah klien' : 'Klien baru')}
      <label>Nama klien / perusahaan</label><input name="name" required value="${esc(d.name || '')}">
      <div class="cols"><div><label>PIC</label><input name="pic" value="${esc(d.pic || '')}"></div><div><label>Jabatan</label><input name="title" value="${esc(d.title || '')}"></div></div>
      <div class="cols"><div><label>Telepon / WhatsApp</label><input name="phone" inputmode="tel" value="${esc(d.phone || '')}"></div><div><label>Email</label><input name="email" inputmode="email" value="${esc(d.email || '')}"></div></div>
      <label>Alamat</label><input name="address" value="${esc(d.address || '')}">
      <label>Sumber / catatan</label><input name="note" value="${esc(d.note || '')}" placeholder="mis. referensi Pak Asep, Instagram">
      ${W.foot(c ? '<button class="btn danger" type="button" data-act="s-client-del" data-id="' + c.id + '">Hapus</button>' : '')}</form>`);
  }

  function vPrices() {
    const k = W.ui.pk || '', q = (W.ui.dq || '').toLowerCase();
    const all = W.of('price');
    const list = all.filter((p) => (!k || p.kind === k) && (!q || p.name.toLowerCase().includes(q))).sort((a, b) => Object.keys(S.KINDS).indexOf(a.kind) - Object.keys(S.KINDS).indexOf(b.kind) || a.name.localeCompare(b.name));
    const empty = all.filter((p) => !Number(p.price)).length;
    return `<div class="note" style="margin-top:0">Harga wilayah <b>${esc(cfg().region || cfg().city || 'Cianjur')}</b>${cfg().priceDate ? ' · diperbarui ' + W.fmtDate(cfg().priceDate) : ''}. ${empty ? `<b class="out">${empty} harga belum diisi.</b>` : 'Semua harga sudah terisi.'}</div>
      <div class="filters"><select id="sPk"><option value="">Semua jenis</option>${Object.keys(S.KINDS).map((x) => opt(x, S.KINDS[x], x === k)).join('')}</select><input type="search" id="sDq" placeholder="Cari…" value="${esc(W.ui.dq || '')}"></div>
      ${list.length > 300 ? `<div class="s muted" style="margin:4px 2px">Menampilkan 300 dari ${list.length} harga — ketik di kolom cari untuk menemukan yang lain.</div>` : ''}
      <div class="card">${list.slice(0, 300).map((p) => `<div class="row click" data-act="s-price" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${S.KINDS[p.kind] || p.kind}${p.unit ? ' · per ' + esc(p.unit) : ''}</div></div>
        <div class="amt ${Number(p.price) ? '' : 'out'}">${Number(p.price) ? rp(p.price) : 'belum diisi'}</div></div>`).join('') || '<div class="empty">Tidak ada data.</div>'}</div>
      <div class="actions"><button class="btn sm" data-act="s-price-paste">Tempel dari Excel</button><button class="btn sm" data-act="s-price-csv">Ekspor ke Excel (CSV)</button></div>
      <button class="fab" data-act="s-price" aria-label="Harga baru">+</button>`;
  }
  function priceForm(p) {
    const d = p || { kind: W.ui.pk || 'material' };
    const used = p ? W.of('ahsp').filter((a) => (a.comps || []).some((x) => x.priceId === p.id)) : [];
    W.openSheet(`<form data-form="s-price" data-id="${p ? p.id : ''}">${W.head(p ? 'Ubah harga' : 'Harga baru')}
      <label>Nama</label><input name="name" required value="${esc(d.name || '')}">
      <div class="cols"><div><label>Jenis</label><select name="kind">${Object.keys(S.KINDS).map((x) => opt(x, S.KINDS[x], x === d.kind)).join('')}</select></div><div><label>Satuan</label><input name="unit" required value="${esc(d.unit || '')}" placeholder="kg, m³, OH, bh"></div></div>
      <label>Harga (Rp)</label><input name="price" class="money" inputmode="numeric" value="${money(d.price)}">
      <label>Catatan (toko / merk)</label><input name="note" value="${esc(d.note || '')}">
      ${used.length ? `<div class="s muted">Dipakai di ${used.length} analisa: ${esc(used.slice(0, 4).map((a) => a.name).join('; '))}${used.length > 4 ? '…' : ''}</div>` : ''}
      ${W.foot(p ? '<button class="btn danger" type="button" data-act="s-price-del" data-id="' + p.id + '">Hapus</button>' : '')}</form>`);
  }
  function pasteForm() {
    W.openSheet(`<form data-form="s-paste">${W.head('Tempel harga dari Excel')}
      <div class="s muted">Salin kolom dari Excel lalu tempel di sini. Urutan kolom: <b>nama · satuan · harga</b> (kolom ke-4 jenis: material / upah / alat / subkon, opsional). Nama yang sudah ada diperbarui harganya; nama baru ditambahkan.</div>
      <textarea name="data" rows="10" placeholder="Semen Portland (PC)\tkg\t1.450&#10;Pasir pasang\tm³\t285000&#10;Tukang batu\tOH\t130000\tupah"></textarea>
      <label class="chk"><input type="checkbox" name="stamp" checked> Catat tanggal pembaruan harga hari ini</label>
      ${W.foot()}</form>`);
  }
  async function applyPaste(text, stamp) {
    const list = W.of('price'); let up = 0, add = 0, bad = 0;
    for (const raw of String(text).split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const cols = raw.split(/\t|;/).map((s) => s.trim());
      if (cols.length < 3) { bad++; continue; }
      const [name, unit, priceS, kindS] = cols, price = C.parseNum(priceS);
      if (!name || !price) { bad++; continue; }
      const kind = Object.keys(S.KINDS).find((k) => (kindS || '').toLowerCase().startsWith(k)) || '';
      const ex = list.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (ex) { await W.save('price', Object.assign({}, ex, { price, unit: unit || ex.unit, kind: kind || ex.kind })); up++; }
      else { await W.save('price', { name, unit, price, kind: kind || (/^(OH|hari)$/i.test(unit) ? 'upah' : 'material') }); add++; }
    }
    if (stamp && (up || add)) await W.save('config', Object.assign({}, W.R.get('config') || {}, { id: 'config', priceDate: C.isoDate() }));
    return { up, add, bad };
  }
  function exportCsv() {
    const rows = [['Nama', 'Satuan', 'Harga', 'Jenis']].concat(W.of('price').map((p) => [p.name, p.unit, p.price || 0, p.kind]));
    const csv = '﻿' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv' }), `harga-widemp-${C.isoDate()}.csv`);
  }

  function vAhsp() {
    const q = (W.ui.dq || '').toLowerCase(), g = W.ui.ag || '', pm = prices();
    const list = W.of('ahsp').filter((a) => (!g || a.group === g) && (!q || a.name.toLowerCase().includes(q)));
    const divs = {};
    list.forEach((a) => { (divs[a.division || 'Lain-lain'] = divs[a.division || 'Lain-lain'] || []).push(a); });
    const ord = (d) => { const i = S.DIVISIONS.indexOf(d); return i < 0 ? 99 : i; };
    return `<div class="filters"><select id="sAg"><option value="">Bangunan &amp; interior</option>${opt('bangunan', 'Bangunan / arsitektur', g === 'bangunan')}${opt('interior', 'Interior / furnitur', g === 'interior')}</select><input type="search" id="sDq" placeholder="Cari analisa…" value="${esc(W.ui.dq || '')}"></div>
      ${list.length > 400 && !q ? `<div class="s muted" style="margin:6px 2px">${list.length} analisa · ditampilkan 25 per divisi — ketik di kolom cari untuk menemukan yang lain.</div>` : ''}${Object.keys(divs).sort((a, b) => ord(a) - ord(b)).map((d) => `<div class="sech" style="margin-top:12px"><b>${esc(d)}</b> <span class="muted s">${divs[d].length}</span></div><div class="card">${divs[d].sort((a, b) => a.name.localeCompare(b.name)).slice(0, list.length > 400 && !q ? 25 : 1e9).map((a) => {
        const k = S.ahspCalc(a, pm);
        return `<div class="row click" data-act="s-ahsp" data-id="${a.id}"><div class="grow"><div class="t">${esc(a.name)}</div><div class="s">per ${esc(a.unit)} · ${a.source === 'PUPR' ? 'AHSP PUPR' : 'analisa sendiri'} · ${(a.comps || []).length} komponen${k.empties ? ` · <span class="out">${k.empties} harga kosong</span>` : ''}</div></div><div class="amt">${rp(k.total)}</div></div>`; }).join('')}</div>`).join('') || '<div class="card"><div class="empty">Tidak ada analisa.</div></div>'}
      <div class="muted" style="font-size:12px">Koefisien AHSP PUPR (SNI) untuk pekerjaan umum. Analisa bertanda “sendiri” adalah perkiraan awal: cek dan sesuaikan dengan kebiasaan lapangan Anda.</div>
      <button class="fab" data-act="s-ahsp" aria-label="Analisa baru">+</button>`;
  }
  const compRow = (x = {}) => `<div class="comprow"><select name="c_price">${priceOptions(x.priceId)}</select><input name="c_coef" inputmode="decimal" placeholder="koef." value="${esc(x.coef != null ? cf4(x.coef) : '')}"><button class="btn sm danger" type="button" data-act="s-comp-rm">✕</button></div>`;
  function priceOptions(sel) {
    const list = W.of('price');
    return '<option value="">— pilih —</option>' + Object.keys(S.KINDS).map((k) => `<optgroup label="${S.KINDS[k]}">${list.filter((p) => p.kind === k).sort((a, b) => a.name.localeCompare(b.name)).map((p) => opt(p.id, p.unit ? `${p.name} (${p.unit})` : p.name, p.id === sel)).join('')}</optgroup>`).join('');
  }
  function ahspForm(a) {
    const d = a || { group: W.ui.ag || 'bangunan', division: 'Custom', source: 'Sendiri', overhead: 0, comps: [{}, {}] };
    W.openSheet(`<form data-form="s-ahsp" data-id="${a ? a.id : ''}">${W.head(a ? 'Analisa harga satuan' : 'Analisa baru')}
      <label>Nama pekerjaan</label><input name="name" required value="${esc(d.name || '')}">
      <div class="cols"><div><label>Satuan</label><input name="unit" required value="${esc(d.unit || '')}"></div><div><label>Divisi</label><select name="division">${S.DIVISIONS.map((x) => opt(x, x, x === d.division)).join('')}</select></div></div>
      <div class="cols"><div><label>Kelompok</label><select name="group">${opt('bangunan', 'Bangunan / arsitektur', d.group !== 'interior')}${opt('interior', 'Interior / furnitur', d.group === 'interior')}</select></div><div><label>Sumber koefisien</label><select name="source">${opt('PUPR', 'AHSP PUPR', d.source === 'PUPR')}${opt('Sendiri', 'Analisa sendiri', d.source !== 'PUPR')}</select></div></div>
      <label>Komponen (bahan / upah / alat) dan koefisien per ${esc(d.unit || 'satuan')}</label>
      <div id="comps">${(d.comps || []).map(compRow).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="s-comp-add">+ Komponen</button></div>
      <label>Overhead &amp; profit dalam analisa (%)</label><input name="overhead" inputmode="decimal" value="${esc(nf(d.overhead || 0))}">
      <div class="s muted">Biarkan 0 bila overhead &amp; profit dihitung di ringkasan RAB (agar tidak dobel).</div>
      <div class="stat" style="margin-top:10px"><div class="v" id="aTotal"></div></div>
      ${W.foot(a ? '<button class="btn" type="button" data-act="s-ahsp-dup" data-id="' + a.id + '">Duplikat</button><button class="btn danger" type="button" data-act="s-ahsp-del" data-id="' + a.id + '">Hapus</button>' : '')}</form>`);
    updAhspTotal();
  }
  function readComps(f) {
    return [...f.querySelectorAll('.comprow')].map((r) => ({ priceId: r.querySelector('[name=c_price]').value, coef: C.parseDec(r.querySelector('[name=c_coef]').value) })).filter((x) => x.priceId && x.coef);
  }
  function updAhspTotal() {
    const f = $('form[data-form=s-ahsp]'); if (!f) return;
    const k = S.ahspCalc({ comps: readComps(f), overhead: C.parseDec(f.overhead.value) }, prices());
    $('#aTotal').textContent = 'Harga satuan ' + rp(k.total) + (k.by.material || k.by.upah ? ` (material ${rp(k.by.material)} · upah ${rp(k.by.upah)})` : '');
  }

  function settingsCard() {
    const c = cfg();
    return `<h2>Penawaran &amp; RAB</h2><div class="card">
      <div class="cols"><div><label>Penanda tangan penawaran</label><input id="qSigner" value="${esc(c.signerName || c.accName || '')}"></div><div><label>Jabatan</label><input id="qTitle" value="${esc(c.signerTitle || 'Principal Architect')}"></div></div>
      <div class="cols"><div><label>Alamat kantor (kaki halaman)</label><input id="qAddr" value="${esc(c.address || '')}"></div><div><label>Instagram</label><input id="qIg" value="${esc(c.instagram || '')}" placeholder="@widemp.atelier"></div></div>
      <div class="cols"><div><label>Awalan nomor penawaran</label><input id="qPrefix" value="${esc(c.qtnPrefix || 'QTN/WA')}"></div><div><label>Wilayah harga</label><input id="qRegion" value="${esc(c.region || c.city || 'Cianjur')}"></div></div>
      <div class="cols"><div><label>Overhead RAB bawaan (%)</label><input id="qOh" inputmode="decimal" value="${esc(nf(c.rabOh != null ? c.rabOh : 5))}"></div><div><label>Profit RAB bawaan (%)</label><input id="qProfit" inputmode="decimal" value="${esc(nf(c.rabProfit != null ? c.rabProfit : 10))}"></div></div>
      <div class="s muted" style="margin-top:6px">Contoh nomor: ${esc(C.docNumber(qPrefix('desain'), 1, C.isoDate()))} · ${esc(C.docNumber(qPrefix('db'), 1, C.isoDate()))}</div>
      <div class="actions"><button class="btn sm primary" data-act="s-save-set">Simpan</button></div></div>`;
  }

  function projectLinks(p) {
    const q = W.of('quote').filter((x) => x.projectId === p.id), r = W.of('rab').filter((x) => x.projectId === p.id);
    if (!q.length && !r.length) return '';
    return `<div class="actions">${q.map((x) => `<button class="btn sm" data-act="s-open-q" data-id="${x.id}">Penawaran ${esc(x.number)}</button>`).join('')}${r.map((x) => `<button class="btn sm" data-act="s-open-r" data-id="${x.id}">RAB ${esc(x.version || '')}</button>`).join('')}</div>`;
  }

  /* ---------------- PDF ---------------- */
  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/[^\w\s.-]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40);
  const biz = () => Object.assign(W.bizInfo(), { address: cfg().address || '', instagram: cfg().instagram || '' });
  async function pdfOut(kind, rec, mode, btn, opts) {
    const label = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan…'; }
    try {
      const blob = kind === 'q' ? await window.StudioPDF.quote(rec, biz(), W.PDFF, cfg()) : await window.StudioPDF.rab(rec, biz(), W.PDFF, opts || {});
      const name = kind === 'q' ? `Penawaran_${safe(rec.number)}_${safe(rec.client)}.pdf` : `RAB_${safe(rec.projectName)}_${safe(rec.version)}.pdf`;
      if (mode === 'dl') download(blob, name);
      else if (mode === 'share') {
        const file = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name });
        else W.toast('Perangkat ini tidak mendukung berbagi file');
      } else if (mode === 'drive') {
        if (!navigator.onLine) throw new Error('Sedang offline');
        await W.DS.uploadFile(kind === 'q' ? 'Penawaran' : 'RAB', name, blob);
        await W.save(kind === 'q' ? 'quote' : 'rab', Object.assign({}, rec, { driveSaved: Date.now() })); W.toast('Tersimpan di Drive');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.error(err); W.toast('Gagal: ' + err.message);
    } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
  }

  /* =============== event =============== */
  const curQ = () => W.byId(W.ui.qid), curR = () => W.byId(W.ui.rid);
  const go = (patch) => { Object.assign(W.ui, patch); W.render(); window.scrollTo(0, 0); };
  function openQ(id) { W.ui.tab = 'quote'; W.ui.pid = null; W.ui.rid = null; W.ui.qid = id; history.pushState({ qid: id }, ''); W.render(); window.scrollTo(0, 0); }
  function openR(id) { W.ui.tab = 'quote'; W.ui.pid = null; W.ui.qid = null; W.ui.rid = id; history.pushState({ rid: id }, ''); W.render(); window.scrollTo(0, 0); }
  const saveQ = (q) => W.save('quote', q);

  async function click(a, el, e) {
    const id = el.dataset.id;
    switch (a) {
      case 's-qkind': go({ qKind: el.dataset.k }); return true;
      case 's-qfilter': go({ qFilter: el.dataset.k }); return true;
      case 's-dseg': W.ui.dq = ''; go({ dataSeg: el.dataset.k }); return true;
      case 's-open-q': e.stopPropagation(); W.closeSheet(); openQ(id); return true;
      case 's-open-r': e.stopPropagation(); W.closeSheet(); openR(id); return true;
      case 's-new-q': newQuoteSheet(null); return true;
      case 's-new-r': rabInfoForm(null); return true;
      // penawaran
      case 's-q-info': quoteInfoForm(curQ()); return true;
      case 's-qitem': qItemForm(curQ(), Number(el.dataset.s), Number(el.dataset.i)); return true;
      case 's-qitem-del': { const f = el.closest('form'), q = deep(curQ()); q.sections[f.dataset.s].items.splice(Number(f.dataset.i), 1); await saveQ(q); W.closeSheet(); W.render(); return true; }
      case 's-sec': secForm(curQ(), Number(el.dataset.i)); return true;
      case 's-sec-del': { const f = el.closest('form'), q = deep(curQ()); if (!confirm('Hapus bagian ini beserta item-nya?')) return true; q.sections.splice(Number(f.dataset.i), 1); await saveQ(q); W.closeSheet(); W.render(); return true; }
      case 's-sec-move': { const f = el.closest('form'), q = deep(curQ()), i = Number(f.dataset.i), j = i + Number(el.dataset.d); if (j < 0 || j >= q.sections.length) return true; [q.sections[i], q.sections[j]] = [q.sections[j], q.sections[i]]; await saveQ(q); W.closeSheet(); W.render(); return true; }
      case 's-q-disc': discForm(curQ()); return true;
      case 's-q-rows': rowsForm(curQ(), el.dataset.k); return true;
      case 's-row-add': $('#sRows').insertAdjacentHTML('beforeend', rowHtml(ROWDEF[el.dataset.k])); updPct(); return true;
      case 's-row-rm': el.closest('.rowed').remove(); updPct(); return true;
      case 's-q-text': textForm(curQ()); return true;
      case 's-terms-reset': { const f = el.closest('form'); if (confirm('Ganti S&K dengan teks bawaan?')) f.terms.value = S.TEMPLATES[curQ().tpl].terms; return true; }
      case 's-q-status': { const q = curQ(); await saveQ(Object.assign({}, q, { status: el.dataset.k, sentAt: el.dataset.k === 'dikirim' ? C.isoDate() : q.sentAt })); W.render(); W.toast('Status: ' + STATUS[el.dataset.k][0]); return true; }
      case 's-q-approve': await approveQuote(curQ()); return true;
      case 's-q-dup': {
        const q = deep(curQ()), today = C.isoDate(), n = qNumber(q.tpl, today);
        ['id', 'updatedAt', 'projectId', 'driveSaved', 'approvedAt', 'sentAt'].forEach((k) => delete q[k]);
        const rec = await saveQ(Object.assign(q, n, { date: today, status: 'draft' })); openQ(rec.id); W.toast('Salinan dibuat: ' + rec.number); return true;
      }
      case 's-q-del': if (confirm('Hapus penawaran ini?')) { await W.del(W.ui.qid); W.ui.qid = null; history.back(); W.toast('Dihapus'); } return true;
      case 's-pdf': pdfOut('q', W.byId(id), el.dataset.m, el); return true;
      // RAB
      case 's-r-info': rabInfoForm(curR()); return true;
      case 's-r-cost': if (lockedR()) return true; rabCostForm(curR()); return true;
      case 's-rview': go({ rView: el.dataset.k }); return true;
      case 's-rap-bulk': { const v = prompt('Isi RAP semua item = harga satuan RAB dikurangi berapa persen?\nContoh: 10 → RAP = 90% harga RAB. Isian RAP yang sudah ada ikut diganti.', '10'); if (v == null) return true;
        const pc = C.parseDec(v); if (Number.isNaN(pc) || pc < 0 || pc >= 100) { W.toast('Persen tidak valid'); return true; }
        const r = deep(curR()); (r.items || []).forEach((it) => { it.rapPrice = Math.round((Number(it.price) || 0) * (1 - pc / 100)); }); await saveRab(r); W.render(); W.toast('RAP diisi ' + nf(100 - pc) + '% dari harga RAB'); return true; }
      case 's-rap-clear': { if (!confirm('Kosongkan semua harga RAP? RAP kembali sama dengan harga RAB.')) return true; const r = deep(curR()); (r.items || []).forEach((it) => { delete it.rapPrice; }); await saveRab(r); W.render(); return true; }
      case 's-rg-menu': e.stopPropagation(); rgMenu(id, el); return true;
      case 's-rg-up': case 's-rg-down': case 's-rg-dup': case 's-rg-ins': case 's-rg-del': case 's-rg-form': rgOp(a, id); return true;
      case 's-rg-add': { const tb = $('.rg tbody'); for (let k = 0; k < 10; k++) tb.insertAdjacentHTML('beforeend', rgRow({}, tb.children.length + 1, false)); return true; }
      case 's-rg-copy': { const t = rgTsv(curR()); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => W.toast('Tabel disalin — tempel (Ctrl+V) di Excel / Google Sheets'), () => W.toast('Gagal menyalin')); return true; }
      case 's-rg-xlsx': rgXlsx(curR()); return true;
      case 's-rg-sort': { clearTimeout(rgTimer); await rgCommit(); const r = deep(curR()), od = (d) => { const i = S.DIVISIONS.indexOf(d); return i < 0 ? 99 : i; }; r.items = r.items.map((x, i) => [x, i]).sort((a2, b2) => od(a2[0].division) - od(b2[0].division) || String(a2[0].room || '').localeCompare(String(b2[0].room || '')) || a2[1] - b2[1]).map((x) => x[0]); await saveRab(r); W.render(); W.toast('Diurutkan per divisi & ruangan'); return true; }
      case 's-rg-fxhelp': W.openSheet(`<div class="sbody">${W.head('Rumus di RAB spreadsheet')}<div class="card" style="font-size:13px;line-height:1.6">
        <p>Ketik di kolom <b>B Volume</b> atau <b>D Harga satuan</b>, diawali <code>=</code>. Alamat sel = huruf kolom + nomor baris (kolom No).</p>
        <p><b>Kolom yang bisa dirujuk:</b> B Volume · D Harga satuan · E Jumlah (B×D).</p>
        <p><b>Operator:</b> <code>+ − * / ^ %</code> dan kurung. Desimal pakai koma (<code>2,5</code>), pemisah argumen pakai titik koma (<code>;</code>).</p>
        <p><b>Contoh:</b><br><code>=4*3,5*0,12</code> volume dari ukuran<br><code>=B3</code> sama dengan volume baris 3<br><code>=B3*2+B4</code><br><code>=SUM(B2:B6)</code> jumlah volume baris 2–6<br><code>=SUM(E2:E9)*5%</code> harga = 5% total baris 2–9 (mis. biaya umum)<br><code>=ROUNDUP(B5/0,6;0)</code> dibulatkan ke atas<br><code>=ROUND(D4*1,1;-3)</code> harga naik 10% dibulatkan ribuan<br><code>=IF(B2>50;B2*0,9;B2)</code></p>
        <p><b>Fungsi:</b> SUM/JUMLAH, AVERAGE, MIN, MAX, COUNT, PRODUCT, ROUND/PEMBULATAN, ROUNDUP, ROUNDDOWN, CEILING, FLOOR, MROUND, INT, ABS, SQRT, POWER, MOD, IF/JIKA, AND, OR, PI.</p>
        <p>Rujukan ikut menyesuaikan saat baris dipindah/disisipkan (seperti Excel). Klik sel untuk melihat rumusnya. Saat diunduh ke Excel rumus ikut terbawa, dan rumus dari Excel ikut terbaca saat impor.</p>
        <p><b>Kode kesalahan:</b> #REF! baris yang dirujuk sudah dihapus · #CIRC! rumus merujuk dirinya sendiri · #DIV/0! dibagi nol · #NAME? fungsi tidak dikenal · #VALUE! rumus tidak lengkap.</p></div>
        <div class="actions"><button class="btn sm" data-act="close">Tutup</button></div></div>`); return true;
      case 's-ritem': if (lockedR()) return true; rItemForm(curR(), Number(el.dataset.i)); return true;
      case 's-ritem-del': { const f = el.closest('form'), r = deep(curR()); r.items.splice(Number(f.dataset.i), 1); await saveRab(r); W.closeSheet(); W.render(); return true; }
      case 's-room-ren': {
        if (lockedR()) return true;
        const old = el.dataset.k, nu = prompt('Ganti nama ruangan "' + old + '" menjadi:', old);
        if (nu == null || !nu.trim() || nu.trim() === old) return true;
        const r = deep(curR()); r.items.forEach((it) => { if ((it.room || '').trim().toLowerCase() === old.toLowerCase()) it.room = nu.trim(); });
        await saveRab(r); W.render(); W.toast('Nama ruangan diganti'); return true;
      }
      case 's-r-refresh': {
        if (lockedR()) return true;
        const r = deep(curR()), pm = prices(); let n = 0;
        r.items.forEach((it) => { const a = it.ahspId && W.byId(it.ahspId); if (a && !a.deleted && !it.manualPrice) { const s = S.snapshot(a, pm); if (s.price !== Number(it.price)) n++; Object.assign(it, s); } });
        await saveRab(r); W.render(); W.toast(n + ' harga item diperbarui'); return true;
      }
      case 's-r-dup': {
        const r = deep(curR()); ['id', 'updatedAt', 'driveSaved'].forEach((k) => delete r[k]);
        const m = String(r.version || 'V1.0').match(/^V?(\d+)(?:\.(\d+))?$/i);
        r.version = m ? `V${Number(m[1]) + 1}.0` : (r.version || '') + ' (salinan)'; r.date = C.isoDate();
        r.items.forEach((it) => { it.baseId = it.baseId || it.id; it.id = C.uid(); }); delete r.final; delete r.finalAt; delete r.cco;
        const rec = await saveRab(r); openR(rec.id); W.toast('RAB ' + rec.version + ' dibuat'); return true;
      }
      case 's-r-final': {
        const r = deep(curR());
        if (!r.projectId) { W.toast('Kaitkan RAB ke proyek dulu lewat Ubah info'); return true; }
        if (!confirm('Tetapkan ' + (r.version || 'RAB ini') + ' sebagai RAB final yang disepakati? Item akan dikunci; perubahan berikutnya lewat versi tambah/kurang.')) return true;
        for (const o of W.of('rab').filter((x) => x.projectId === r.projectId && x.id !== r.id && x.final)) await saveRab(Object.assign(deep(o), { final: false }));
        r.final = true; r.finalAt = C.isoDate(); delete r.cco;
        await saveRab(r); W.render(); W.toast('RAB final ditetapkan'); return true;
      }
      case 's-r-cco': {
        const src = curR(), r = deep(src); ['id', 'updatedAt', 'driveSaved', 'final', 'finalAt'].forEach((k) => delete r[k]);
        const vs = W.of('rab').filter((x) => x.projectId === src.projectId).map((x) => { const m = String(x.version || '').match(/^V?(\d+)/i); return m ? Number(m[1]) : 1; });
        r.version = 'V' + (Math.max(1, ...vs) + 1) + '.0'; r.date = C.isoDate(); r.cco = true; r.baseRabId = src.final ? src.id : (src.baseRabId || src.id);
        r.items.forEach((it) => { it.baseId = it.baseId || it.id; it.id = C.uid(); });
        const rec = await saveRab(r); openR(rec.id); W.toast('Versi tambah/kurang ' + rec.version + ' dibuat — ubah volume atau tambah item di sini'); return true;
      }
      case 's-r-del': if (W.of('quote').some((q) => q.rabId === W.ui.rid) && !confirm('RAB ini dipakai penawaran. Tetap hapus?')) return true; if (confirm('Hapus RAB ini?')) { await W.del(W.ui.rid); W.ui.rid = null; history.back(); W.toast('Dihapus'); } return true;
      case 's-r-quote': newQuoteSheet(curR()); return true;
      case 's-rpdf': W.ui._rpdfMode = el.dataset.m; rabPdfSheet(curR()); return true;
      // data
      case 's-client': clientForm(id ? W.byId(id) : null); return true;
      case 's-client-del': if (confirm('Hapus klien ini? Proyek dan penawaran tidak ikut terhapus.')) { await W.del(id); W.closeSheet(); W.render(); } return true;
      case 's-client-import': {
        let n = 0;
        for (const p of W.of('project')) { if (!p.client) continue; const had = W.of('client').some((c) => c.name.toLowerCase() === p.client.toLowerCase()); if (!had) { await ensureClient(p.client, { pic: (p.attn || '').replace(/\s*\(.*\)$/, ''), address: p.address || '' }); n++; } }
        W.render(); W.toast(n ? n + ' klien ditambahkan' : 'Semua klien proyek sudah ada'); return true;
      }
      case 's-price': priceForm(id ? W.byId(id) : null); return true;
      case 's-price-del': {
        const used = W.of('ahsp').filter((x) => (x.comps || []).some((c) => c.priceId === id));
        if (used.length && !confirm(`Harga ini dipakai ${used.length} analisa. Komponennya akan bernilai 0. Tetap hapus?`)) return true;
        if (!used.length && !confirm('Hapus harga ini?')) return true;
        await W.del(id); W.closeSheet(); W.render(); return true;
      }
      case 's-price-paste': pasteForm(); return true;
      case 's-price-csv': exportCsv(); return true;
      case 's-ahsp': ahspForm(id ? W.byId(id) : null); return true;
      case 's-ahsp-del': if (confirm('Hapus analisa ini? Item RAB yang sudah dibuat tetap menyimpan harganya.')) { await W.del(id); W.closeSheet(); W.render(); } return true;
      case 's-ahsp-dup': { const a = deep(W.byId(id)); ['id', 'updatedAt', 'seed'].forEach((k) => delete a[k]); a.name += ' (salinan)'; a.source = 'Sendiri'; const rec = await W.save('ahsp', a); ahspForm(rec); W.render(); return true; }
      case 's-comp-add': $('#comps').insertAdjacentHTML('beforeend', compRow()); return true;
      case 's-comp-rm': el.closest('.comprow').remove(); updAhspTotal(); return true;
      case 's-save-set': {
        const v = (s) => $(s).value.trim();
        await W.save('config', Object.assign({}, W.R.get('config') || {}, { id: 'config', signerName: v('#qSigner'), signerTitle: v('#qTitle'), address: v('#qAddr'), instagram: v('#qIg'), qtnPrefix: v('#qPrefix') || 'QTN/WA', region: v('#qRegion'), rabOh: C.parseDec(v('#qOh')), rabProfit: C.parseDec(v('#qProfit')) }));
        W.render(); W.toast('Tersimpan'); return true;
      }
    }
    return false;
  }

  // return: true = sudah ditangani (jangan tutup sheet otomatis), 'done' = tutup + render + toast
  async function submit(kind, f, d, id) {
    switch (kind) {
      case 's-newq': {
        const rab = W.byId(f.dataset.rab || d.rabId || '');
        const tpls = [...f.querySelectorAll('[name=tpl]:checked')].map((x) => x.value);
        if (!tpls.length) { W.toast('Pilih minimal satu jenis penawaran'); return true; }
        if (tpls.length > 1 && tpls.includes('cf')) { W.toast('Cost & Fee punya hitungan sendiri, buat sebagai penawaran terpisah'); return true; }
        const tpl = tpls[0], today = C.isoDate();
        const useRab = rab && ['db', 'cf', 'pi'].includes(tpl);
        const base = tpls.length > 1 ? S.combineQuote(tpls, cfg(), today, rab) : useRab ? S.quoteFromRab(tpl, rab, cfg(), today) : S.newQuote(tpl, cfg(), today);
        if (!useRab && rab) Object.assign(base, { projectName: rab.projectName, client: rab.client, location: rab.location, clientId: rab.clientId });
        base.signerName = cfg().signerName || cfg().accName || ''; base.signerTitle = cfg().signerTitle || 'Principal Architect';
        if (base.clientId || base.client) {
          const c = W.byId(base.clientId) || W.of('client').find((x) => x.name.toLowerCase() === String(base.client || '').toLowerCase());
          if (c) Object.assign(base, { clientId: c.id, client: c.name, attn: [c.pic, c.title].filter(Boolean).join(' / '), address: c.address || '', contact: [c.phone, c.email].filter(Boolean).join(' / ') });
        }
        const rec = await saveQ(Object.assign(base, qNumber(tpl, today)));
        W.closeSheet(); openQ(rec.id); quoteInfoForm(rec); return true;
      }
      case 's-qinfo': {
        const q = deep(curQ()), area = C.parseDec(d.area);
        Object.assign(q, { number: d.number.trim(), date: d.date, validDays: Number(d.validDays) || 14, client: d.client.trim(), attn: d.attn.trim(), address: d.address.trim(), contact: d.contact.trim(), projectName: d.projectName.trim(), location: d.location.trim(), area, buildingType: d.buildingType.trim(), signerName: d.signerName.trim(), signerTitle: d.signerTitle.trim() });
        if (area) q.sections.forEach((s) => s.items.forEach((it) => { if (it.area) it.qty = area; }));
        if (S.hasPv(q)) { q.visitFreq = d.visitFreq || 'mingguan'; q.visitStart = d.visitStart || ''; }
        q.clientId = await ensureClient(q.client, { pic: q.attn.split('/')[0].trim(), title: (q.attn.split('/')[1] || '').trim(), address: q.address });
        await saveQ(q); return 'done';
      }
      case 's-qitem': {
        const q = deep(curQ()), si = Number(f.dataset.s), ii = Number(f.dataset.i);
        const old = ii >= 0 ? q.sections[si].items[ii] : {};
        const it = Object.assign({}, old, { title: d.title.trim(), desc: d.desc.trim(), qty: C.parseDec(d.qty), unit: old.calc ? old.unit : d.unit.trim(), area: !!d.area });
        if (!old.calc) it.price = C.parseNum(d.price);
        if (it.area && Number(q.area)) it.qty = Number(q.area);
        if (ii >= 0) q.sections[si].items[ii] = it; else q.sections[si].items.push(it);
        await saveQ(q); return 'done';
      }
      case 's-sec': {
        const q = deep(curQ()), i = Number(f.dataset.i);
        if (i >= 0) q.sections[i].title = d.title.trim().toUpperCase(); else q.sections.push({ title: d.title.trim().toUpperCase(), items: [] });
        await saveQ(q); return 'done';
      }
      case 's-qdisc': await saveQ(Object.assign({}, curQ(), { discount: C.parseNum(d.discount), taxPct: C.parseDec(d.taxPct) })); return 'done';
      case 's-rows': {
        const key = f.dataset.k, def = ROWDEF[key];
        const rows = [...f.querySelectorAll('.rowed')].map((r) => Object.fromEntries(def.cols.map(([k]) => [k, k === 'percent' ? C.parseDec(r.querySelector(`[name=${k}]`).value) : r.querySelector(`[name=${k}]`).value.trim()])));
        if (key === 'schedule') { const s = rows.reduce((a, r) => a + r.percent, 0); if (rows.length && Math.abs(s - 100) > 0.01 && !confirm(`Total ${nf(s)}%, belum 100%. Tetap simpan?`)) return true; }
        await saveQ(Object.assign({}, curQ(), { [key]: rows })); return 'done';
      }
      case 's-qtext': {
        const patch = { scope: d.scope.trim(), tableNote: d.tableNote.trim(), terms: d.terms.trim() };
        ['workDays', 'designWeeks', 'visits', 'maintDays', 'warrantyMonths'].forEach((k) => { if (k in d) patch[k] = Number(d[k]) || ''; });
        if ('approvalLimit' in d) patch.approvalLimit = C.parseNum(d.approvalLimit);
        await saveQ(Object.assign({}, curQ(), patch)); return 'done';
      }
      case 's-rinfo': {
        const old = id ? W.byId(id) : null;
        const r = Object.assign({}, old || { items: [], taxPct: 0, ohPct: C.parseDec(d.ohPct), profitPct: C.parseDec(d.profitPct) }, { id, projectName: d.projectName.trim(), client: d.client.trim(), location: d.location.trim(), date: d.date, version: d.version.trim() || 'V1.0', projectId: d.projectId || '' });
        r.clientId = await ensureClient(r.client);
        const rec = await saveRab(r);
        if (!old) { W.closeSheet(); openR(rec.id); rItemForm(rec, -1); return true; }
        return 'done';
      }
      case 's-rcost': await saveRab(Object.assign({}, curR(), { ohPct: C.parseDec(d.ohPct), profitPct: C.parseDec(d.profitPct), taxPct: C.parseDec(d.taxPct), notes: d.notes.trim() })); return 'done';
      case 's-ritem': {
        const r = deep(curR()), idx = Number(f.dataset.i), qF = RF() && RF().isFormula(d.qty), qty = qF ? 0 : evalQty(d.qty);
        if (Number.isNaN(qty)) { W.toast('Volume tidak valid'); return true; }
        const old = idx >= 0 ? r.items[idx] : { id: C.uid() };
        const it = Object.assign({}, old, { division: d.division, desc: d.desc.trim(), spec: d.spec.trim(), unit: d.unit.trim(), qty, qtyExpr: !qF && isExpr(d.qty) ? d.qty.trim() : '', price: C.parseNum(d.price), remark: d.remark.trim(), ahspId: d.ahspId || '', room: (d.room || '').trim() });
        if (qF) it.qtyF = RF().toInternal(d.qty.trim().slice(1), r.items.map((x) => x.id)); else delete it.qtyF;
        if (it.priceF && C.parseNum(d.price) !== Number(old.price)) delete it.priceF;
        const a = it.ahspId && W.byId(it.ahspId);
        if (a) { const s = S.snapshot(a, prices()); it.comps = s.comps; it.manualPrice = it.price !== s.price; } else { it.comps = []; it.manualPrice = false; }
        if (idx >= 0) r.items[idx] = it; else r.items.push(it);
        W.ui.lastDiv = it.division; W.ui.lastRoom = it.room;
        await saveRab(r);
        if (idx < 0 && f.dataset.again !== '0') { W.render(); rItemForm(W.byId(r.id), -1); W.toast('Item ditambahkan · isi item berikutnya atau tutup'); return true; }
        return 'done';
      }
      case 's-rpdf': {
        const opts = { analysis: !!d.analysis, resources: !!d.resources, composition: !!d.composition };
        await W.save('config', Object.assign({}, W.R.get('config') || {}, { id: 'config', rabPdfAnalysis: opts.analysis, rabPdfRes: opts.resources, rabPdfComp: opts.composition }));
        const btn = f.querySelector('[type=submit]');
        await pdfOut('r', W.byId(id), f.dataset.m, btn, opts); W.closeSheet(); return true;
      }
      case 's-client': {
        const old = id ? W.byId(id) : null;
        const dup = W.of('client').find((c) => c.name.toLowerCase() === d.name.trim().toLowerCase() && c.id !== id);
        if (dup) { W.toast('Nama klien sudah ada'); return true; }
        await W.save('client', Object.assign({}, old, { id, name: d.name.trim(), pic: d.pic.trim(), title: d.title.trim(), phone: d.phone.trim(), email: d.email.trim(), address: d.address.trim(), note: d.note.trim() })); return 'done';
      }
      case 's-price': {
        const old = id ? W.byId(id) : null;
        await W.save('price', Object.assign({}, old, { id, name: d.name.trim(), kind: d.kind, unit: d.unit.trim(), price: C.parseNum(d.price), note: d.note.trim() })); return 'done';
      }
      case 's-paste': { const res = await applyPaste(d.data, !!d.stamp); W.closeSheet(); W.render(); W.toast(`${res.up} diperbarui, ${res.add} baru${res.bad ? `, ${res.bad} baris dilewati` : ''}`); return true; }
      case 's-ahsp': {
        const comps = readComps(f); if (!comps.length) { W.toast('Isi minimal satu komponen'); return true; }
        const old = id ? W.byId(id) : null;
        await W.save('ahsp', Object.assign({}, old, { id, name: d.name.trim(), unit: d.unit.trim(), division: d.division, group: d.group, source: d.source, comps, overhead: C.parseDec(d.overhead) })); return 'done';
      }
    }
    return false;
  }

  function input(e) {
    const t = e.target;
    if (t.id === 'ahQ') { const sel = t.form.ahspId, v = sel.value; clearTimeout(input._a); input._a = setTimeout(() => { sel.innerHTML = '<option value="">— manual / lump sum —</option>' + ahspOptions(v, t.value); if (t.value && !v && sel.options.length > 1) sel.size = Math.min(8, sel.options.length); else sel.removeAttribute('size'); }, 200); return; }
    if (t.id === 'sDq') { W.ui.dq = t.value; clearTimeout(input._t); input._t = setTimeout(() => { W.render(); const q = $('#sDq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); }
    const f = t.form;
    if (f && f.dataset.form === 's-ritem') { if (t.name === 'price') f.dataset.manual = '1'; rItemRefresh(f, false); }
    if (f && f.dataset.form === 's-ahsp') updAhspTotal();
    if (t.matches('#sRows [name=percent]')) updPct();
  }
  function change(e) {
    const t = e.target, f = t.form;
    if (t.id === 'sPk') { W.ui.pk = t.value; W.render(); return true; }
    if (t.id === 'sAg') { W.ui.ag = t.value; W.render(); return true; }
    if (f && f.dataset.form === 's-ritem' && t.name === 'ahspId') { rItemRefresh(f, true); return true; }
    if (f && f.dataset.form === 's-ahsp') { updAhspTotal(); return true; }
    if (f && t.name === 'client' && f.dataset.form && f.dataset.form.startsWith('s-')) { fillFromClient(f); return true; }
    return false;
  }

  /* ---------- RAB: mode spreadsheet (edit langsung seperti Excel) ---------- */
  const RGC = [['desc', 'Uraian pekerjaan', 260], ['qty', 'Volume', 90], ['unit', 'Sat', 60], ['price', 'Harga satuan', 120], ['tot', 'Jumlah', 130], ['spec', 'Spesifikasi', 160], ['division', 'Divisi', 130], ['room', 'Ruangan / sub bab', 130], ['remark', 'Keterangan', 150]];
  const RGK = RGC.map((x) => x[0]).filter((k) => k !== 'tot');
  const fxOf = (it, k, ix) => { const fk = k + 'F'; if (!it[fk] || !RF() || !ix) return null; const err = it[k + 'Err'], shown = err || (k === 'qty' ? nf(it.qty) : money(it.price)); return { f: '=' + RF().toAddress(it[fk], ix), shown, err }; };
  const rgVal = (it, k) => k === 'qty' ? (it.qtyExpr || (it.qty !== '' && it.qty != null && Number(it.qty) !== 0 ? nf(it.qty) : '')) : k === 'price' ? (it.price ? money(it.price) : '') : (it[k] || '');
  function rgRow(it, n, lock, ix) {
    const tot = (Number(it.qty) || 0) * (Number(it.price) || 0);
    const cellIn = (k) => { const fx = (k === 'qty' || k === 'price') ? fxOf(it, k, ix) : null;
      return fx ? `<input data-c="${k}" class="fx${fx.err ? ' bad' : ''}" data-f="${esc(fx.f)}" data-shown="${esc(fx.shown)}" title="${esc(fx.f + (fx.err ? ' → ' + fx.err : ''))}" value="${esc(fx.shown)}"` : `<input data-c="${k}" value="${esc(rgVal(it, k))}"`; };
    return `<tr data-id="${esc(it.id || '')}"><td class="rg-n">${n}</td>${RGC.map(([k]) => k === 'tot' ? `<td class="rg-tot">${tot ? rp(Math.round(tot)) : ''}</td>` : `<td class="rg-${k}">${cellIn(k)}${k === 'division' ? ' list="rgDiv"' : k === 'room' ? ' list="rgRoom"' : k === 'desc' ? ' list="rgAh"' : ''}${k === 'qty' || k === 'price' ? ' inputmode="text" spellcheck="false"' : ''}${lock ? ' readonly' : ''} autocomplete="off"></td>`).join('')}<td class="rg-x">${lock || !it.id ? '' : `<button type="button" class="rg-m" data-act="s-rg-menu" data-id="${esc(it.id)}" title="Menu baris">⋯</button>`}</td></tr>`;
  }
  function vRabGrid(r) {
    const lock = !!r.final, T = S.rabTotals(r), rgIx = new Map((r.items || []).map((x, i) => [x.id, i]));
    return `<div class="rg-bar"><span class="rg-st" id="rgSt">${lock ? 'RAB final — hanya baca' : 'Tersimpan otomatis'}</span><span style="flex:1"></span>
      ${lock ? '' : '<button class="btn sm" data-act="s-rg-sort">Urutkan per divisi</button>'}
      <button class="btn sm" data-act="s-rg-copy">Salin ke Excel</button>
      <button class="btn sm" data-act="s-rg-xlsx">Unduh Excel</button>
      ${lock ? '' : '<label class="btn sm" style="margin:0">Impor Excel<input type="file" id="rgImp" accept=".xlsx" hidden></label>'}</div>
      <div class="rg-tip">Ketik langsung di sel · <b>Enter</b> pindah ke bawah · <b>Tab</b> ke kanan · <b>tempel (Ctrl+V)</b> banyak baris dari Excel / Google Sheets sekaligus.<br>
        <b>Rumus Excel</b> di kolom <b>B Volume</b> &amp; <b>D Harga</b>: awali dengan <code>=</code>, mis. <code>=B3*2</code>, <code>=4*3,5</code>, <code>=SUM(E2:E8)*10%</code>, <code>=ROUND(D4*1,1;-2)</code>. Baris = nomor di kolom No · B Volume · D Harga · E Jumlah · pemisah argumen <code>;</code> · desimal <code>,</code>. <button type="button" class="btn sm" data-act="s-rg-fxhelp">Daftar rumus</button></div>
      <div class="rg-fx" id="rgFx" hidden><b>ƒx</b><span id="rgFxT"></span></div>
      <datalist id="rgAh">${W.of('ahsp').map((a) => `<option value="${esc(a.name)}">${esc((a.unit || '') + (a.code ? ' · ' + a.code : ''))}</option>`).join('')}</datalist>
      <datalist id="rgDiv">${S.DIVISIONS.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
      <datalist id="rgRoom">${[...new Set((r.items || []).map((x) => (x.room || '').trim()).filter(Boolean).concat(ROOMS))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="rg-wrap"><table class="rg" data-rid="${r.id}"><thead><tr><th>No</th>${RGC.map(([, l], i) => `<th><span class="rg-L">${'ABCDEFGHI'[i]}</span> ${l}</th>`).join('')}<th></th></tr></thead>
      <tbody>${(r.items || []).map((it, i, a) => rgRow(it, i + 1, lock, rgIx)).join('')}${lock ? '' : rgRow({}, (r.items || []).length + 1, false)}</tbody>
      <tfoot><tr><td colspan="5">Subtotal</td><td id="rgSub">${rp(T.subtotal)}</td><td colspan="5"></td></tr>
        <tr><td colspan="5">Overhead ${nf(r.ohPct || 0)}% + profit ${nf(r.profitPct || 0)}%</td><td id="rgOp">${rp(T.overhead + T.profit)}</td><td colspan="5"></td></tr>
        <tr><td colspan="5">Pajak ${nf(r.taxPct || 0)}%</td><td id="rgTax">${rp(T.tax)}</td><td colspan="5"></td></tr>
        <tr class="g"><td colspan="5">Grand total</td><td id="rgGrand">${rp(T.grand)}</td><td colspan="5"></td></tr></tfoot></table></div>
      ${lock ? '' : '<div class="actions"><button class="btn sm" data-act="s-rg-add">+ Tambah 10 baris</button></div>'}`;
  }

  /* ---------- RAP (rencana anggaran pelaksanaan) — internal, tidak masuk PDF ---------- */
  const rapOf = (it) => (it.rapPrice != null && it.rapPrice !== '' ? Number(it.rapPrice) || 0 : Number(it.price) || 0);
  function rapCalc(r) {
    const T = S.rabTotals(r), mk = 1 + T.markup, act = {}, keys = new Set();
    const txs = r.projectId ? W.of('tx').filter((t) => t.kind === 'out' && t.projectId === r.projectId) : [];
    const rows = T.items.map((it) => { const key = it.baseId || it.id; keys.add(key); const rp1 = rapOf(it), rapT = Math.round((Number(it.qty) || 0) * rp1), jual = Math.round(it.total * mk);
      return { it, key, idx: (r.items || []).findIndex((x) => x.id === it.id), rp1, rapT, jual, margin: jual - rapT, set: it.rapPrice != null && it.rapPrice !== '' }; });
    txs.forEach((t) => { if (t.rabItemId && keys.has(t.rabItemId)) act[t.rabItemId] = (act[t.rabItemId] || 0) + (Number(t.amount) || 0); });
    const unalloc = txs.filter((t) => !(t.rabItemId && keys.has(t.rabItemId))).reduce((s2, t) => s2 + (Number(t.amount) || 0), 0);
    rows.forEach((x) => { x.ac = act[x.key] || 0; });
    const jual = T.subtotal + T.overhead + T.profit, rap = rows.reduce((s2, x) => s2 + x.rapT, 0), ac = rows.reduce((s2, x) => s2 + x.ac, 0);
    return { T, rows, jual, rap, margin: jual - rap, pct: jual ? (jual - rap) / jual * 100 : 0, ac, unalloc, linked: !!r.projectId, nSet: rows.filter((x) => x.set).length };
  }
  function vRabRap(r) {
    const K = rapCalc(r), neg = (v) => (v < 0 ? ' style="color:var(--bad,#b3392f)"' : '');
    const divs = []; K.rows.forEach((x) => { const d = x.it.division || 'Lain-lain'; let g = divs.find((y) => y.n === d); if (!g) { g = { n: d, l: [] }; divs.push(g); } g.l.push(x); });
    return `<div class="note">RAP = biaya riil pelaksanaan (harga beli material, borongan/upah tukang). <b>Hanya untuk internal</b>: tidak muncul di PDF RAB maupun penawaran. Kolom RAP kosong = sama dengan harga satuan RAB. Tetap bisa diubah walau RAB sudah final.</div>
    <div class="grid g4" style="margin:10px 0">
      <div class="stat"><div class="l">Nilai jual (tanpa pajak)</div><div class="v">${rp(K.jual)}</div></div>
      <div class="stat"><div class="l">Total RAP</div><div class="v">${rp(K.rap)}</div><div class="s muted">${K.nSet} dari ${K.rows.length} item diisi</div></div>
      <div class="stat"><div class="l">Margin rencana</div><div class="v"${neg(K.margin)}>${rp(K.margin)}</div><div class="s muted">${nf(Math.round(K.pct * 10) / 10)}% dari nilai jual</div></div>
      <div class="stat"><div class="l">Biaya aktual</div><div class="v"${neg(K.rap - K.ac)}>${rp(K.ac)}</div><div class="s muted">${K.linked ? (K.rap ? nf(Math.round(K.ac / K.rap * 1000) / 10) + '% dari RAP' : '') : 'RAB belum ditautkan ke proyek'}</div></div></div>
    ${K.unalloc ? `<div class="note">${rp(K.unalloc)} pengeluaran proyek ini belum dipilih "Item RAB", jadi belum terhitung per item.</div>` : ''}
    <div class="actions" style="margin:0 0 10px"><button class="btn sm" data-act="s-rap-bulk">Isi RAP cepat (harga RAB − %)</button>${K.nSet ? '<button class="btn sm" data-act="s-rap-clear">Kosongkan semua RAP</button>' : ''}<span class="muted s" id="rapSt"></span></div>
    <div class="rg-wrap"><table class="rg rap"><thead><tr><th>Uraian</th><th>Vol</th><th>Harga jual/sat</th><th>Harga RAP/sat</th><th>Total RAP</th><th>Margin</th><th>Aktual</th></tr></thead><tbody>
    ${divs.map((g) => `<tr class="rap-d"><td colspan="7"><b>${esc(g.n)}</b></td></tr>` + g.l.map((x) => `<tr><td class="rap-u">${esc(x.it.desc || '(tanpa uraian)')}${x.it.room ? `<div class="s muted">${esc(x.it.room)}</div>` : ''}</td>
      <td class="num">${nf(x.it.qty)} ${esc(x.it.unit || '')}</td><td class="num">${rp(Math.round((Number(x.it.price) || 0) * (1 + K.T.markup)))}</td>
      <td><input class="rapin" inputmode="numeric" data-i="${x.idx}" value="${x.set ? esc(nf(x.it.rapPrice)) : ''}" placeholder="${esc(nf(x.it.price))}" aria-label="Harga RAP ${esc(x.it.desc || '')}"></td>
      <td class="num">${rp(x.rapT)}</td><td class="num"${neg(x.margin)}>${rp(x.margin)}</td><td class="num"${x.ac > x.rapT ? neg(-1) : ''}>${x.ac ? rp(x.ac) : '–'}</td></tr>`).join('')).join('') || '<tr><td colspan="7" class="muted">Belum ada item.</td></tr>'}
    </tbody></table></div>
    <p class="s muted">Harga jual/sat sudah termasuk overhead &amp; profit. Margin = nilai jual item − total RAP. Aktual diambil dari pengeluaran proyek yang memilih item RAB ini.</p>`;
  }
  async function rapSave(i, raw) {
    const r = deep(curR()); if (!r || !r.items || !r.items[i]) return;
    const t = String(raw || '').trim();
    if (!t) delete r.items[i].rapPrice; else { const v = C.parseNum(t); if (Number.isNaN(v) || v < 0) { W.toast('Harga RAP tidak valid'); return; } r.items[i].rapPrice = v; }
    await saveRab(r);
  }
  document.addEventListener('change', (e) => {
    const i = e.target; if (!i.classList || !i.classList.contains('rapin')) return;
    const idx = Number(i.dataset.i), val = i.value;
    setTimeout(async () => { const a = document.activeElement, nx = a && a.classList && a.classList.contains('rapin') ? a.dataset.i : null;
      await rapSave(idx, val); W.render();
      if (nx != null) { const n = document.querySelector('.rapin[data-i="' + nx + '"]'); if (n) { n.focus(); n.select(); } } }, 0);
  });
  document.addEventListener('keydown', (e) => { const i = e.target; if (e.key !== 'Enter' || !i.classList || !i.classList.contains('rapin')) return; e.preventDefault();
    const all = [...document.querySelectorAll('.rapin')], n = all[all.indexOf(i) + 1]; if (n) n.focus(); else i.blur(); });
  let rgTimer = null;
  function rgRead(tr) { const o = {}; tr.querySelectorAll('input[data-c]').forEach((i) => { o[i.dataset.c] = i.dataset.f && i !== document.activeElement && i.value === i.dataset.shown ? i.dataset.f : i.value; }); return o; }
  const rgEmpty = (o) => !Object.values(o).some((v) => String(v).trim());
  function rgLive(tr) {
    const o = rgRead(tr), td = tr.querySelector('.rg-tot');
    if (RF() && (RF().isFormula(o.qty) || RF().isFormula(o.price))) return; // dihitung saat disimpan
    const q = evalQty(o.qty), p = C.parseNum(o.price);
    tr.querySelector('[data-c=qty]').classList.toggle('bad', Number.isNaN(q));
    td.textContent = !Number.isNaN(q) && q && p ? rp(Math.round(q * p)) : '';
  }
  async function rgCommit() {
    const tb = $('.rg tbody'); if (!tb) return; const r0 = curR(); if (!r0 || r0.final) return;
    const r = deep(r0), byIdIt = new Map((r.items || []).map((x) => [x.id, x])), items = [];
    let bad = 0; const domIds = [], fx = [];
    tb.querySelectorAll('tr').forEach((tr) => {
      const o = rgRead(tr), id = tr.dataset.id; if (!id && rgEmpty(o)) { domIds.push(null); return; }
      const qF = RF() && RF().isFormula(o.qty), pF = RF() && RF().isFormula(o.price);
      const qty = qF ? 0 : evalQty(o.qty); if (Number.isNaN(qty)) bad++;
      const old = (id && byIdIt.get(id)) || { id: C.uid(), comps: [], ahspId: '' };
      const price = pF ? Number(old.price) || 0 : C.parseNum(o.price);
      const it = Object.assign({}, old, { division: (o.division || '').trim() || old.division || 'Lain-lain', room: (o.room || '').trim(), desc: (o.desc || '').trim(), spec: (o.spec || '').trim(), unit: (o.unit || '').trim(), qty: Number.isNaN(qty) ? (old.qty || 0) : qty, qtyExpr: isExpr(o.qty) ? o.qty.trim() : '', price, remark: (o.remark || '').trim() });
      if (old.ahspId && price !== old.price) it.manualPrice = true;
      if (tr.dataset.ahsp) { const a = W.byId(tr.dataset.ahsp); if (a) { const sn = S.snapshot(a, prices()); it.ahspId = a.id; it.comps = sn.comps; it.manualPrice = price !== sn.price; } delete tr.dataset.ahsp; }
      if (qF) fx.push([it, 'qty', o.qty]); else delete it.qtyF;
      if (pF) fx.push([it, 'price', o.price]); else delete it.priceF;
      domIds.push(it.id);
      if (!id) { tr.dataset.id = it.id; const x = tr.querySelector('.rg-x'); if (x) x.innerHTML = `<button type="button" class="rg-m" data-act="s-rg-menu" data-id="${it.id}" title="Menu baris">⋯</button>`; }
      items.push(it);
    });
    fx.forEach(([it, k, raw]) => { it[k + 'F'] = RF().toInternal(raw.trim().slice(1), domIds); if (k === 'qty') it.qtyExpr = ''; });
    r.items = items;
    const last = tb.lastElementChild; if (last && !rgEmpty(rgRead(last))) { last.insertAdjacentHTML('afterend', rgRow({}, tb.children.length + 1, false)); }
    const rec = await saveRab(r);
    rgRefresh(rec || r, tb);
    bad += (rec || r).items.filter((x) => x.qtyErr || x.priceErr).length;
    const T = S.rabTotals(r);
    const sv = document.querySelectorAll('#view .grid.g4 .stat .v'); if (sv.length >= 4) { sv[0].textContent = rp(T.subtotal); sv[1].textContent = rp(T.overhead + T.profit); sv[2].textContent = rp(T.tax); sv[3].textContent = rp(T.grand); }
    $('#rgSub').textContent = rp(T.subtotal); $('#rgOp').textContent = rp(T.overhead + T.profit); $('#rgTax').textContent = rp(T.tax); $('#rgGrand').textContent = rp(T.grand);
    const st = $('#rgSt'); if (st) st.textContent = bad ? `Tersimpan · ${bad} sel tidak valid (merah)` : 'Tersimpan ✓ ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }
  // setelah simpan: tampilkan hasil rumus, perbarui kolom Jumlah semua baris
  function rgRefresh(r, tb) {
    const ix = new Map(r.items.map((x, i) => [x.id, i])), byId2 = new Map(r.items.map((x) => [x.id, x]));
    tb.querySelectorAll('tr').forEach((tr) => {
      const it = byId2.get(tr.dataset.id); if (!it) return;
      ['qty', 'price'].forEach((k) => { const inp = tr.querySelector(`[data-c=${k}]`), fx = fxOf(it, k, ix); if (!inp) return;
        if (fx) { inp.dataset.f = fx.f; inp.dataset.shown = fx.shown; inp.title = fx.f + (fx.err ? ' → ' + fx.err : ''); inp.classList.add('fx'); inp.classList.toggle('bad', !!fx.err); if (inp !== document.activeElement) inp.value = fx.shown; }
        else if (inp.dataset.f) { delete inp.dataset.f; delete inp.dataset.shown; inp.removeAttribute('title'); inp.classList.remove('fx', 'bad'); } });
      const t = (Number(it.qty) || 0) * (Number(it.price) || 0), td = tr.querySelector('.rg-tot'); if (td) td.textContent = t ? rp(Math.round(t)) : '';
    });
  }
  function rgQueue() { const st = $('#rgSt'); if (st) st.textContent = 'Menyimpan…'; clearTimeout(rgTimer); rgTimer = setTimeout(rgCommit, 650); }
  function rgFocus(tr, c) { if (!tr) return; const i = tr.querySelector(`[data-c=${c}]`); if (i) { i.focus(); i.select(); } }
  function rgPaste(e) {
    const inp = e.target, txt = (e.clipboardData || window.clipboardData).getData('text');
    if (!/[\t\n]/.test(txt.replace(/\n$/, ''))) return;
    e.preventDefault();
    let rows = txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((l) => l.split('\t'));
    const keys = RGC.map((x) => x[0]); // urutan kolom tabel, kolom Jumlah dilewati
    let map = null;
    const hdr = rows[0].map((h) => h.trim().toLowerCase());
    if (hdr.some((h) => /uraian/.test(h))) {
      map = hdr.map((h) => /^jumlah$|^total/.test(h) ? null : /^divisi/.test(h) ? 'division' : /ruang|sub bab/.test(h) ? 'room' : /uraian|pekerjaan|item/.test(h) ? 'desc' : /spes/.test(h) ? 'spec' : /^vol|qty|jumlah vol/.test(h) ? 'qty' : /^sat/.test(h) ? 'unit' : /harga/.test(h) ? 'price' : /ket|remark/.test(h) ? 'remark' : null);
      rows = rows.slice(1);
    }
    const tb = inp.closest('tbody'); let tr = inp.closest('tr'); const c0 = keys.indexOf(inp.dataset.c);
    rows.forEach((cells, ri) => {
      if (ri > 0) { tr = tr.nextElementSibling; if (!tr) { tb.insertAdjacentHTML('beforeend', rgRow({}, tb.children.length + 1, false)); tr = tb.lastElementChild; } }
      cells.forEach((v, ci) => { const k = map ? map[ci] : keys[c0 + ci]; if (!k || k === 'tot') return; const el = tr.querySelector(`[data-c=${k}]`); if (el) el.value = k === 'price' ? (C.parseNum(v) ? money(C.parseNum(v)) : '') : v.trim(); });
      rgLive(tr);
    });
    rgCommit(); W.toast(rows.length + ' baris ditempel');
  }
  function rgTsv(r) {
    const head = ['No'].concat(RGC.filter((x) => x[0] !== 'tot').map((x) => x[1])).concat(['Jumlah']);
    return [head].concat((r.items || []).map((it, i) => [i + 1].concat(RGK.map((k) => k === 'qty' ? String(it.qty || 0).replace('.', ',') : k === 'price' ? String(it.price || 0) : String(it[k] || '').replace(/[\t\n]/g, ' '))).concat([Math.round((Number(it.qty) || 0) * (Number(it.price) || 0))]))).map((r2) => r2.join('\t')).join('\n');
  }
  function rgXlsx(r) {
    if (!window.XLSXWrite) return W.toast('Penulis Excel belum dimuat');
    const items = r.items || [], N = items.length, H = 5;
    const rows = [[{ v: 'RENCANA ANGGARAN BIAYA (RAB)', s: 'b' }], [{ v: (r.projectName || '') + (r.client ? ' — ' + r.client : ''), s: 'b' }], [r.location || '', '', '', '', '', '', '', '', '', '', 'Versi: ' + (r.version || 'V1.0')], [],
      ['No', 'Divisi', 'Ruangan / sub bab', 'Uraian pekerjaan', 'Spesifikasi', 'Volume', 'Satuan', 'Harga satuan', 'Jumlah', 'Keterangan', 'ID (jangan diubah)'].map((v) => ({ v, s: 'h' }))];
    const ix = new Map(items.map((x, i) => [x.id, i])), cmap = { B: 'F', D: 'H', E: 'I' }, rowOf = (n) => H + 1 + n;
    const xf = (it, k, sty) => { const f = it[k + 'F'] && RF() ? RF().toExcel(it[k + 'F'], ix, cmap, rowOf) : null; const v = Number(it[k]) || 0; return f ? { f, v, s: sty } : { v, s: sty }; };
    items.forEach((it, i) => { const rr = H + 1 + i;
      rows.push([i + 1, { v: it.division || '', s: 'i' }, { v: it.room || '', s: 'i' }, { v: it.desc || '', s: 'i' }, { v: it.spec || '', s: 'i' }, xf(it, 'qty', 'iq'), { v: it.unit || '', s: 'i' }, xf(it, 'price', 'in'), { f: `F${rr}*H${rr}`, v: Math.round((Number(it.qty) || 0) * (Number(it.price) || 0)), s: 'n' }, { v: it.remark || '', s: 'i' }, it.id]); });
    for (let k = 0; k < 30; k++) { const rr = H + 1 + N + k; rows.push([N + k + 1, { v: '', s: 'i' }, { v: '', s: 'i' }, { v: '', s: 'i' }, { v: '', s: 'i' }, { v: '', s: 'iq' }, { v: '', s: 'i' }, { v: '', s: 'in' }, { f: `IF(F${rr}*H${rr}=0,"",F${rr}*H${rr})`, s: 'n' }, { v: '', s: 'i' }, '']); }
    const last = H + N + 30, T = S.rabTotals(r), s = last + 2;
    rows.push([]);
    rows.push(['', '', '', { v: 'Subtotal', s: 'b' }, '', '', '', '', { f: `SUM(I${H + 1}:I${last})`, v: T.subtotal, s: 'nb' }]);
    rows.push(['', '', '', 'Overhead (%)', '', '', '', { v: Number(r.ohPct) || 0, s: 'iq' }, { f: `ROUND(I${s}*H${s + 1}/100,0)`, v: T.overhead, s: 'n' }]);
    rows.push(['', '', '', 'Profit (%)', '', '', '', { v: Number(r.profitPct) || 0, s: 'iq' }, { f: `ROUND(I${s}*H${s + 2}/100,0)`, v: T.profit, s: 'n' }]);
    rows.push(['', '', '', 'Pajak (%)', '', '', '', { v: Number(r.taxPct) || 0, s: 'iq' }, { f: `ROUND((I${s}+I${s + 1}+I${s + 2})*H${s + 3}/100,0)`, v: T.tax, s: 'n' }]);
    rows.push(['', '', '', { v: 'GRAND TOTAL', s: 'b' }, '', '', '', '', { f: `I${s}+I${s + 1}+I${s + 2}+I${s + 3}`, v: T.grand, s: 'nb' }]);
    rows.push([]); rows.push(['', 'Isi/ubah sel kuning. Kolom Jumlah dihitung otomatis. Tambah item di baris kosong; jangan ubah kolom ID. Lalu impor lagi lewat tombol "Impor Excel" di aplikasi.']);
    const blob = window.XLSXWrite({ name: 'RAB', cols: [5, 16, 18, 40, 22, 10, 8, 14, 16, 22, 14], rows, freeze: H, hidden: [10] });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = ('RAB_' + (r.projectName || 'proyek') + '_' + (r.version || 'V1')).replace(/[^\w.-]+/g, '_') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
    W.toast('Excel diunduh — bisa dibuka di Excel atau Google Sheets');
  }
  async function rgImport(file) {
    try {
      if (!window.XLSXRead) throw new Error('pembaca Excel belum dimuat');
      const book = await window.XLSXRead(file), S0 = book.sheets[book.order[0]], g = (c, n) => S0[c + n];
      let hr = 0; for (let n = 1; n < 60 && !hr; n++) for (const c of 'ABCDEFGHIJ') if (/uraian/i.test(String(g(c, n) || ''))) { hr = n; break; }
      if (!hr) throw new Error('baris judul kolom "Uraian" tidak ditemukan');
      const FM = (book.formulas || {})[book.order[0]] || {};
      const cm = {}; 'ABCDEFGHIJKLMNOP'.split('').forEach((c) => { const h = String(g(c, hr) || '').toLowerCase(); if (/^jumlah$|^total/.test(h) && !/vol/.test(h)) cm.tot = cm.tot || c; const k = /^divisi/.test(h) ? 'division' : /ruang|sub bab/.test(h) ? 'room' : /uraian/.test(h) ? 'desc' : /spes/.test(h) ? 'spec' : /^vol/.test(h) ? 'qty' : /^sat/.test(h) ? 'unit' : /harga/.test(h) ? 'price' : /ket/.test(h) ? 'remark' : /^id/.test(h) ? 'id' : null; if (k && !cm[k]) cm[k] = c; });
      if (!cm.desc) throw new Error('kolom Uraian tidak ditemukan');
      const r = deep(curR()), old = new Map((r.items || []).map((x) => [x.id, x])), items = [], used = new Set(), rowItem = {}, fq = [];
      const num = (v) => typeof v === 'number' ? v : evalQty(String(v || '').replace(/^Rp\s*/i, '').replace(/\.(?=\d{3})/g, ''));
      for (let n = hr + 1; n < hr + 2000; n++) {
        const desc = String(g(cm.desc, n) || '').trim(); const lab = String(g('D', n) || '');
        if (/^(subtotal|grand total)/i.test(lab)) break;
        if (!desc) continue;
        const id = cm.id ? String(g(cm.id, n) || '') : '', o = (id && old.get(id)) || { id: C.uid(), comps: [], ahspId: '' }; used.add(o.id);
        const price = num(g(cm.price, n)) || 0, qty = num(g(cm.qty, n)) || 0;
        rowItem[n] = o.id; if (FM[cm.qty + n]) fq.push([o.id, 'qty', FM[cm.qty + n]]); if (FM[cm.price + n]) fq.push([o.id, 'price', FM[cm.price + n]]);
        items.push(Object.assign({}, o, { qtyF: undefined, priceF: undefined, division: String(g(cm.division, n) || o.division || 'Lain-lain').trim(), room: String(g(cm.room, n) || '').trim(), desc, spec: String(g(cm.spec, n) || '').trim(), unit: String(g(cm.unit, n) || '').trim(), qty, qtyExpr: '', price, remark: String(g(cm.remark, n) || '').trim(), manualPrice: o.ahspId ? price !== o.price : false }));
      }
      for (let n = hr + 1; n < hr + 2100; n++) { const lab = String(g('D', n) || '').toLowerCase(), v = g('H', n); if (typeof v !== 'number') continue; if (/^overhead/.test(lab)) r.ohPct = v; if (/^profit/.test(lab)) r.profitPct = v; if (/^pajak/.test(lab)) r.taxPct = v; }
      let nf2 = 0;
      if (RF() && fq.length) { const inv = { [cm.qty]: 'B', [cm.price]: 'D' }; if (cm.tot) inv[cm.tot] = 'E'; const byId3 = new Map(items.map((x) => [x.id, x]));
        fq.forEach(([iid, k, fx]) => { const v = RF().fromExcel(fx, (col, row) => (inv[col] && rowItem[row] ? { id: rowItem[row], col: inv[col] } : null)); if (v) { byId3.get(iid)[k + 'F'] = v; nf2++; } }); }
      items.forEach((x) => { if (!x.qtyF) delete x.qtyF; if (!x.priceF) delete x.priceF; });
      const gone = (r.items || []).filter((x) => !used.has(x.id)).length;
      const T0 = S.rabTotals(curR()); r.items = items; if (RF()) RF().evalRab(r); const T1 = S.rabTotals(r);
      if (!confirm(`Impor ${items.length} item dari Excel?${nf2 ? ` (${nf2} rumus ikut terbawa)` : ''}\n\nGrand total: ${rp(T0.grand)} → ${rp(T1.grand)}${gone ? `\n${gone} item yang tidak ada di Excel akan dihapus dari RAB.` : ''}`)) return;
      await saveRab(r); W.render(); W.toast('RAB diperbarui dari Excel');
    } catch (err) { W.toast('Gagal impor: ' + err.message); }
  }
  // event spreadsheet (didaftarkan sekali)
  document.addEventListener('input', (e) => { const i = e.target; if (!i.closest || !i.closest('table.rg') || i.closest('table.rap') || i.readOnly) return; rgLive(i.closest('tr')); rgQueue(); });
  document.addEventListener('keydown', (e) => {
    const i = e.target; if (!i.closest || !i.closest('table.rg') || i.closest('table.rap')) return;
    const tr = i.closest('tr'), c = i.dataset.c;
    if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.altKey)) { e.preventDefault(); let n = e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling; if (!n && !e.shiftKey && !i.readOnly) { rgCommit(); n = tr.nextElementSibling; } rgFocus(n, c); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); rgFocus(tr.previousElementSibling, c); }
  });
  // ketik uraian → pilih dari daftar analisa → satuan, harga & divisi terisi otomatis
  document.addEventListener('change', (e) => {
    const i = e.target; if (!i.closest || !i.closest('table.rg') || i.dataset.c !== 'desc' || i.readOnly) return;
    const v = i.value.trim().toLowerCase(); if (!v) return;
    const a = W.of('ahsp').find((x) => x.name.trim().toLowerCase() === v); if (!a) return;
    const tr = i.closest('tr'), set = (k, val) => { const el = tr.querySelector(`[data-c=${k}]`); if (el) el.value = val; };
    const k = S.ahspCalc(a, prices());
    set('unit', a.unit || ''); set('price', money(k.total)); if (!tr.querySelector('[data-c=division]').value) set('division', S.DIVISIONS.includes(a.division) ? a.division : 'Custom');
    if (!tr.querySelector('[data-c=qty]').value) { const q = tr.querySelector('[data-c=qty]'); setTimeout(() => q.focus(), 0); }
    tr.dataset.ahsp = a.id; rgLive(tr); rgQueue(); W.toast('Harga dari analisa: ' + rp(k.total) + ' / ' + (a.unit || ''));
  });
  document.addEventListener('paste', (e) => { const i = e.target; if (i.closest && i.closest('table.rg') && !i.readOnly) rgPaste(e); });
  document.addEventListener('focusout', (e) => { const i = e.target; if (!i.dataset || !i.closest || !i.closest('table.rg') || i.closest('table.rap')) return; const fb = $('#rgFx'); if (fb) fb.hidden = true;
    if (i.dataset.f && i.value === i.dataset.f) { i.value = i.dataset.shown; return; }
    if (i.dataset.c === 'price' && !i.readOnly && !(RF() && RF().isFormula(i.value))) { const v = C.parseNum(i.value); i.value = v ? money(v) : ''; } });
  document.addEventListener('focusin', (e) => { const i = e.target; if (!i.dataset || !i.closest || !i.closest('table.rg') || i.closest('table.rap')) return; const fb = $('#rgFx');
    if (i.dataset.f) { if (!i.readOnly) { i.value = i.dataset.f; setTimeout(() => { try { i.setSelectionRange(i.value.length, i.value.length); } catch (er) {} }, 0); } if (fb) { fb.hidden = false; $('#rgFxT').textContent = ' ' + i.dataset.f + '  →  ' + i.dataset.shown; } }
    else if (fb) fb.hidden = true; });
  document.addEventListener('change', (e) => { if (e.target.id === 'rgImp') { const f = e.target.files[0]; e.target.value = ''; if (f) rgImport(f); } });
  function rgMenu(id, el) {
    document.querySelectorAll('.kpop').forEach((x) => x.remove());
    const m = document.createElement('div'); m.className = 'kpop';
    m.innerHTML = [['s-rg-up', '↑', 'Pindah ke atas'], ['s-rg-down', '↓', 'Pindah ke bawah'], ['s-rg-ins', '＋', 'Sisipkan baris di bawah'], ['s-rg-dup', '⧉', 'Duplikat baris'], ['s-rg-form', '✎', 'Buka form (analisa harga)'], ['s-rg-del', '✕', 'Hapus baris']].map(([a, i2, l]) => `<button data-act="${a}" data-id="${esc(id)}"><span>${i2}</span>${l}</button>`).join('');
    document.body.appendChild(m); const b = el.getBoundingClientRect();
    m.style.top = Math.min(window.innerHeight - 280, b.bottom + 4) + window.scrollY + 'px'; m.style.left = Math.max(8, b.right - 230) + 'px';
    setTimeout(() => document.addEventListener('click', function off(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('click', off, true); } }, true), 0);
    m.addEventListener('click', () => setTimeout(() => m.remove(), 0));
  }
  async function rgOp(a, id) {
    clearTimeout(rgTimer); await rgCommit();
    const r = deep(curR()), i = r.items.findIndex((x) => x.id === id); if (i < 0) return;
    if (a === 's-rg-up' && i > 0) [r.items[i - 1], r.items[i]] = [r.items[i], r.items[i - 1]];
    else if (a === 's-rg-down' && i < r.items.length - 1) [r.items[i + 1], r.items[i]] = [r.items[i], r.items[i + 1]];
    else if (a === 's-rg-dup') r.items.splice(i + 1, 0, Object.assign(deep(r.items[i]), { id: C.uid() }));
    else if (a === 's-rg-ins') r.items.splice(i + 1, 0, { id: C.uid(), division: r.items[i].division, room: r.items[i].room, desc: '', qty: 0, price: 0, unit: '', comps: [] });
    else if (a === 's-rg-del') { if (!confirm('Hapus baris "' + (r.items[i].desc || 'kosong') + '"?')) return; r.items.splice(i, 1); }
    else if (a === 's-rg-form') { rItemForm(curR(), i); return; }
    await saveRab(r); W.render();
  }

  window.Studio = {
    init(api) { W = api; }, SEEDS, vQuotes, vData, settingsCard, projectLinks, click, submit, input, change,
    _t: { evalQty },
  };
})();
