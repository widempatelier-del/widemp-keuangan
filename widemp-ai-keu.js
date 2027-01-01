/* Widemp Keuangan — Asisten AI (Gemini Free Tier + Offline Parser) & Tombol WhatsApp Otomatis */
(function (root) {
  'use strict';
  let W = null;
  let draftRows = [];

  const AI = () => root.WidempAI;

  function findClientPhone(nameOrProj, fallbackContact) {
    const pick = (s) => {
      const m = String(s || '').match(/(?:\+?62|0)8[\d\s-]{7,13}/);
      return m ? m[0].replace(/\D/g, '') : '';
    };
    const fromFb = pick(fallbackContact);
    if (fromFb) return fromFb;
    const target = String(nameOrProj || '').toLowerCase().replace(/\s*\(.*\)$/, '').trim();
    if (!target || !W) return '';
    const cl = W.of('client').find((c) => c.name && (c.name.toLowerCase() === target || target.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(target)));
    if (cl && cl.phone) return pick(cl.phone);
    const pr = W.of('project').find((p) => p.client && p.client.toLowerCase() === target && p.phone);
    if (pr && pr.phone) return pick(pr.phone);
    return '';
  }

  function bioUrl() {
    const c = W.cfg();
    const wa = AI().normalizePhone(c.phone || '082251613598');
    const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
    return base + 'bio/' + (wa && wa !== '6282251613598' ? '?wa=' + wa : '');
  }

  function konsultasiUrl() {
    const c = W.cfg();
    const wa = AI().normalizePhone(c.phone || '082251613598');
    const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
    return base + 'konsultasi/' + (wa && wa !== '6282251613598' ? '?wa=' + wa : '');
  }

  function settingsCard() {
    const ai = AI();
    const key = ai.getKey();
    const mdl = ai.getModel();
    const bUrl = bioUrl();
    const kUrl = konsultasiUrl();
    return `
    <h2>Asisten AI (Gemini API Gratis)</h2>
    <div class="card">
      <div class="s muted">Dipakai bersama oleh <b>Widemp Keuangan</b> &amp; <b>Widemp Proyek</b> untuk input cepat dari catatan WA / foto nota, ringkasan Site Visit, dan batching konten. API Key disimpan <b>hanya di browser perangkat ini</b> (tidak pernah diunggah ke GitHub).</div>
      <label>Gemini API Key (gratis di <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>)</label>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="aiKey" type="password" value="${W.esc(key)}" placeholder="AIzaSy…" autocomplete="off" style="flex:1">
        <button class="btn sm" type="button" data-act="ai-toggle-key">Lihat</button>
      </div>
      <label>Model AI</label>
      <select id="aiModel">${ai.MODELS.map(([v, l]) => W.opt(v, l, mdl === v)).join('')}</select>
      <div class="actions">
        <button class="btn sm primary" type="button" data-act="ai-save-cfg">Simpan AI</button>
        <button class="btn sm" type="button" data-act="ai-test-cfg">Uji koneksi</button>
        ${key ? '<button class="btn sm danger" type="button" data-act="ai-clear-cfg">Hapus Key</button>' : ''}
      </div>
      <div class="s" id="aiCfgStat" style="margin-top:6px">${key ? '✓ API Key tersimpan di perangkat ini (' + W.esc(mdl) + ').' : 'Belum diatur — fitur Parse Otomatis (Offline / Tempel Tabel) tetap bisa dipakai tanpa API Key.'}</div>
    </div>
    <h2>Link Bio IG / TikTok &amp; Form Konsultasi</h2>
    <div class="card">
      <div class="s muted"><b>Link Bio Utama (Pasang di Bio IG &amp; TikTok):</b> Tampilan mobile 1-klik berisi tombol Konsultasi, Chat WA Langsung, Rumah/Interior, Kafe/Ruko, dan Opsi Pengawasan MK.</div>
      <input readonly value="${W.esc(bUrl)}" style="margin-top:6px;font-size:12.5px">
      <div class="actions">
        <button class="btn sm primary" type="button" data-act="ai-copy-bio">Salin Link Bio</button>
        <a class="btn sm" href="${W.esc(bUrl)}" target="_blank" rel="noopener">Buka Bio ↗</a>
      </div>
      <div class="s muted" style="margin-top:10px"><b>Link Langsung Form Brief Konsultasi:</b></div>
      <input id="aiKonsulUrl" readonly value="${W.esc(kUrl)}" style="margin-top:6px;font-size:12.5px">
      <div class="actions">
        <button class="btn sm" type="button" data-act="ai-copy-konsul">Salin Link Form</button>
        <a class="btn sm" href="${W.esc(kUrl)}" target="_blank" rel="noopener">Buka Form ↗</a>
      </div>
    </div>`;
  }

  /* ---------- Prompt Builder for Web AI & Gemini API ---------- */
  function buildTxPrompt(rawText, defaultDate) {
    const accs = W.of('account').filter((a) => (a.scope || 'usaha') !== 'arsip').map((a) => a.name);
    const projs = W.of('project').filter((p) => p.status !== 'batal').map((p) => p.name);
    const cIn = W.cats('in'), cOut = W.cats('out');
    return [
      'Ubah catatan/nota transaksi di bawah ini menjadi array JSON transaksi untuk Widemp Keuangan.',
      'Tanggal default bila tidak disebutkan: ' + defaultDate,
      'Daftar Akun kas yang tersedia: ' + JSON.stringify(accs),
      'Daftar Proyek yang tersedia: ' + JSON.stringify(projs) + ' (kosongkan "" jika pengeluaran operasional kantor/studio)',
      'Kategori Pemasukan (kind="in"): ' + JSON.stringify(cIn),
      'Kategori Pengeluaran (kind="out"): ' + JSON.stringify(cOut),
      '',
      'Kembalikan HANYA JSON array dengan format tiap objek:',
      '[{"date":"YYYY-MM-DD","account":"nama akun","kind":"out|in","project":"nama proyek atau kosong","category":"nama kategori paling cocok","amount":650000,"note":"uraian singkat rapi","needsCheck":false}]',
      'Aturan: hitung perkalian harga (mis. 15 sak @68rb -> 1020000), pisahkan jika ada beberapa item dalam 1 kalimat, amount berupa angka bulat Rupiah tanpa titik/simbol, set needsCheck=true bila akun atau nominal meragukan.',
      '',
      rawText ? 'Catatan mentah:\n"""\n' + rawText + '\n"""' : 'Baca seluruh item/total transaksi dari foto nota terlampir.',
    ].join('\n');
  }

  /* ---------- Modal: AI Quick-Entry Transaksi Harian ---------- */
  function renderDraftRows() {
    const box = document.getElementById('aiTxPrev');
    if (!box) return;
    if (!draftRows.length) { box.innerHTML = ''; return; }
    const accs = W.of('account');
    const projs = W.of('project').filter((p) => p.status !== 'batal');
    const totIn = draftRows.filter((r) => r.kind === 'in').reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totOut = draftRows.filter((r) => r.kind === 'out').reduce((s, r) => s + (Number(r.amount) || 0), 0);

    box.innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:14px 0 8px">
        <b>Preview ${draftRows.length} Transaksi</b>
        <span class="badge ok">Masuk: ${W.C.fmtRp(totIn)}</span>
        <span class="badge late">Keluar: ${W.C.fmtRp(totOut)}</span>
      </div>
      ${draftRows.map((r, i) => {
        const pool = W.cats(r.kind);
        return `<div class="card ai-tx-r" data-idx="${i}" style="padding:10px;margin-bottom:8px;${r.needsCheck ? 'border:1.5px solid #c97a2b;' : ''}">
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
            <b style="font-size:12.5px">#${i + 1}</b>
            ${r.needsCheck ? '<span class="badge">Perlu cek akun/nominal</span>' : ''}
            <span style="flex:1"></span>
            <button type="button" class="btn sm danger" data-act="ai-rm-row" data-idx="${i}" style="padding:3px 9px">✕</button>
          </div>
          <div class="cols">
            <div><label>Tanggal</label><input type="date" data-f="date" value="${W.esc(r.date)}"></div>
            <div><label>Akun kas</label><select data-f="accountId">${accs.map((a) => W.opt(a.id, a.name, a.id === r.accountId)).join('')}</select></div>
          </div>
          <div class="cols">
            <div><label>Jenis</label><select data-f="kind">${W.opt('out', 'Keluar', r.kind === 'out')}${W.opt('in', 'Masuk', r.kind === 'in')}</select></div>
            <div><label>Proyek</label><select data-f="projectId"><option value="">Tanpa proyek (kantor)</option>${projs.map((p) => W.opt(p.id, p.name, p.id === r.projectId)).join('')}</select></div>
          </div>
          <div class="cols">
            <div><label>Kategori</label><select data-f="category">${pool.map((c) => W.opt(c, c, c === r.category)).join('')}</select></div>
            <div><label>Jumlah (Rp)</label><input class="money" inputmode="numeric" data-f="amount" value="${W.fmtMoneyInput(r.amount)}"></div>
          </div>
          <label>Catatan</label><input data-f="note" value="${W.esc(r.note)}">
        </div>`;
      }).join('')}
      <div class="actions" style="margin-top:12px">
        <button type="button" class="btn primary" data-act="ai-save-txs">✓ Simpan Semua (${draftRows.length} Transaksi)</button>
        <button type="button" class="btn" type="button" data-act="ai-clear-rows">Reset preview</button>
      </div>`;

    box.querySelectorAll('.ai-tx-r').forEach((card) => {
      const idx = Number(card.dataset.idx);
      card.addEventListener('input', (e) => {
        const f = e.target.dataset.f;
        if (!f || !draftRows[idx]) return;
        if (f === 'amount') draftRows[idx].amount = W.C.parseNum(e.target.value);
        else draftRows[idx][f] = e.target.value;
      });
      card.addEventListener('change', (e) => {
        const f = e.target.dataset.f;
        if (!f || !draftRows[idx]) return;
        if (f === 'kind') {
          draftRows[idx].kind = e.target.value;
          draftRows[idx].category = W.cats(e.target.value)[0] || 'Lainnya';
          renderDraftRows();
        } else if (f === 'amount') {
          draftRows[idx].amount = W.C.parseNum(e.target.value);
          renderDraftRows();
        } else {
          draftRows[idx][f] = e.target.value;
          draftRows[idx].needsCheck = false;
        }
      });
    });
  }

  function openSmartTx() {
    draftRows = [];
    const ai = AI();
    const hasKey = ai.hasKey();
    W.openSheet(`<form data-form="view" id="aiTxForm">
      ${W.head('✨ Catat Cepat Transaksi (AI / WA / Nota)')}
      <div class="muted s" style="margin-bottom:10px">Ketik catatan acak dari WA, tempel hasil tabel Prompt 1, atau unggah foto struk/nota. Sistem otomatis memecah menjadi baris transaksi siap simpan.</div>
      <div class="cols">
        <div><label>Tanggal default</label><input type="date" id="aiTxDate" value="${W.C.isoDate()}"></div>
        <div><label>Foto nota / struk (opsional, pakai Gemini AI)</label><input type="file" id="aiTxFiles" accept="image/*" multiple></div>
      </div>
      <label>Catatan mentah / tabel Prompt 1 / JSON</label>
      <textarea id="aiTxInput" rows="5" placeholder="Contoh:&#10;beli semen 15 sak @68rb sama pasir 1 truk 1,2jt tunai proyek rumah pak hendra&#10;trf bca dp multipleks hpl 4,5jt kafe senja&#10;bensin site visit 135rb"></textarea>
      <div class="actions" style="margin-top:10px">
        ${hasKey ? '<button type="button" class="btn primary" data-act="ai-run-gemini" id="aiRunBtn">✨ Proses dengan Gemini AI</button>' : ''}
        <button type="button" class="btn ${hasKey ? '' : 'primary'}" data-act="ai-run-local">⚡ Parse Otomatis (Offline / Tabel)</button>
        <button type="button" class="btn sm" data-act="ai-copy-prompt">📋 Salin Prompt Web AI</button>
      </div>
      ${!hasKey ? '<div class="s muted" style="margin-top:6px">Ingin scan foto nota &amp; teks super rumit langsung di sini? Isi <b>Gemini API Key gratis</b> di menu Data → Pengaturan.</div>' : ''}
      <div id="aiTxStat" class="s" style="margin-top:8px"></div>
      <div id="aiTxPrev"></div>
      <div class="actions" style="margin-top:14px"><button type="button" class="btn sm" data-act="close">Tutup</button></div>
    </form>`, true);
  }

  function txCtx() {
    const dt = (document.getElementById('aiTxDate') && document.getElementById('aiTxDate').value) || W.C.isoDate();
    return {
      defaultDate: dt,
      accounts: W.of('account'),
      projects: W.of('project').filter((p) => p.status !== 'batal'),
      cats: { in: W.cats('in'), out: W.cats('out') },
    };
  }

  async function runGeminiTx() {
    const raw = (document.getElementById('aiTxInput') && document.getElementById('aiTxInput').value.trim()) || '';
    const files = (document.getElementById('aiTxFiles') && [...document.getElementById('aiTxFiles').files]) || [];
    if (!raw && !files.length) return W.toast('Isi catatan teks atau pilih foto nota dulu');
    const st = document.getElementById('aiTxStat');
    const btn = document.getElementById('aiRunBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Memproses dengan Gemini…'; }
    if (st) st.textContent = 'Membaca catatan & mencocokkan akun/proyek Widemp…';
    try {
      const ctx = txCtx();
      const prompt = buildTxPrompt(raw, ctx.defaultDate);
      const res = await AI().callGemini({ prompt, files, json: true });
      const rows = AI().parseTxFromAnyText(JSON.stringify(res), ctx);
      if (!rows.length) throw new Error('Tidak ada baris transaksi yang ditemukan.');
      draftRows = rows;
      if (st) st.textContent = '✓ Berhasil membaca ' + rows.length + ' transaksi. Periksa singkat di bawah lalu klik Simpan Semua.';
      renderDraftRows();
    } catch (err) {
      if (st) st.innerHTML = '<span style="color:#b3392f">⚠ ' + W.esc(err.message) + '</span>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Proses dengan Gemini AI'; }
    }
  }

  function runLocalTx() {
    const raw = (document.getElementById('aiTxInput') && document.getElementById('aiTxInput').value.trim()) || '';
    const st = document.getElementById('aiTxStat');
    if (!raw) return W.toast('Tempel catatan WA, tabel Prompt 1, atau JSON dulu');
    const rows = AI().parseTxFromAnyText(raw, txCtx());
    if (!rows.length) {
      if (st) st.innerHTML = '<span style="color:#b3392f">Belum ditemukan angka nominal. Sertakan nominal seperti 650rb, 1,2jt, atau tempel tabel Prompt 1.</span>';
      return;
    }
    draftRows = rows;
    if (st) st.textContent = '✓ Ditemukan ' + rows.length + ' transaksi (mode offline). Cek ulang akun/kategori lalu klik Simpan Semua.';
    renderDraftRows();
  }

  async function saveDraftTxs() {
    const valid = draftRows.filter((r) => Number(r.amount) > 0 && r.accountId);
    if (!valid.length) return W.toast('Minimal 1 transaksi dengan nominal > 0 dan akun terisi');
    const list = valid.map((r) => ['tx', {
      date: r.date || W.C.isoDate(),
      accountId: r.accountId,
      kind: r.kind === 'in' ? 'in' : 'out',
      projectId: r.projectId || '',
      category: r.category || 'Lainnya',
      amount: Math.round(Number(r.amount) || 0),
      note: String(r.note || '').trim(),
    }]);
    await W.saveMany(list);
    draftRows = [];
    W.closeSheet();
    W.render();
    W.toast('✓ ' + list.length + ' transaksi berhasil disimpan ke Widemp Keuangan');
  }

  /* ---------- WhatsApp One-Click Senders (Zero-AI) ---------- */
  function sendDocWa(id) {
    const r = W.byId(id);
    if (!r) return;
    const c = W.cfg();
    const inv = r.type === 'invoice';
    const amt = inv ? W.C.invoiceTotals(r).total : r.amount;
    const who = (inv ? r.billTo : r.from) || 'Bapak/Ibu';
    const p = r.projectId ? W.byId(r.projectId) : null;
    const phone = findClientPhone(who, (p && p.phone) || '');
    let text = '';
    if (inv) {
      text = [
        'Halo ' + who + ', semoga sehat selalu.',
        '',
        'Berikut kami sampaikan rincian Invoice dari *' + c.businessName + '*:',
        '• Nomor Invoice: ' + r.number,
        r.projectLabel ? '• Proyek: ' + r.projectLabel : '',
        '• Total Tagihan: *' + W.C.fmtRp(amt) + '*',
        r.dueDate ? '• Jatuh Tempo: ' + W.fmtDate(r.dueDate) : '',
        '',
        'Pembayaran dapat ditransfer ke:',
        c.bank + ' · No. Rek: *' + c.accNo + '*',
        'a.n. ' + c.accName,
        '',
        'File PDF invoice kami lampirkan terpisah. Mohon konfirmasi bukti transfer jika sudah dilakukan ya. Terima kasih banyak!',
      ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
    } else {
      text = [
        'Halo ' + who + ',',
        '',
        'Terima kasih, pembayaran Anda telah kami terima dengan rincian Kwitansi *' + c.businessName + '*:',
        '• Nomor Kwitansi: ' + r.number,
        r.projectLabel ? '• Proyek: ' + r.projectLabel : '',
        '• Jumlah Diterima: *' + W.C.fmtRp(amt) + '*',
        '• Tanggal: ' + W.fmtDate(r.date),
        '',
        'File PDF kwitansi resmi kami lampirkan. Terima kasih atas kepercayaannya!',
      ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
    }
    window.open(AI().waUrl(phone, text), '_blank', 'noopener');
  }

  function sendPiutangWa(termId, projId) {
    const t = W.byId(termId), p = W.byId(projId);
    if (!t || !p) return;
    const c = W.cfg();
    const sum = W.C.projectSummary(p, W.of('term').filter((x) => x.projectId === p.id), W.of('tx'));
    const row = sum.sched.find((x) => x.id === t.id) || t;
    const inv = W.of('invoice').find((i) => i.termId === t.id || (i.termIds || []).includes(t.id));
    const rem = row.remaining != null ? row.remaining : row.amount;
    const today = W.C.isoDate();
    const late = row.dueDate && row.dueDate < today;
    const who = p.client || 'Bapak/Ibu';
    const phone = findClientPhone(who, p.phone || '');
    const text = [
      'Halo ' + who + ', semoga sehat selalu.',
      '',
      'Izin menyampaikan pengingat pembayaran termin untuk proyek *' + p.name + '*:',
      '• Termin: ' + row.label,
      inv ? '• Nomor Invoice: ' + inv.number : '',
      '• Sisa Tagihan: *' + W.C.fmtRp(rem) + '*',
      row.dueDate ? '• Jatuh Tempo: ' + W.fmtDate(row.dueDate) + (late ? ' (lewat jatuh tempo)' : '') : '',
      '',
      'Pembayaran dapat ditransfer ke:',
      c.bank + ' · No. Rek: *' + c.accNo + '*',
      'a.n. ' + c.accName,
      '',
      'Jika sudah dilakukan pembayaran, mohon berkenan kirim bukti transfer agar segera kami terbitkan kwitansinya. Terima kasih banyak!',
    ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
    window.open(AI().waUrl(phone, text), '_blank', 'noopener');
  }

  function sendQuoteWa(id) {
    const q = W.byId(id);
    if (!q || !root.StudioCore) return;
    const S = root.StudioCore, c = W.cfg();
    const T = S.quoteTotals(q);
    const who = q.client || 'Bapak/Ibu';
    const phone = findClientPhone(who, q.contact || '');
    const text = [
      'Halo ' + who + ', terima kasih atas waktunya berdiskusi dengan *' + c.businessName + '*.',
      '',
      'Berikut kami sampaikan ringkasan Penawaran *' + S.qLabel(q) + '*:',
      '• Nomor Penawaran: ' + q.number,
      q.projectName ? '• Proyek: ' + q.projectName : '',
      q.location ? '• Lokasi: ' + q.location : '',
      q.area ? '• Perkiraan Luas: ± ' + W.C.fmtNum(q.area) + ' m²' : '',
      '• Total Penawaran: *' + W.C.fmtRp(T.total) + '*',
      '',
      'Dokumen PDF lengkap beserta rincian lingkup & jadwal pembayaran kami lampirkan. Jika ada yang ingin disesuaikan atau didiskusikan, silakan kabari saya ya. Terima kasih!',
    ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
    window.open(AI().waUrl(phone, text), '_blank', 'noopener');
  }

  async function click(act, el) {
    if (act === 'ai-smart-tx') { openSmartTx(); return true; }
    if (act === 'ai-toggle-key') {
      const inp = document.getElementById('aiKey');
      if (inp) { inp.type = inp.type === 'password' ? 'text' : 'password'; el.textContent = inp.type === 'password' ? 'Lihat' : 'Sembunyi'; }
      return true;
    }
    if (act === 'ai-save-cfg') {
      const k = (document.getElementById('aiKey') && document.getElementById('aiKey').value.trim()) || '';
      const m = (document.getElementById('aiModel') && document.getElementById('aiModel').value) || AI().DEFAULT_MODEL;
      AI().setKey(k); AI().setModel(m);
      W.toast(k ? '✓ API Key Gemini tersimpan di browser ini' : 'API Key dikosongkan');
      W.render();
      return true;
    }
    if (act === 'ai-clear-cfg') {
      AI().setKey('');
      W.toast('API Key dihapus dari perangkat ini');
      W.render();
      return true;
    }
    if (act === 'ai-test-cfg') {
      const k = (document.getElementById('aiKey') && document.getElementById('aiKey').value.trim()) || '';
      const m = (document.getElementById('aiModel') && document.getElementById('aiModel').value) || AI().DEFAULT_MODEL;
      if (k) { AI().setKey(k); AI().setModel(m); }
      const st = document.getElementById('aiCfgStat');
      if (st) st.textContent = 'Menguji koneksi ke Gemini API…';
      try {
        const res = await AI().testConnection();
        if (st) st.innerHTML = '<span style="color:#2f6b48">✓ Terhubung ke ' + W.esc(AI().getModel()) + ' (respons: ' + W.esc(res.slice(0, 30)) + ')</span>';
        W.toast('✓ Koneksi Gemini AI berhasil!');
      } catch (err) {
        if (st) st.innerHTML = '<span style="color:#b3392f">⚠ ' + W.esc(err.message) + '</span>';
      }
      return true;
    }
    if (act === 'ai-copy-bio') {
      const u = bioUrl();
      try { await navigator.clipboard.writeText(u); W.toast('✓ Link Bio IG/TikTok tersalin'); }
      catch (err) { W.toast('Salin manual dari kotak link di atas'); }
      return true;
    }
    if (act === 'ai-copy-konsul') {
      const u = konsultasiUrl();
      try { await navigator.clipboard.writeText(u); W.toast('✓ Link form konsultasi tersalin'); }
      catch (err) { W.toast('Salin manual dari kotak link di atas'); }
      return true;
    }
    if (act === 'ai-run-gemini') { await runGeminiTx(); return true; }
    if (act === 'ai-run-local') { runLocalTx(); return true; }
    if (act === 'ai-copy-prompt') {
      const raw = (document.getElementById('aiTxInput') && document.getElementById('aiTxInput').value.trim()) || '';
      const p = buildTxPrompt(raw, txCtx().defaultDate);
      try { await navigator.clipboard.writeText(p); W.toast('✓ Prompt tersalin! Tempel ke Gemini/ChatGPT Web lalu paste hasilnya ke sini.'); }
      catch (err) { W.toast('Gagal menyalin otomatis'); }
      return true;
    }
    if (act === 'ai-rm-row') {
      draftRows.splice(Number(el.dataset.idx), 1);
      renderDraftRows();
      return true;
    }
    if (act === 'ai-clear-rows') { draftRows = []; renderDraftRows(); return true; }
    if (act === 'ai-save-txs') { await saveDraftTxs(); return true; }
    if (act === 'ai-wa-doc') { sendDocWa(el.dataset.id); return true; }
    if (act === 'ai-wa-piutang') { sendPiutangWa(el.dataset.term, el.dataset.project); return true; }
    if (act === 'ai-wa-quote') { sendQuoteWa(el.dataset.id); return true; }
    return false;
  }

  root.WidempAIKeu = {
    init(api) { W = api; },
    settingsCard,
    openSmartTx,
    click,
  };
})(typeof self !== 'undefined' ? self : this);
