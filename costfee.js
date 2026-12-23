/* Widemp Cost & Fee — keuangan proyek model Cost + Fee (dana proyek terpisah dari management fee) */
(() => {
  'use strict';
  const C = window.Core;
  let W = null; // API dari app.js
  const esc = (s) => W.esc(s), rp = (n) => C.fmtRp(n), nf = C.fmtNum, opt = (v, l, s) => W.opt(v, l, s);
  const money = (v) => W.fmtMoneyInput(v), fd = (d) => (d ? W.fmtDate(d) : '-');
  const sum = (a, f) => a.reduce((s, x) => s + (Number(f ? f(x) : x) || 0), 0);
  const today = () => C.isoDate();
  const uidn = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const CAT = [['material', 'Material'], ['upah', 'Upah / tukang'], ['subkon', 'Subkontraktor'], ['alat', 'Peralatan'], ['transport', 'Transportasi'], ['ops', 'Operasional lapangan'], ['awas', 'Pengawasan'], ['izin', 'Perizinan'], ['lain', 'Lain-lain']];
  const CATL = Object.fromEntries(CAT), DIRECT = new Set(['material', 'upah', 'subkon', 'alat']);
  const CST = { draft: ['Draf', ''], diajukan: ['Diajukan', 'bill'], disetujui: ['Disetujui', 'ok'], ditolak: ['Ditolak', 'late'], batal: ['Dibatalkan', 'late'] };
  const MSS = { rencana: ['Rencana', ''], diajukan: ['Diajukan', 'bill'], disetujui: ['Disetujui', 'ok'] };
  const DEF_MS = [['Inisiasi proyek', 20], ['Desain & perencanaan', 20], ['Pengadaan', 20], ['Pelaksanaan konstruksi', 30], ['Serah terima', 10]];
  const METHODS = ['Transfer bank', 'Tunai', 'QRIS / e-wallet', 'Giro / cek'];
  const isCF = (p) => !!(p && !p.deleted && p.model === 'costfee');
  const cfProjects = () => W.of('project').filter(isCF);
  const badge = (m, k) => `<span class="badge ${(m[k] || ['', ''])[1]}">${(m[k] || [k])[0]}</span>`;
  const used = new Set(); // pencegah simpan ganda (idempoten per form)

  /* ---------------- audit ---------------- */
  async function audit(projectId, ref, action, detail) {
    await W.save('audit', { at: Date.now(), date: today(), projectId: projectId || '', ref: ref || '', action, detail: detail || '' });
  }
  const logOf = (ref) => W.of('audit').filter((a) => a.ref === ref).sort((a, b) => b.at - a.at);
  const logHtml = (list) => list.length ? list.map((a) => `<div class="row"><div class="grow"><div class="t" style="font-size:13px">${esc(a.action)}</div><div class="s">${new Date(a.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}${a.detail ? ' · ' + esc(a.detail) : ''}</div></div></div>`).join('') : '<div class="empty">Belum ada riwayat.</div>';

  /* ---------------- file nota (lokal + Drive) ---------------- */
  const fdb = () => new Promise((res) => { const r = indexedDB.open('widemp-keu-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  async function fput(id, blob) { const db = await fdb(); if (!db) return; await new Promise((res) => { const t = db.transaction('f', 'readwrite'); t.objectStore('f').put(blob, id); t.oncomplete = res; t.onerror = res; }); }
  async function fget(id) { const db = await fdb(); if (!db) return null; return new Promise((res) => { const q = db.transaction('f').objectStore('f').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
  async function shrink(file) {
    if (!/^image\//.test(file.type)) return file;
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      return await new Promise((res) => cv.toBlob((b) => res(b || file), 'image/jpeg', 0.72));
    } catch (e) { return file; }
  }
  async function attach(files, label) {
    const out = [];
    for (const f of files) {
      const b = await shrink(f), id = 'nf-' + uidn(), name = (label || 'nota').replace(/[^\w.-]+/g, '_').slice(0, 40) + '_' + id.slice(3) + (b.type === 'image/jpeg' ? '.jpg' : '.' + (f.name.split('.').pop() || 'bin'));
      await fput(id, b); const a = { id, name, type: b.type };
      try { if (W.DS.isConnected() && navigator.onLine) a.driveId = await W.DS.uploadFile('Nota Proyek', name, b); } catch (e) { console.warn('upload nota', e); }
      out.push(a);
    }
    return out;
  }

  /* ---------------- perhitungan ---------------- */
  const paidOf = (c) => sum((c.pays || []).filter((x) => !x.void), (x) => x.amount);
  function feeSched(p) {
    const terms = W.of('term').filter((t) => t.projectId === p.id);
    return C.projectSummary(p, terms, W.of('tx')).sched;
  }
  const invOfTerm = (tid) => W.of('invoice').find((i) => i.termId === tid);
  const invNet = (i) => { const T = C.invoiceTotals(i); return T.subtotal - T.discount; };
  function calc(p) {
    const costs = W.of('cfcost').filter((c) => c.projectId === p.id);
    const ok = costs.filter((c) => c.status === 'disetujui'), pend = costs.filter((c) => c.status === 'diajukan');
    const approved = sum(ok, (c) => c.amount), committed = approved + sum(pend, (c) => c.amount), paid = sum(ok, paidOf);
    const lines = p.cfBudget || [], budget = sum(lines, (l) => l.amount), direct = sum(lines.filter((l) => DIRECT.has(l.cat)), (l) => l.amount);
    const cont = Math.round(budget * (Number(p.contPct) || 0) / 100), totalBudget = budget + cont;
    const byCat = CAT.map(([k, l]) => ({ k, l, budget: sum(lines.filter((x) => x.cat === k), (x) => x.amount), approved: sum(ok.filter((c) => c.cat === k), (c) => c.amount), paid: sum(ok.filter((c) => c.cat === k), paidOf), committed: sum(ok.concat(pend).filter((c) => c.cat === k), (c) => c.amount) })).filter((r) => r.budget || r.committed);
    const fund = W.of('cffund').filter((f) => f.projectId === p.id && f.status !== 'void');
    const fundIn = sum(fund.filter((f) => f.dir === 'in'), (f) => f.amount), fundOutOther = sum(fund.filter((f) => f.dir === 'out'), (f) => f.amount);
    const fundBal = fundIn - fundOutOther - paid;
    const sched = feeSched(p), feeTotal = sum(sched, (t) => t.amount), earned = sum(sched.filter((t) => t.msStatus === 'disetujui'), (t) => t.amount);
    const invs = W.of('invoice').filter((i) => i.projectId === p.id), invoiced = sum(invs.filter((i) => i.termId), invNet);
    const received = sum(W.of('tx').filter((t) => t.kind === 'in' && t.projectId === p.id), (t) => t.amount);
    const invTermIds = new Set(invs.map((i) => i.termId).filter(Boolean));
    const receivable = sum(sched.filter((t) => invTermIds.has(t.id)), (t) => Math.max(0, invNet(invOfTerm(t.id)) - t.paid));
    return { costs, approved, committed, paid, payable: approved - paid, budget, direct, indirect: budget - direct, cont, totalBudget, byCat, fund, fundIn, fundOut: fundOutOther + paid, fundBal,
      sched, feeTotal, earned, invoiced, received, receivable, outstanding: Math.max(0, feeTotal - received), remaining: totalBudget - approved, variance: budget - approved, usedPct: totalBudget ? approved / totalBudget * 100 : 0 };
  }
  async function syncFee(p) {
    if (!isCF(p) || p.feeMode !== 'pct') return;
    const k = calc(p), c = Math.round(k.approved * (Number(p.feePct) || 0) / 100);
    if (c !== Math.round(Number(p.contract) || 0)) await W.save('project', Object.assign({}, W.byId(p.id), { contract: c }));
  }
  function alertsOf(p, k) {
    const a = [], prog = Number(p.progress) || 0;
    if (k.totalBudget && k.usedPct > 100) a.push(['late', `Biaya melewati budget ${nf(Math.round(k.usedPct - 100))}% (${rp(-k.remaining)})`]);
    else if (k.totalBudget && k.usedPct >= 90) a.push(['bill', `Budget terpakai ${Math.round(k.usedPct)}%`]);
    else if (k.totalBudget && k.usedPct > prog + 15) a.push(['bill', `Biaya ${Math.round(k.usedPct)}% vs progres ${prog}%`]);
    if (k.fundBal < 0) a.push(['late', `Saldo dana proyek minus ${rp(-k.fundBal)}`]);
    else if (k.payable > k.fundBal) a.push(['bill', `Hutang vendor ${rp(k.payable)} lebih besar dari saldo dana ${rp(k.fundBal)}`]);
    const pend = k.costs.filter((c) => c.status === 'diajukan').length; if (pend) a.push(['bill', `${pend} biaya menunggu persetujuan`]);
    const msw = k.sched.filter((t) => t.msStatus === 'diajukan').length; if (msw) a.push(['bill', `${msw} milestone menunggu persetujuan`]);
    k.sched.filter((t) => t.remaining > 0 && invOfTerm(t.id) && invOfTerm(t.id).dueDate && invOfTerm(t.id).dueDate < today()).forEach((t) => a.push(['late', `Invoice ${invOfTerm(t.id).number} lewat jatuh tempo`]));
    if (!(p.cfBudget || []).length) a.push(['', 'Budget belum diisi']);
    return a;
  }
  const vendorNames = () => { const s = new Set(); try { ((W.pmData() || {}).vendors || []).forEach((v) => v.name && s.add(v.name)); } catch (e) {} W.of('cfcost').forEach((c) => c.vendor && s.add(c.vendor)); return [...s].sort(); };

  /* ---------------- grafik ---------------- */
  const short = (n) => { n = Number(n) || 0; const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e9 ? nf(Math.round(a / 1e8) / 10) + ' M' : a >= 1e6 ? nf(Math.round(a / 1e5) / 10) + ' jt' : a >= 1e3 ? nf(Math.round(a / 1e3)) + ' rb' : nf(a)); };
  function barsBA(rows) { // rows: [{l, b, a, id}]
    if (!rows.length) return '<div class="empty">Belum ada data.</div>';
    const mx = Math.max(1, ...rows.flatMap((r) => [r.b, r.a]));
    return `<div class="cfb">${rows.map((r) => `<div class="cfb-r click" data-act="open-project" data-id="${r.id}"><div class="cfb-l"><b>${esc(r.l)}</b><span>${short(r.a)} / ${short(r.b)}</span></div>
      <div class="cfb-t"><i class="b" style="width:${r.b / mx * 100}%"></i><i class="a ${r.a > r.b ? 'over' : ''}" style="width:${r.a / mx * 100}%"></i></div></div>`).join('')}</div>`;
  }
  function barsFee(rows) { // [{l, total, earned, invoiced, received, id}]
    if (!rows.length) return '<div class="empty">Belum ada data.</div>';
    const mx = Math.max(1, ...rows.map((r) => r.total));
    return `<div class="cfb">${rows.map((r) => `<div class="cfb-r click" data-act="open-project" data-id="${r.id}"><div class="cfb-l"><b>${esc(r.l)}</b><span>${short(r.received)} diterima dari ${short(r.total)}</span></div>
      <div class="cfb-t"><i class="b" style="width:${r.total / mx * 100}%"></i><i class="e" style="width:${Math.min(r.earned, r.total) / mx * 100}%"></i><i class="v" style="width:${Math.min(r.invoiced, r.total) / mx * 100}%"></i><i class="a" style="width:${Math.min(r.received, r.total) / mx * 100}%"></i></div></div>`).join('')}</div>`;
  }
  function months6() { const out = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); } return out; }
  function flowRows(projs) {
    const ids = new Set(projs.map((p) => p.id)), M = months6(), accs = W.of('account').filter((a) => (a.scope || 'usaha') === 'usaha'), ok = new Set(accs.map((a) => a.id));
    const fund = W.of('cffund').filter((f) => ids.has(f.projectId) && f.status !== 'void'), costs = W.of('cfcost').filter((c) => ids.has(c.projectId) && c.status === 'disetujui');
    const txs = W.of('tx').filter((t) => ok.has(t.accountId));
    return M.map((k) => ({ k, fin: sum(fund.filter((f) => f.dir === 'in' && (f.date || '').slice(0, 7) === k), (f) => f.amount),
      fout: sum(fund.filter((f) => f.dir === 'out' && (f.date || '').slice(0, 7) === k), (f) => f.amount) + sum(costs.flatMap((c) => (c.pays || []).filter((x) => !x.void && (x.date || '').slice(0, 7) === k)), (x) => x.amount),
      fee: sum(txs.filter((t) => t.kind === 'in' && ids.has(t.projectId) && (t.date || '').slice(0, 7) === k), (t) => t.amount),
      ops: sum(txs.filter((t) => t.kind === 'out' && !t.projectId && (t.date || '').slice(0, 7) === k), (t) => t.amount) }));
  }
  function flowSVG(rows) {
    const Wd = 640, H = 220, L = 46, B = 26, T = 10, S = [['fin', '#6b8f4e'], ['fout', '#b0623f'], ['fee', '#7a5236'], ['ops', '#c9b49b']];
    const mx = Math.max(1, ...rows.flatMap((r) => S.map(([k]) => r[k]))), gw = (Wd - L - 8) / rows.length, bw = Math.min(16, (gw - 14) / 4), y = (v) => T + (H - T - B) * (1 - v / mx);
    let g = ''; for (let i = 0; i <= 3; i++) { const v = mx * i / 3; g += `<line x1="${L}" x2="${Wd - 4}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".08"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="currentColor" opacity=".55">${short(v)}</text>`; }
    rows.forEach((r, i) => { const x0 = L + i * gw + (gw - bw * 4 - 6) / 2; S.forEach(([k, c], j) => { const v = r[k]; g += `<rect x="${x0 + j * (bw + 2)}" y="${y(v)}" width="${bw}" height="${Math.max(0, H - B - y(v))}" rx="2" fill="${c}"><title>${{ fin: 'Dana proyek masuk', fout: 'Dana proyek keluar', fee: 'Fee masuk', ops: 'Operasional kantor' }[k]}: ${rp(v)}</title></rect>`; });
      g += `<text x="${L + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="currentColor" opacity=".65">${C.BULAN[+r.k.slice(5) - 1]}</text>`; });
    return `<svg viewBox="0 0 ${Wd} ${H}" class="cf-svg" role="img" aria-label="Arus kas per bulan">${g}</svg>
      <div class="klg"><span><i style="background:#6b8f4e"></i>Dana proyek masuk</span><span><i style="background:#b0623f"></i>Dana proyek keluar</span><span><i style="background:#7a5236"></i>Fee masuk</span><span><i style="background:#c9b49b"></i>Operasional kantor</span></div>`;
  }

  /* ---------------- dashboard Cost & Fee ---------------- */
  function periodRange() {
    const pr = W.ui.cfPer || 'y', d = new Date(), y = d.getFullYear(), m = d.getMonth();
    const iso = (x) => C.isoDate(x);
    if (pr === 'm') return { start: iso(new Date(y, m, 1)), end: iso(new Date(y, m + 1, 0)), l: 'Bulan ini' };
    if (pr === 'm3') return { start: iso(new Date(y, m - 2, 1)), end: iso(new Date(y, m + 1, 0)), l: '3 bulan terakhir' };
    if (pr === 'all') return { start: '0000-01-01', end: '9999-12-31', l: 'Semua waktu' };
    return { start: y + '-01-01', end: y + '-12-31', l: 'Tahun ' + y };
  }
  function totals(projs) {
    const ks = projs.map((p) => [p, calc(p)]), R = periodRange(), inR = (d) => d && d >= R.start && d <= R.end;
    const accs = W.of('account').filter((a) => (a.scope || 'usaha') === 'usaha'), ok = new Set(accs.map((a) => a.id));
    const ids = new Set(projs.map((p) => p.id));
    const opexTx = W.of('tx').filter((t) => t.kind === 'out' && ok.has(t.accountId) && !t.projectId && inR(t.date));
    const feeTxR = W.of('tx').filter((t) => t.kind === 'in' && ids.has(t.projectId) && inR(t.date));
    const T = { ks, R, opexTx, feeTxR, budget: sum(ks, ([, k]) => k.totalBudget), actual: sum(ks, ([, k]) => k.approved), remaining: sum(ks, ([, k]) => k.remaining), fee: sum(ks, ([, k]) => k.feeTotal),
      earned: sum(ks, ([, k]) => k.earned), invoiced: sum(ks, ([, k]) => k.invoiced), received: sum(ks, ([, k]) => k.received), outstanding: sum(ks, ([, k]) => k.outstanding), fund: sum(ks, ([, k]) => k.fundBal),
      opex: sum(opexTx, (t) => t.amount), feeR: sum(feeTxR, (t) => t.amount) };
    T.net = T.feeR - T.opex;
    return T;
  }
  function view() {
    const projs = cfProjects(), live = projs.filter((p) => p.status !== 'batal');
    const head = `<section class="khead" style="grid-template-columns:1fr auto"><div class="kh-tx"><div class="kcrumb">Keuangan <span>/</span> Cost &amp; Fee</div><h1>Cost &amp; Fee</h1><p>Dana proyek klien dipisah dari management fee Widemp dan operasional kantor.</p></div>
      <div class="kh-act">${live.length ? `<label class="kpill"><select id="cfPer" aria-label="Periode">${[['m', 'Bulan ini'], ['m3', '3 bulan terakhir'], ['y', 'Tahun ini'], ['all', 'Semua waktu']].map(([k, l]) => opt(k, l, (W.ui.cfPer || 'y') === k)).join('')}</select></label>
      <button class="kpill dark" data-act="cf-rep-all">⤓ Laporan</button><button class="kpill" data-act="cf-newp">＋ Proyek Cost + Fee</button>` : ''}</div></section>`;
    if (!live.length) return head + `<div class="card empty" style="padding:28px">Belum ada proyek dengan model <b>Cost + Fee</b>.<br><br>Buat proyek baru dan pilih model kontrak “Cost + Fee”, atau buka proyek yang ada → <b>Ubah</b> → ganti model kontrak.<div class="actions" style="justify-content:center"><button class="btn primary" data-act="cf-newp">＋ Proyek Cost + Fee</button></div></div>`;
    const T = totals(live);
    const kk = (k, l, v, cls, sub) => `<div class="kk drill" data-act="cf-drill" data-k="${k}"><div><span class="kk-l">${l}</span><b class="hv ${cls || ''}">${rp(v)}</b>${sub ? `<span class="kd mut">${sub}</span>` : ''}</div></div>`;
    const alerts = T.ks.flatMap(([p, k]) => alertsOf(p, k).filter((a) => a[0]).map((a) => [p, a]));
    const costs = W.of('cfcost').filter((c) => live.some((p) => p.id === c.projectId)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 6);
    const ms = T.ks.flatMap(([p, k]) => k.sched.filter((t) => t.msStatus !== 'disetujui' && !t.fixed).slice(0, 1).map((t) => [p, t])).sort((a, b) => (a[1].dueDate || '9').localeCompare(b[1].dueDate || '9')).slice(0, 6);
    const outInv = T.ks.flatMap(([p, k]) => k.sched.filter((t) => invOfTerm(t.id) && t.remaining > 0).map((t) => [p, t, invOfTerm(t.id)]));
    return head + `
    <div class="kkpi cf-kpi">
      ${kk('budget', 'Total budget proyek', T.budget)}${kk('actual', 'Biaya aktual (disetujui)', T.actual, '', T.budget ? Math.round(T.actual / T.budget * 100) + '% budget' : '')}${kk('remaining', 'Sisa budget', T.remaining, T.remaining < 0 ? 'neg' : '')}${kk('fund', 'Saldo dana proyek', T.fund, T.fund < 0 ? 'neg' : '', 'titipan klien, bukan pendapatan')}
      ${kk('fee', 'Total management fee', T.fee)}${kk('earned', 'Fee diakui', T.earned, '', 'milestone disetujui')}${kk('invoiced', 'Fee ditagih', T.invoiced)}${kk('received', 'Fee diterima', T.received)}
      ${kk('outstanding', 'Fee belum diterima', T.outstanding)}${kk('opex', 'Operasional kantor', T.opex, '', T.R.l)}${kk('net', 'Fee bersih perusahaan', T.net, T.net < 0 ? 'neg' : '', 'fee diterima − operasional · ' + T.R.l)}
    </div>
    <div class="kgrid2">
      <section class="kpanel"><div class="kp-h"><h3>Budget vs Aktual</h3><div class="klg"><span><i style="background:#e4d3c0"></i>Budget</span><span><i style="background:#7a5236"></i>Aktual</span></div></div>
        ${barsBA(T.ks.map(([p, k]) => ({ l: p.name, b: k.totalBudget, a: k.approved, id: p.id })))}</section>
      <section class="kpanel"><div class="kp-h"><h3>Penagihan Fee</h3><div class="klg"><span><i style="background:#efe5d8"></i>Total</span><span><i style="background:#d6bfa3"></i>Diakui</span><span><i style="background:#b0805a"></i>Ditagih</span><span><i style="background:#5f4330"></i>Diterima</span></div></div>
        ${barsFee(T.ks.map(([p, k]) => ({ l: p.name, total: k.feeTotal, earned: k.earned, invoiced: k.invoiced, received: k.received, id: p.id })))}</section>
    </div>
    <section class="kpanel" style="margin-top:16px"><div class="kp-h"><h3>Arus kas terpisah · 6 bulan</h3></div>${flowSVG(flowRows(live))}</section>
    <div class="kgrid2" style="margin-top:16px">
      <section class="kpanel"><div class="kp-h"><h3>Kesehatan keuangan proyek</h3></div>${T.ks.map(([p, k]) => { const al = alertsOf(p, k), lv = al.some((a) => a[0] === 'late') ? 'late' : al.some((a) => a[0] === 'bill') ? 'bill' : 'ok';
        return `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)} <span class="badge ${lv}">${lv === 'ok' ? 'Sehat' : lv === 'bill' ? 'Perlu perhatian' : 'Kritis'}</span></div>
          <div class="s">Budget terpakai ${Math.round(k.usedPct)}% · progres ${Number(p.progress) || 0}% · dana ${rp(k.fundBal)}</div><div class="bar"><i style="width:${Math.min(100, k.usedPct)}%;${k.usedPct > 100 ? 'background:#a4553a' : ''}"></i></div></div></div>`; }).join('')}</section>
      <section class="kpanel"><div class="kp-h"><h3>Peringatan keuangan</h3></div>${alerts.length ? alerts.slice(0, 8).map(([p, [c, t]]) => `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t" style="font-size:13px"><span class="badge ${c}">!</span> ${esc(t)}</div><div class="s">${esc(p.name)}</div></div></div>`).join('') : '<div class="empty">Tidak ada peringatan. 👍</div>'}</section>
    </div>
    <div class="cf-g3">
      <section class="kpanel"><div class="kp-h"><h3>Biaya terbaru</h3></div>${costs.map(costRow).join('') || '<div class="empty">Belum ada biaya.</div>'}</section>
      <section class="kpanel"><div class="kp-h"><h3>Milestone berikutnya</h3></div>${ms.map(([p, t]) => `<div class="row click" data-act="cf-open" data-id="${p.id}" data-tab="fee"><div class="grow"><div class="t">${esc(t.label)} ${badge(MSS, t.msStatus || 'rencana')}</div><div class="s">${esc(p.name)} · ${fd(t.dueDate)}</div></div><div class="amt">${rp(t.amount)}</div></div>`).join('') || '<div class="empty">Semua milestone sudah disetujui.</div>'}</section>
      <section class="kpanel"><div class="kp-h"><h3>Invoice fee belum lunas</h3></div>${outInv.map(([p, t, i]) => `<div class="row click" data-act="view-doc" data-id="${i.id}"><div class="grow"><div class="t">${esc(i.number)}${i.dueDate && i.dueDate < today() ? ' <span class="badge late">Terlambat</span>' : ''}</div><div class="s">${esc(p.name)} · ${esc(t.label)} · jatuh tempo ${fd(i.dueDate)}</div></div><div class="amt">${rp(t.remaining)}</div></div>`).join('') || '<div class="empty">Tidak ada.</div>'}</section>
    </div>`;
  }
  function drill(k) {
    const live = cfProjects().filter((p) => p.status !== 'batal'), T = totals(live);
    const pr = (f, l) => T.ks.map(([p, x]) => `<div class="row click" data-act="open-project" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${l ? l(p, x) : ''}</div></div><div class="amt">${rp(f(x))}</div></div>`).join('');
    const L = {
      budget: ['Total budget proyek', pr((x) => x.totalBudget, (p, x) => `Budget ${rp(x.budget)} + kontingensi ${rp(x.cont)}`)],
      actual: ['Biaya aktual (disetujui)', W.of('cfcost').filter((c) => c.status === 'disetujui' && live.some((p) => p.id === c.projectId)).sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(costRow).join('')],
      remaining: ['Sisa budget', pr((x) => x.remaining, (p, x) => `Budget ${rp(x.totalBudget)} − aktual ${rp(x.approved)}`)],
      fund: ['Saldo dana proyek', pr((x) => x.fundBal, (p, x) => `Masuk ${rp(x.fundIn)} − keluar ${rp(x.fundOut)}`)],
      fee: ['Total management fee', pr((x) => x.feeTotal, (p) => p.feeMode === 'pct' ? nf(p.feePct) + '% dari biaya aktual' : 'Nilai tetap')],
      earned: ['Fee diakui (milestone disetujui)', T.ks.flatMap(([p, x]) => x.sched.filter((t) => t.msStatus === 'disetujui').map((t) => `<div class="row click" data-act="cf-open" data-id="${p.id}" data-tab="fee"><div class="grow"><div class="t">${esc(t.label)}</div><div class="s">${esc(p.name)}</div></div><div class="amt">${rp(t.amount)}</div></div>`)).join('')],
      invoiced: ['Fee ditagih', W.of('invoice').filter((i) => i.termId && live.some((p) => p.id === i.projectId)).map((i) => `<div class="row click" data-act="view-doc" data-id="${i.id}"><div class="grow"><div class="t">${esc(i.number)}</div><div class="s">${esc(i.projectLabel || '')} · ${fd(i.date)}</div></div><div class="amt">${rp(invNet(i))}</div></div>`).join('')],
      received: ['Fee diterima', W.of('tx').filter((t) => t.kind === 'in' && live.some((p) => p.id === t.projectId)).sort((a, b) => b.date.localeCompare(a.date)).map(W.txRow).join('')],
      outstanding: ['Fee belum diterima', pr((x) => x.outstanding, (p, x) => `Total ${rp(x.feeTotal)} − diterima ${rp(x.received)} · tagihan aktif ${rp(x.receivable)}`)],
      opex: ['Operasional kantor · ' + T.R.l, T.opexTx.sort((a, b) => b.date.localeCompare(a.date)).map(W.txRow).join('')],
      net: ['Fee bersih perusahaan · ' + T.R.l, `<div class="row"><div class="grow t">Fee diterima</div><div class="amt in">${rp(T.feeR)}</div></div><div class="row"><div class="grow t">Operasional kantor (tanpa proyek)</div><div class="amt out">−${rp(T.opex)}</div></div><div class="row"><div class="grow t"><b>Fee bersih</b></div><div class="amt"><b>${rp(T.net)}</b></div></div><div class="note">Dana proyek klien tidak dihitung sebagai pendapatan maupun biaya perusahaan.</div>`],
    }[k];
    if (!L) return;
    W.openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${W.head(esc(L[0]))}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div><div class="card">${L[1] || '<div class="empty">Tidak ada data.</div>'}</div></div>`);
  }

  /* ---------------- halaman proyek Cost + Fee ---------------- */
  function costRow(c) {
    const p = W.byId(c.projectId), pd = paidOf(c);
    return `<div class="row click" data-act="cf-cost" data-id="${c.id}"><div class="grow"><div class="t">${esc(c.desc || CATL[c.cat] || 'Biaya')} ${badge(CST, c.status)}${c.status === 'disetujui' ? (pd >= c.amount ? ' <span class="badge ok">Lunas</span>' : pd ? ' <span class="badge bill">Dibayar sebagian</span>' : ' <span class="badge">Belum dibayar</span>') : ''}${(c.att || []).length ? ' 📎' : ''}</div>
      <div class="s">${fd(c.date)} · ${esc(CATL[c.cat] || '')}${c.vendor ? ' · ' + esc(c.vendor) : ''}${p && W.ui.tab !== 'proj' ? ' · ' + esc(p.name) : ''}${c.src === 'lapangan' ? ' · dari lapangan' : ''}</div></div><div class="amt out">${rp(c.amount)}</div></div>`;
  }
  const TABS = [['ringkas', 'Ringkasan'], ['budget', 'Budget'], ['biaya', 'Biaya'], ['dana', 'Dana proyek'], ['fee', 'Fee & milestone'], ['invoice', 'Invoice'], ['laporan', 'Laporan']];
  function projectPage(p) {
    const k = calc(p), tab = W.ui.cft || 'ringkas', closed = !!p.cfClosed;
    const meta = [p.code && 'Kode ' + p.code, p.client, p.location || p.address, p.contractNo && 'Kontrak ' + p.contractNo, p.pm && 'PM ' + p.pm, (p.start || p.end) && fd(p.start) + ' – ' + fd(p.end)].filter(Boolean).map(esc).join(' · ');
    const body = { ringkas: tRingkas, budget: tBudget, biaya: tBiaya, dana: tDana, fee: tFee, invoice: tInvoice, laporan: tLaporan }[tab] || tRingkas;
    return `<div class="actions" style="margin-top:0"><button class="btn sm" data-act="back">← Proyek</button><button class="btn sm" data-act="edit-project" data-id="${p.id}">Ubah</button><button class="btn sm" data-act="k-nav" data-k="cf">Dashboard Cost &amp; Fee</button></div>
      <h2 style="margin-top:0">${esc(p.name)} <span class="badge">Cost + Fee</span> <span class="badge ${p.status === 'aktif' ? 'bill' : ''}">${esc(p.status)}</span>${closed ? ' <span class="badge ok">Ditutup</span>' : ''}</h2>
      <div class="muted" style="margin-bottom:10px">${meta || 'Lengkapi kode, lokasi, nomor kontrak, dan PM lewat tombol Ubah.'}</div>
      ${window.Studio ? window.Studio.projectLinks(p) : ''}
      <div class="seg cf-tabs" style="margin-bottom:12px">${TABS.map(([t, l]) => `<button data-act="cf-tab" data-k="${t}" class="${tab === t ? 'on in' : ''}">${l}</button>`).join('')}</div>
      ${body(p, k)}`;
  }
  const stat = (l, v, cls, act, k, sub) => `<div class="stat${act ? ' click' : ''}" ${act ? `data-act="${act}" data-k="${k}"` : ''}><div class="l">${l}</div><div class="v ${cls || ''}">${v}</div>${sub ? `<div class="s muted" style="font-size:11px">${sub}</div>` : ''}</div>`;
  function tRingkas(p, k) {
    const al = alertsOf(p, k), prog = Number(p.progress) || 0, next = k.sched.find((t) => t.msStatus !== 'disetujui' && !t.fixed);
    return `<div class="grid g4">
      ${stat('Budget proyek', rp(k.totalBudget), '', 'cf-tab', 'budget', k.cont ? 'termasuk kontingensi ' + rp(k.cont) : '')}${stat('Biaya aktual', rp(k.approved), 'out', 'cf-tab', 'biaya', 'komitmen ' + rp(k.committed))}
      ${stat('Sisa budget', rp(k.remaining), k.remaining < 0 ? 'out' : '', 'cf-tab', 'budget', 'selisih ' + rp(k.variance))}${stat('Saldo dana proyek', rp(k.fundBal), k.fundBal < 0 ? 'out' : 'in', 'cf-tab', 'dana', 'hutang vendor ' + rp(k.payable))}
      ${stat('Total fee', rp(k.feeTotal), '', 'cf-tab', 'fee', p.feeMode === 'pct' ? nf(p.feePct) + '% × biaya aktual' : 'nilai tetap')}${stat('Fee diakui', rp(k.earned), '', 'cf-tab', 'fee')}
      ${stat('Fee diterima', rp(k.received), 'in', 'cf-tab', 'invoice', 'ditagih ' + rp(k.invoiced))}${stat('Fee belum diterima', rp(k.outstanding), '', 'cf-tab', 'invoice', 'piutang aktif ' + rp(k.receivable))}
    </div>
    <div class="card" style="margin-top:12px"><div class="s">Budget terpakai ${Math.round(k.usedPct)}% · progres pekerjaan ${prog}%</div>
      <div class="bar" style="height:8px"><i style="width:${Math.min(100, k.usedPct)}%;${k.usedPct > 100 ? 'background:#a4553a' : ''}"></i></div><div class="bar" style="height:4px;margin-top:4px;opacity:.55"><i style="width:${prog}%"></i></div></div>
    ${al.length ? `<div class="card">${al.map(([c, t]) => `<div class="row"><div class="grow t" style="font-size:13px"><span class="badge ${c}">!</span> ${esc(t)}</div></div>`).join('')}</div>` : ''}
    <div class="actions">${p.cfClosed ? '' : `<button class="btn primary" data-act="cf-cost-new" data-id="${p.id}">+ Biaya proyek</button><button class="btn" data-act="cf-fund-new" data-id="${p.id}" data-dir="in">+ Dana masuk dari klien</button>`}${next ? `<button class="btn" data-act="cf-tab" data-k="fee">Milestone: ${esc(next.label)}</button>` : ''}</div>
    <h2>Biaya terbaru</h2><div class="card">${k.costs.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5).map(costRow).join('') || '<div class="empty">Belum ada biaya.</div>'}</div>`;
  }
  function tBudget(p, k) {
    const lines = p.cfBudget || [], lk = p.cfClosed;
    const rows = k.byCat.map((r) => { const v = r.budget - r.approved, pc = r.budget ? r.approved / r.budget * 100 : (r.approved ? 999 : 0);
      return `<tr><td>${esc(r.l)}${DIRECT.has(r.k) ? '' : ' <span class="muted s">(tidak langsung)</span>'}</td><td class="num">${rp(r.budget)}</td><td class="num">${rp(r.approved)}</td><td class="num ${v < 0 ? 'out' : ''}">${rp(v)}</td><td style="min-width:90px"><div class="bar" style="margin:0"><i style="width:${Math.min(100, pc)}%;${pc > 100 ? 'background:#a4553a' : ''}"></i></div><span class="s">${pc >= 999 ? 'tanpa budget' : Math.round(pc) + '%'}</span></td></tr>`; }).join('');
    const grp = CAT.map(([c, l]) => [c, l, lines.map((x, i) => [x, i]).filter(([x]) => x.cat === c)]).filter((g) => g[2].length);
    return `<div class="grid g4">${stat('Biaya langsung', rp(k.direct))}${stat('Biaya tidak langsung', rp(k.indirect))}${stat('Kontingensi ' + nf(Number(p.contPct) || 0) + '%', rp(k.cont), '', lk ? '' : 'cf-bset', '')}${stat('Total budget proyek', rp(k.totalBudget))}</div>
    <h2>Budget vs aktual</h2><div class="card" style="overflow:auto">${rows ? `<table class="cf-t"><thead><tr><th>Kategori</th><th class="num">Budget</th><th class="num">Aktual</th><th class="num">Selisih</th><th>Terpakai</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><td><b>Total</b></td><td class="num"><b>${rp(k.budget)}</b></td><td class="num"><b>${rp(k.approved)}</b></td><td class="num ${k.variance < 0 ? 'out' : ''}"><b>${rp(k.variance)}</b></td><td></td></tr></tfoot></table>` : '<div class="empty">Isi budget dulu, mis. ambil dari RAB.</div>'}
      <div class="s muted" style="margin-top:8px">Aktual = biaya berstatus Disetujui. Draf, diajukan, ditolak, dan dibatalkan tidak dihitung.</div></div>
    <h2>Rincian budget</h2>
    ${lk ? '' : `<div class="actions" style="margin-top:0"><button class="btn sm primary" data-act="cf-bline" data-id="${p.id}" data-i="-1">+ Baris budget</button><button class="btn sm" data-act="cf-brab" data-id="${p.id}">Ambil dari RAB</button><label class="btn sm" style="margin:0">Impor Excel<input type="file" id="cfBx" data-id="${p.id}" accept=".xlsx" hidden></label><button class="btn sm" data-act="cf-bxl" data-id="${p.id}">Ekspor Excel</button><button class="btn sm" data-act="cf-bset" data-id="${p.id}">Kontingensi</button></div>`}
    ${grp.map(([c, l, xs]) => `<div class="sech" style="margin-top:10px"><b>${esc(l)}</b> <span class="muted s">${rp(sum(xs, ([x]) => x.amount))}</span></div><div class="card">${xs.map(([x, i]) => `<div class="row ${lk ? '' : 'click'}" ${lk ? '' : `data-act="cf-bline" data-id="${p.id}" data-i="${i}"`}><div class="grow"><div class="t">${esc(x.desc || l)}</div>${x.src ? `<div class="s">${esc(x.src)}</div>` : ''}</div><div class="amt">${rp(x.amount)}</div></div>`).join('')}</div>`).join('') || '<div class="card empty">Belum ada baris budget.</div>'}`;
  }
  function tBiaya(p, k) {
    const ui = W.ui, st = ui.cfSt || '', cat = ui.cfCat || '', mon = ui.cfMon || '', q = (ui.cfQ || '').toLowerCase(), sort = ui.cfSort || 'date';
    let L = k.costs.filter((c) => (!st || (st === 'unpaid' ? c.status === 'disetujui' && paidOf(c) < c.amount : c.status === st)) && (!cat || c.cat === cat) && (!mon || (c.date || '').slice(0, 7) === mon) && (!q || [c.desc, c.vendor, c.note, CATL[c.cat]].join(' ').toLowerCase().includes(q)));
    L.sort(sort === 'amt' ? (a, b) => b.amount - a.amount : sort === 'vendor' ? (a, b) => String(a.vendor || '~').localeCompare(String(b.vendor || '~')) : (a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
    const lim = ui.cfLim || 40;
    return `<div class="grid g4">${stat('Komitmen', rp(k.committed), '', '', '', 'diajukan + disetujui')}${stat('Disetujui (aktual)', rp(k.approved), 'out')}${stat('Sudah dibayar', rp(k.paid))}${stat('Hutang vendor', rp(k.payable), k.payable ? 'out' : '')}</div>
    <div class="filters" style="margin-top:12px">
      <select id="cfSt" aria-label="Status"><option value="">Semua status</option>${Object.keys(CST).map((s) => opt(s, CST[s][0], st === s)).join('')}${opt('unpaid', 'Belum lunas', st === 'unpaid')}</select>
      <select id="cfCat" aria-label="Kategori"><option value="">Semua kategori</option>${CAT.map(([c, l]) => opt(c, l, cat === c)).join('')}</select>
      <input type="month" id="cfMon" value="${esc(mon)}" aria-label="Bulan">
      <select id="cfSort" aria-label="Urutkan">${[['date', 'Terbaru'], ['amt', 'Nominal terbesar'], ['vendor', 'Vendor A–Z']].map(([v, l]) => opt(v, l, sort === v)).join('')}</select>
      <input type="search" id="cfQ" placeholder="Cari uraian / vendor…" value="${esc(ui.cfQ || '')}"></div>
    ${p.cfClosed ? '' : `<div class="actions" style="margin-top:0"><button class="btn primary" data-act="cf-cost-new" data-id="${p.id}">+ Biaya proyek</button></div>`}
    <div class="card">${L.slice(0, lim).map(costRow).join('') || '<div class="empty">Tidak ada biaya pada filter ini.</div>'}</div>
    ${L.length > lim ? `<div class="actions"><button class="btn sm" data-act="cf-more">Tampilkan lagi (${L.length - lim})</button></div>` : ''}
    <div class="s muted">${L.length} transaksi · total ${rp(sum(L, (c) => c.amount))}</div>`;
  }
  function fundLedger(p, k) {
    const rows = k.fund.map((f) => ({ date: f.date, in: f.dir === 'in' ? f.amount : 0, out: f.dir === 'out' ? f.amount : 0, l: { deposit: 'Dana masuk dari klien', refund: 'Pengembalian ke klien', fee: 'Fee Widemp diambil dari dana', adjust: 'Penyesuaian rekonsiliasi' }[f.kind] || 'Dana', s: [f.method, f.ref, f.note].filter(Boolean).join(' · '), act: `data-act="cf-fund" data-id="${f.id}"` }))
      .concat(k.costs.filter((c) => c.status === 'disetujui').flatMap((c) => (c.pays || []).filter((x) => !x.void).map((x) => ({ date: x.date, in: 0, out: x.amount, l: 'Bayar: ' + (c.desc || CATL[c.cat]), s: [c.vendor, x.method, x.note].filter(Boolean).join(' · '), act: `data-act="cf-cost" data-id="${c.id}"` }))))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    let bal = 0; rows.forEach((r) => { bal += r.in - r.out; r.bal = bal; });
    return rows.reverse();
  }
  function tDana(p, k) {
    const L = fundLedger(p, k), rc = p.cfRecon;
    return `<div class="grid g4">${stat('Total dana masuk', rp(k.fundIn), 'in')}${stat('Total dana keluar', rp(k.fundOut), 'out')}${stat('Saldo dana proyek', rp(k.fundBal), k.fundBal < 0 ? 'out' : '')}${stat('Hutang vendor', rp(k.payable), '', '', '', 'biaya disetujui belum dibayar')}</div>
    <div class="note" style="margin-top:10px">Saldo = dana masuk − dana keluar. Dana proyek adalah titipan klien: tidak dihitung sebagai pendapatan Widemp dan tidak masuk perhitungan pajak.</div>
    ${p.cfClosed ? '' : `<div class="actions"><button class="btn primary" data-act="cf-fund-new" data-id="${p.id}" data-dir="in">+ Dana masuk</button><button class="btn" data-act="cf-fund-new" data-id="${p.id}" data-dir="out">Pengembalian ke klien</button><button class="btn" data-act="cf-recon" data-id="${p.id}">Rekonsiliasi saldo</button></div>`}
    ${rc ? `<div class="s muted">Rekonsiliasi terakhir ${fd(rc.date)}: saldo bank ${rp(rc.bank)} · sistem ${rp(rc.system)}${rc.bank !== rc.system ? ' · selisih ' + rp(rc.bank - rc.system) : ' · cocok ✓'}</div>` : ''}
    <h2>Mutasi dana proyek</h2><div class="card">${L.map((r) => `<div class="row click" ${r.act}><div class="grow"><div class="t">${esc(r.l)}</div><div class="s">${fd(r.date)}${r.s ? ' · ' + esc(r.s) : ''}</div></div><div class="amt"><span class="${r.in ? 'in' : 'out'}">${r.in ? '+' + rp(r.in) : '−' + rp(r.out)}</span><div class="s">saldo ${rp(r.bal)}</div></div></div>`).join('') || '<div class="empty">Belum ada mutasi.</div>'}</div>`;
  }
  function tFee(p, k) {
    const pctT = k.sched.filter((t) => t.fixed == null || t.fixed === ''), pctSum = sum(pctT, (t) => t.percent);
    return `<div class="grid g4">${stat('Total fee', rp(k.feeTotal), '', '', '', p.feeMode === 'pct' ? nf(p.feePct) + '% × biaya aktual ' + rp(k.approved) : 'nilai tetap')}${stat('Fee diakui', rp(k.earned))}${stat('Fee ditagih', rp(k.invoiced))}${stat('Fee diterima', rp(k.received), 'in')}</div>
    ${Math.abs(pctSum - 100) > 0.01 ? `<div class="note" style="margin-top:10px">${p.cfCustom ? 'Skema khusus Owner: ' : ''}Total bobot milestone ${nf(pctSum)}%${p.cfCustom ? '.' : ', seharusnya 100%. Atur milestone untuk memperbaiki.'}</div>` : ''}
    <div class="actions">${p.cfClosed ? '' : `<button class="btn sm" data-act="cf-ms" data-id="${p.id}">Atur milestone &amp; bobot</button><button class="btn sm" data-act="cf-xfee" data-id="${p.id}">+ Fee tambahan / penyesuaian</button>`}</div>
    <div class="card">${k.sched.map((t) => { const inv = invOfTerm(t.id), s = t.msStatus || 'rencana', fx = t.fixed != null && t.fixed !== '';
      return `<div class="row" style="align-items:flex-start"><div class="grow"><div class="t">${esc(t.label)} ${fx ? '' : '· ' + nf(t.percent) + '%'} ${badge(MSS, s)}${t.paid >= t.amount && t.amount > 0 ? ' <span class="badge ok">Lunas</span>' : t.paid ? ' <span class="badge bill">Dibayar sebagian</span>' : ''}</div>
        <div class="s">${rp(t.amount)} · dibayar ${rp(t.paid)}${t.dueDate ? ' · target ' + fd(t.dueDate) : ''}${t.msDesc ? ' · ' + esc(t.msDesc) : ''}</div>
        ${p.cfClosed ? '' : `<div class="actions" style="margin:6px 0 0">
          ${s === 'rencana' ? `<button class="btn sm" data-act="cf-ms-go" data-id="${t.id}" data-k="diajukan">Ajukan selesai</button><button class="btn sm primary" data-act="cf-ms-go" data-id="${t.id}" data-k="disetujui">Setujui</button>` : ''}
          ${s === 'diajukan' ? `<button class="btn sm primary" data-act="cf-ms-go" data-id="${t.id}" data-k="disetujui">Setujui (Owner)</button><button class="btn sm" data-act="cf-ms-go" data-id="${t.id}" data-k="rencana">Kembalikan</button>` : ''}
          ${s === 'disetujui' ? (inv ? `<button class="btn sm" data-act="view-doc" data-id="${inv.id}">Invoice ${esc(inv.number)}</button>` : `<button class="btn sm primary" data-act="new-invoice" data-term="${t.id}">Buat invoice</button>`) + (t.remaining > 0 ? `<button class="btn sm" data-act="cf-feepay" data-id="${t.id}">Catat pembayaran</button>` : '') + (!inv && !t.paid ? `<button class="btn sm" data-act="cf-ms-go" data-id="${t.id}" data-k="rencana">Batalkan persetujuan</button>` : '') : ''}
          <button class="btn sm" data-act="cf-log" data-id="${t.id}">Riwayat</button></div>`}</div><div class="amt">${rp(t.amount)}</div></div>`; }).join('') || '<div class="empty">Belum ada milestone.</div>'}</div>
    <div class="s muted">Invoice fee baru bisa dibuat setelah milestone disetujui. Fee yang diterima tercatat sebagai pemasukan Widemp dan otomatis masuk menu Pajak sesuai jenis jasa proyek.</div>`;
  }
  function tInvoice(p, k) {
    const invs = W.of('invoice').filter((i) => i.projectId === p.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const txs = W.of('tx').filter((t) => t.kind === 'in' && t.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    return `<div class="grid g4">${stat('Fee ditagih', rp(k.invoiced))}${stat('Fee diterima', rp(k.received), 'in')}${stat('Piutang fee aktif', rp(k.receivable), k.receivable ? 'out' : '')}${stat('Belum ditagih', rp(Math.max(0, k.feeTotal - k.invoiced)))}</div>
    <h2>Invoice</h2><div class="card">${invs.map((i) => { const t = k.sched.find((x) => x.id === i.termId), rem = t ? Math.max(0, invNet(i) - t.paid) : 0, late = rem > 0 && i.dueDate && i.dueDate < today();
      return `<div class="row" style="align-items:flex-start"><div class="grow click" data-act="view-doc" data-id="${i.id}"><div class="t">${esc(i.number)} ${rem <= 0 ? '<span class="badge ok">Lunas</span>' : late ? '<span class="badge late">Terlambat</span>' : t && t.paid ? '<span class="badge bill">Dibayar sebagian</span>' : '<span class="badge bill">Belum dibayar</span>'}</div>
        <div class="s">${fd(i.date)} · ${esc(t ? t.label : 'tanpa milestone')} · jatuh tempo ${fd(i.dueDate)}</div></div>
        <div style="text-align:right"><div class="amt">${rp(invNet(i))}</div>${rem > 0 ? `<div class="actions" style="margin:4px 0 0;justify-content:flex-end">${t ? `<button class="btn sm" data-act="cf-feepay" data-id="${t.id}">Bayar</button>` : ''}<button class="btn sm" data-act="cf-remind" data-id="${i.id}">Pengingat</button></div>` : ''}</div></div>`; }).join('') || '<div class="empty">Belum ada invoice. Setujui milestone dulu di tab Fee &amp; milestone.</div>'}</div>
    <h2>Riwayat pembayaran fee</h2><div class="card">${txs.map(W.txRow).join('') || '<div class="empty">Belum ada pembayaran.</div>'}</div>`;
  }
  function tLaporan(p, k) {
    const vend = {}; k.costs.filter((c) => c.status === 'disetujui').forEach((c) => { const v = vend[c.vendor || '(tanpa vendor)'] = vend[c.vendor || '(tanpa vendor)'] || { a: 0, p: 0 }; v.a += c.amount; v.p += paidOf(c); });
    return `<div class="card"><div class="t">Laporan proyek ${esc(p.name)}</div><div class="s muted">Ringkasan, budget vs aktual, daftar biaya, mutasi dana proyek, fee &amp; milestone, invoice, pembayaran vendor, dan riwayat perubahan.</div>
      <div class="actions"><button class="btn primary" data-act="cf-rep" data-kind="cfp" data-id="${p.id}">Laporan PDF</button><button class="btn" data-act="cf-rep" data-kind="cfpx" data-id="${p.id}">Laporan Excel</button><button class="btn" data-act="cf-auditp" data-id="${p.id}">Riwayat perubahan</button></div></div>
    <h2>Pembayaran vendor</h2><div class="card">${Object.entries(vend).sort((a, b) => b[1].a - a[1].a).map(([n, v]) => `<div class="row"><div class="grow"><div class="t">${esc(n)}</div><div class="s">disetujui ${rp(v.a)} · dibayar ${rp(v.p)}</div></div><div class="amt ${v.a - v.p ? 'out' : ''}">${rp(v.a - v.p)}</div></div>`).join('') || '<div class="empty">Belum ada.</div>'}</div>
    <h2>Penutupan proyek</h2><div class="card">${p.cfClosed ? `<div class="t">Ditutup ${fd(p.cfClosed.date)}</div><div class="s">${esc(p.cfClosed.note || '')} · saldo dana akhir ${rp(p.cfClosed.fund)}</div><div class="actions"><button class="btn sm" data-act="cf-reopen" data-id="${p.id}">Buka kembali</button></div>`
      : `<div class="s muted">Rekonsiliasi biaya → rekonsiliasi fee → pelunasan vendor → laporan akhir → tutup proyek. Setelah ditutup, data dikunci.</div><div class="actions"><button class="btn" data-act="cf-close" data-id="${p.id}">Periksa &amp; tutup proyek</button></div>`}</div>`;
  }

  /* ---------------- form ---------------- */
  const nonce = () => `<input type="hidden" name="nonce" value="${uidn()}">`;
  function costForm(p, c) {
    const d = c || { date: today(), cat: 'material', status: 'diajukan', method: METHODS[0] };
    W.openSheet(`<form data-form="cf-cost" data-id="${c ? c.id : ''}" data-p="${p.id}">${W.head(c ? 'Ubah biaya proyek' : 'Biaya proyek baru')}${nonce()}
      <div class="s muted">${esc(p.name)} · dibayar dari dana proyek, bukan kas kantor</div>
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${esc(d.date)}"></div><div><label>Kategori</label><select name="cat">${CAT.map(([k, l]) => opt(k, l, d.cat === k)).join('')}</select></div></div>
      <label>Uraian</label><input name="desc" required placeholder="mis. Semen 40 zak, upah tukang minggu 2" value="${esc(d.desc || '')}">
      <label>Vendor / penerima</label><input name="vendor" list="cfVend" value="${esc(d.vendor || '')}"><datalist id="cfVend">${vendorNames().map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
      <div class="cols"><div><label>Jumlah (qty)</label><input name="qty" inputmode="decimal" value="${esc(d.qty != null && d.qty !== '' ? nf(d.qty) : '')}"></div><div><label>Satuan</label><input name="unit" value="${esc(d.unit || '')}"></div></div>
      <div class="cols"><div><label>Harga satuan (Rp)</label><input name="price" class="money" inputmode="numeric" value="${money(d.price || '')}"></div><div><label>Total (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${money(d.amount || '')}"></div></div>
      <div class="cols"><div><label>Metode bayar</label><select name="method">${METHODS.map((m) => opt(m, m, d.method === m)).join('')}</select></div><div><label>Status</label><select name="status">${[['draft', 'Simpan sebagai draf'], ['diajukan', 'Ajukan untuk disetujui'], ['disetujui', 'Langsung setujui (Owner)']].map(([v, l]) => opt(v, l, d.status === v)).join('')}</select></div></div>
      <label>Catatan</label><input name="note" value="${esc(d.note || '')}">
      <label>Foto nota / bukti</label><input type="file" name="files" accept="image/*,application/pdf" multiple>
      ${(d.att || []).length ? `<div class="s">${d.att.length} lampiran tersimpan</div>` : ''}
      ${W.foot()}</form>`);
  }
  async function costDetail(c) {
    const p = W.byId(c.projectId), pd = paidOf(c), lk = p && p.cfClosed, fix = ['draft', 'diajukan', 'ditolak'].includes(c.status);
    W.openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${W.head(esc(c.desc || 'Biaya'))}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div>
      <div class="card"><div class="row"><div class="grow"><div class="t">${badge(CST, c.status)} ${esc(CATL[c.cat] || '')}</div><div class="s">${fd(c.date)} · ${esc(p ? p.name : '')}${c.vendor ? ' · ' + esc(c.vendor) : ''}</div></div><div class="amt out">${rp(c.amount)}</div></div>
        ${c.qty ? `<div class="s">${nf(c.qty)} ${esc(c.unit || '')} × ${rp(c.price)}</div>` : ''}${c.note ? `<div class="s">${esc(c.note)}</div>` : ''}${c.reason ? `<div class="note">${esc(c.reason)}</div>` : ''}
        <div class="s" style="margin-top:6px">Metode ${esc(c.method || '-')} · dibayar ${rp(pd)} · sisa ${rp(Math.max(0, c.amount - pd))}${c.src === 'lapangan' ? ' · diajukan dari Widemp Proyek' : ''}</div></div>
      ${(c.att || []).length ? `<div class="card"><div class="t" style="font-size:13px">Lampiran</div><div class="cf-att">${c.att.map((a) => `<button class="btn sm" data-act="cf-att" data-id="${c.id}" data-k="${a.id}">📎 ${esc(a.name)}</button>`).join('')}</div></div>` : ''}
      ${(c.pays || []).length ? `<div class="card"><div class="t" style="font-size:13px">Pembayaran</div>${c.pays.map((x) => `<div class="row"><div class="grow"><div class="t" style="font-size:13px">${rp(x.amount)} ${x.void ? '<span class="badge late">Dibatalkan</span>' : ''}</div><div class="s">${fd(x.date)} · ${esc(x.method || '')}${x.note ? ' · ' + esc(x.note) : ''}${x.void ? ' · ' + esc(x.reason || '') : ''}</div></div>${!x.void && !lk ? `<button class="btn sm danger" data-act="cf-pvoid" data-id="${c.id}" data-k="${x.id}">Batalkan</button>` : ''}</div>`).join('')}</div>` : ''}
      ${lk ? '<div class="note">Proyek sudah ditutup — data terkunci.</div>' : `<div class="actions">
        ${c.status === 'draft' || c.status === 'ditolak' ? `<button class="btn primary" data-act="cf-cgo" data-id="${c.id}" data-k="diajukan">Ajukan</button>` : ''}
        ${c.status === 'diajukan' || c.status === 'draft' ? `<button class="btn primary" data-act="cf-cgo" data-id="${c.id}" data-k="disetujui">Setujui</button>` : ''}
        ${c.status === 'diajukan' ? `<button class="btn" data-act="cf-cgo" data-id="${c.id}" data-k="ditolak">Tolak</button>` : ''}
        ${c.status === 'disetujui' && pd < c.amount ? `<button class="btn primary" data-act="cf-cpay" data-id="${c.id}">Catat pembayaran</button>` : ''}
        ${fix ? `<button class="btn" data-act="cf-cedit" data-id="${c.id}">Ubah</button>` : ''}
        <label class="btn" style="margin:0">+ Lampiran<input type="file" id="cfAtt" data-id="${c.id}" accept="image/*,application/pdf" multiple hidden></label>
        ${c.status === 'disetujui' ? `<button class="btn danger" data-act="cf-cgo" data-id="${c.id}" data-k="batal">Batalkan (reversal)</button>` : c.status !== 'batal' ? `<button class="btn danger" data-act="cf-cgo" data-id="${c.id}" data-k="batal">Batalkan</button>` : ''}</div>`}
      <h3 style="font-size:14px;margin-top:14px">Riwayat perubahan</h3><div class="card">${logHtml(logOf(c.id))}</div></div>`);
  }
  function payForm(c) {
    const p = W.byId(c.projectId), k = calc(p), rem = c.amount - paidOf(c);
    W.openSheet(`<form data-form="cf-cpay" data-id="${c.id}">${W.head('Bayar biaya proyek')}${nonce()}
      <div class="s muted">${esc(c.desc || '')}${c.vendor ? ' · ' + esc(c.vendor) : ''} · sisa ${rp(rem)} · saldo dana proyek ${rp(k.fundBal)}</div>
      <div class="cols"><div><label>Tanggal bayar</label><input type="date" name="date" required value="${today()}"></div><div><label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${money(rem)}"></div></div>
      <label>Metode</label><select name="method">${METHODS.map((m) => opt(m, m, c.method === m)).join('')}</select>
      <label>Catatan / no. bukti</label><input name="note">
      <label>Bukti bayar (opsional)</label><input type="file" name="files" accept="image/*,application/pdf" multiple>
      ${W.foot()}</form>`);
  }
  function fundForm(p, dir) {
    W.openSheet(`<form data-form="cf-fund" data-p="${p.id}" data-dir="${dir}">${W.head(dir === 'in' ? 'Dana masuk dari klien' : 'Pengembalian dana ke klien')}${nonce()}
      <div class="s muted">${esc(p.name)} · ${dir === 'in' ? 'menambah saldo dana proyek (bukan pendapatan Widemp)' : 'mengurangi saldo dana proyek'}</div>
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${today()}"></div><div><label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required></div></div>
      <div class="cols"><div><label>Metode</label><select name="method">${METHODS.map((m) => opt(m, m)).join('')}</select></div><div><label>No. referensi / bukti</label><input name="ref"></div></div>
      <label>Catatan</label><input name="note">
      <label>Bukti transfer (opsional)</label><input type="file" name="files" accept="image/*,application/pdf" multiple>
      ${W.foot()}</form>`);
  }
  function fundDetail(f) {
    const p = W.byId(f.projectId), lk = p && p.cfClosed;
    W.openSheet(`<div class="sbody"><div style="display:flex;gap:8px;align-items:center">${W.head(f.dir === 'in' ? 'Dana masuk' : 'Dana keluar')}<span style="flex:1"></span><button class="btn sm" type="button" data-act="close">Tutup</button></div>
      <div class="card"><div class="row"><div class="grow"><div class="t">${rp(f.amount)} ${f.status === 'void' ? '<span class="badge late">Dibatalkan</span>' : ''}</div><div class="s">${fd(f.date)} · ${esc([f.method, f.ref, f.note].filter(Boolean).join(' · '))}</div></div></div>${f.reason ? `<div class="note">${esc(f.reason)}</div>` : ''}
      ${(f.att || []).length ? `<div class="cf-att">${f.att.map((a) => `<button class="btn sm" data-act="cf-att" data-id="${f.id}" data-k="${a.id}">📎 ${esc(a.name)}</button>`).join('')}</div>` : ''}</div>
      ${f.status !== 'void' && !lk && f.kind !== 'fee' ? `<div class="actions"><button class="btn danger" data-act="cf-fvoid" data-id="${f.id}">Batalkan (reversal)</button></div>` : f.kind === 'fee' ? '<div class="note">Pengambilan fee dibatalkan lewat transaksi pemasukan fee-nya di Cashflow.</div>' : ''}
      <h3 style="font-size:14px;margin-top:14px">Riwayat</h3><div class="card">${logHtml(logOf(f.id))}</div></div>`);
  }
  function msForm(p) {
    const terms = W.of('term').filter((t) => t.projectId === p.id && (t.fixed == null || t.fixed === '')).sort((a, b) => (a.no || 0) - (b.no || 0));
    const row = (t = {}) => `<div class="termrow" data-tid="${t.id || ''}"><input name="label" placeholder="Milestone" value="${esc(t.label || '')}"><input name="percent" inputmode="decimal" placeholder="%" value="${t.percent != null ? nf(t.percent) : ''}"><input name="due" type="date" value="${esc(t.dueDate || '')}"><button class="btn sm danger" type="button" data-act="rm-term">✕</button><input name="desc" placeholder="Deskripsi (opsional)" value="${esc(t.msDesc || '')}" style="grid-column:1/-1"></div>`;
    W.openSheet(`<form data-form="cf-ms" data-id="${p.id}">${W.head('Milestone fee')}
      <div class="s muted">Fee per milestone = total fee × bobot ÷ 100. Total fee saat ini ${rp(calc(p).feeTotal - sum(W.of('term').filter((t) => t.projectId === p.id && t.fixed != null && t.fixed !== ''), (t) => t.fixed))}.</div>
      <div id="tRows" style="margin-top:10px">${(terms.length ? terms : DEF_MS.map(([label, percent]) => ({ label, percent }))).map(row).join('')}</div>
      <div class="actions"><button class="btn sm" type="button" data-act="cf-ms-add">+ Milestone</button><button class="btn sm" type="button" data-act="cf-ms-def">Isi bawaan 20/20/20/30/10</button><span class="s" id="cfMsSum"></span></div>
      <label class="chk"><input type="checkbox" name="custom" ${p.cfCustom ? 'checked' : ''}> Skema khusus Owner (boleh tidak 100%)</label>
      ${W.foot()}</form>`);
    msSum();
  }
  function msSum() { const el = document.getElementById('cfMsSum'); if (!el) return; const s = [...document.querySelectorAll('#tRows [name=percent]')].reduce((a, i) => a + (C.parseDec(i.value) || 0), 0); el.textContent = 'Total ' + nf(Math.round(s * 100) / 100) + '%'; el.className = 's ' + (Math.abs(s - 100) < 0.01 ? 'in' : 'out'); }
  function feePayForm(t) {
    const p = W.byId(t.projectId), s = feeSched(p).find((x) => x.id === t.id), k = calc(p);
    W.openSheet(`<form data-form="cf-feepay" data-id="${t.id}">${W.head('Pembayaran fee')}${nonce()}
      <div class="s muted">${esc(p.name)} · ${esc(t.label)} · sisa ${rp(s.remaining)}</div>
      <div class="cols"><div><label>Tanggal</label><input type="date" name="date" required value="${today()}"></div><div><label>Jumlah (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${money(s.remaining)}"></div></div>
      <label>Sumber pembayaran</label><select name="src"><option value="klien">Klien transfer fee langsung ke rekening Widemp</option><option value="dana">Diambil dari dana proyek (saldo ${rp(k.fundBal)})</option></select>
      <label>Masuk ke akun kas Widemp</label><select name="accountId">${W.accountOptions(W.of('account').find((a) => (a.scope || 'usaha') === 'usaha' && /bank|pusat|bca|bri|mandiri|bni/i.test(a.name)) ? W.of('account').find((a) => (a.scope || 'usaha') === 'usaha' && /bank|pusat|bca|bri|mandiri|bni/i.test(a.name)).id : '')}</select>
      <label>Catatan</label><input name="note">
      <label class="chk"><input type="checkbox" name="mkReceipt"> Buat kwitansi setelah disimpan</label>
      ${W.foot()}</form>`);
  }
  function xfeeForm(p) {
    W.openSheet(`<form data-form="cf-xfee" data-id="${p.id}">${W.head('Fee tambahan / penyesuaian')}
      <label>Jenis</label><select name="kind"><option value="tambahan">Fee tambahan (pekerjaan tambah)</option><option value="penyesuaian">Penyesuaian fee (+/−, langsung disetujui)</option></select>
      <label>Nama</label><input name="label" required placeholder="mis. Fee tambahan desain kanopi">
      <label>Nilai (Rp) — penyesuaian boleh minus, mis. -500000</label><input name="amount" inputmode="numeric" required>
      <label>Alasan / referensi</label><input name="reason" required>
      ${W.foot()}</form>`);
  }
  function blineForm(p, i) {
    const x = i >= 0 ? p.cfBudget[i] : { cat: 'material' };
    W.openSheet(`<form data-form="cf-bline" data-id="${p.id}" data-i="${i}">${W.head(i >= 0 ? 'Ubah baris budget' : 'Baris budget baru')}
      <label>Kategori</label><select name="cat">${CAT.map(([k, l]) => opt(k, l, x.cat === k)).join('')}</select>
      <label>Uraian / kelompok pekerjaan</label><input name="desc" value="${esc(x.desc || '')}" placeholder="mis. Pekerjaan struktur">
      <label>Nilai budget (Rp)</label><input name="amount" class="money" inputmode="numeric" required value="${money(x.amount || '')}">
      ${W.foot(i >= 0 ? `<button class="btn danger" type="button" data-act="cf-bdel" data-id="${p.id}" data-i="${i}">Hapus</button>` : '')}</form>`);
  }
  function brabForm(p) {
    const rabs = W.of('rab').sort((a, b) => (a.projectId === p.id ? -1 : 0) - (b.projectId === p.id ? -1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!rabs.length) return W.toast('Belum ada RAB. Buat dulu di menu Penawaran & RAB.');
    W.openSheet(`<form data-form="cf-brab" data-id="${p.id}">${W.head('Ambil budget dari RAB')}
      <label>RAB</label><select name="rab">${rabs.map((r) => opt(r.id, (r.projectName || 'RAB') + ' · ' + (r.version || 'V1.0') + ' · ' + rp(window.SCore.rabTotals(r).subtotal), r.projectId === p.id)).join('')}</select>
      <label>Pengelompokan</label><select name="mode"><option value="res">Per jenis biaya (material, upah, alat, subkon)</option><option value="div">Per divisi pekerjaan</option></select>
      <label>Cara</label><select name="how"><option value="replace">Ganti baris budget dari RAB sebelumnya</option><option value="append">Tambahkan ke budget yang ada</option></select>
      <div class="note">Nilai diambil dari subtotal RAB (tanpa overhead/profit RAB) karena fee Widemp dihitung terpisah.</div>
      ${W.foot()}</form>`);
  }
  function reconForm(p) {
    const k = calc(p);
    W.openSheet(`<form data-form="cf-recon" data-id="${p.id}">${W.head('Rekonsiliasi saldo dana proyek')}
      <div class="s muted">Saldo menurut sistem: <b>${rp(k.fundBal)}</b></div>
      <label>Saldo sebenarnya di rekening / kas proyek (Rp)</label><input name="bank" class="money" inputmode="numeric" required value="${money(k.fundBal)}">
      <label>Tanggal</label><input type="date" name="date" value="${today()}">
      <label class="chk"><input type="checkbox" name="adjust"> Catat selisih sebagai penyesuaian</label>
      <label>Alasan selisih</label><input name="reason" placeholder="mis. biaya admin bank">
      ${W.foot()}</form>`);
  }
  function closeForm(p) {
    const k = calc(p), pend = k.costs.filter((c) => c.status === 'diajukan' || c.status === 'draft').length, msOpen = k.sched.filter((t) => t.msStatus !== 'disetujui').length;
    const chk = [[pend === 0, 'Rekonsiliasi biaya', pend ? pend + ' biaya masih draf/diajukan' : 'semua biaya sudah diputuskan'], [msOpen === 0 && k.outstanding === 0, 'Rekonsiliasi fee', `${msOpen} milestone belum disetujui · fee belum diterima ${rp(k.outstanding)}`],
      [k.payable === 0, 'Pelunasan vendor', 'hutang vendor ' + rp(k.payable)], [k.fundBal === 0, 'Saldo dana proyek', 'saldo ' + rp(k.fundBal) + (k.fundBal > 0 ? ' — kembalikan ke klien atau catat di berita acara' : '')], [!!p.cfRecon, 'Rekonsiliasi bank', p.cfRecon ? 'terakhir ' + fd(p.cfRecon.date) : 'belum pernah']];
    W.openSheet(`<form data-form="cf-close" data-id="${p.id}">${W.head('Tutup proyek')}
      <div class="card">${chk.map(([ok, l, s]) => `<div class="row"><div class="grow"><div class="t">${ok ? '✅' : '⚠️'} ${l}</div><div class="s">${esc(s)}</div></div></div>`).join('')}</div>
      <div class="s muted">Unduh laporan akhir dulu di tab Laporan. Setelah ditutup, biaya, dana, dan milestone dikunci (bisa dibuka kembali oleh Owner).</div>
      <label>Catatan penutupan</label><input name="note" ${chk.every((x) => x[0]) ? '' : 'required placeholder="Wajib: jelaskan poin yang belum beres"'}>
      ${W.foot()}</form>`);
  }
  function remind(inv) {
    const t = W.byId(inv.termId), p = W.byId(inv.projectId), s = t ? feeSched(p).find((x) => x.id === t.id) : null, rem = s ? Math.max(0, invNet(inv) - s.paid) : invNet(inv), c = W.cfg();
    const msg = `Yth. ${inv.billTo || (p && p.client) || 'Bapak/Ibu'},\n\nKami mengingatkan invoice ${inv.number} (${t ? t.label + ' – ' : ''}${p ? p.name : ''}) sebesar ${rp(rem)} dengan jatuh tempo ${fd(inv.dueDate)}.\n${c.bank ? `Pembayaran dapat ditransfer ke ${c.bank} ${c.accNo || ''} a.n. ${c.accName || ''}.\n` : ''}\nTerima kasih.\n${c.businessName || 'Widemp Atelier'}`;
    const ph = String((p && p.phone) || '').replace(/\D/g, '').replace(/^0/, '62');
    W.openSheet(`<div class="sbody">${W.head('Pengingat pembayaran')}<textarea id="cfMsg" rows="9" style="width:100%">${esc(msg)}</textarea>
      <div class="actions"><a class="btn primary" target="_blank" rel="noopener" href="https://wa.me/${ph}?text=${encodeURIComponent(msg)}" data-act="cf-remlog" data-id="${inv.id}">Kirim lewat WhatsApp</a><button class="btn" type="button" data-act="cf-copy">Salin teks</button><button class="btn" type="button" data-act="close">Tutup</button></div></div>`);
  }

  /* ---------------- laporan ---------------- */
  function repSheet(title, kinds, id) {
    const canShare = !!(navigator.canShare && navigator.share);
    W.openSheet(`<form data-form="view">${W.head(esc(title))}${kinds.map(([kind, l]) => `<div class="t" style="margin-top:12px">${l}</div><div class="actions" style="margin-top:6px">
      <button class="btn primary" type="button" data-act="rep-dl" data-kind="${kind}" data-id="${id || ''}">Unduh</button>${kind.endsWith('x') ? '' : `<button class="btn" type="button" data-act="rep-print" data-kind="${kind}" data-id="${id || ''}">Buka / cetak</button>`}
      ${canShare ? `<button class="btn" type="button" data-act="rep-share" data-kind="${kind}" data-id="${id || ''}">Bagikan</button>` : ''}${W.DS.isConnected() ? `<button class="btn" type="button" data-act="rep-drive" data-kind="${kind}" data-id="${id || ''}">Simpan ke Drive</button>` : ''}</div>`).join('')}
      <div class="actions"><button class="btn sm" type="button" data-act="close">Tutup</button></div></form>`);
  }
  const slug = (s) => String(s || '').replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40);
  async function report(kind, p) {
    const F = W.PDFF, biz = W.bizInfo();
    if (kind === 'cfp' || kind === 'cfpx') {
      const k = calc(p), L = fundLedger(p, k).reverse(), costs = k.costs.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const vend = {}; costs.filter((c) => c.status === 'disetujui').forEach((c) => { const v = vend[c.vendor || '(tanpa vendor)'] = vend[c.vendor || '(tanpa vendor)'] || [0, 0]; v[0] += c.amount; v[1] += paidOf(c); });
      const invs = W.of('invoice').filter((i) => i.projectId === p.id), aud = W.of('audit').filter((a) => a.projectId === p.id).sort((a, b) => a.at - b.at);
      if (kind === 'cfpx') {
        const h = (a) => a.map((x) => ({ v: x, s: 'h' })), n = (v) => ({ v: Math.round(v || 0), s: 'n' }), tot = (col, r0, r1) => ({ f: `SUM(${col}${r0}:${col}${r1})`, s: 'nb' });
        const S1 = [h(['Uraian', 'Nilai (Rp)']), ['Proyek', p.name], ['Klien', p.client || ''], ['Kode / kontrak', [p.code, p.contractNo].filter(Boolean).join(' / ')], ['Budget (tanpa kontingensi)', n(k.budget)], ['Kontingensi', n(k.cont)], ['Total budget proyek', { f: 'B5+B6', v: k.totalBudget, s: 'nb' }], ['Biaya aktual (disetujui)', n(k.approved)], ['Sisa budget', { f: 'B7-B8', v: k.remaining, s: 'nb' }],
          ['Dana masuk', n(k.fundIn)], ['Dana keluar', n(k.fundOut)], ['Saldo dana proyek', { f: 'B10-B11', v: k.fundBal, s: 'nb' }], ['Total fee', n(k.feeTotal)], ['Fee diakui', n(k.earned)], ['Fee ditagih', n(k.invoiced)], ['Fee diterima', n(k.received)], ['Fee belum diterima', { f: 'B13-B16', v: k.outstanding, s: 'nb' }]];
        const ba = k.byCat.map((r) => [r.l, n(r.budget), n(r.approved), n(r.paid)]); const baN = ba.length;
        const S2 = [h(['Kategori', 'Budget', 'Aktual', 'Dibayar', 'Selisih'])].concat(ba.map((r, i) => r.concat([{ f: `B${i + 2}-C${i + 2}`, s: 'n' }]))).concat([[{ v: 'Total', s: 'b' }, tot('B', 2, baN + 1), tot('C', 2, baN + 1), tot('D', 2, baN + 1), { f: `B${baN + 2}-C${baN + 2}`, s: 'nb' }]]);
        const S3 = [h(['Tanggal', 'Kategori', 'Uraian', 'Vendor', 'Qty', 'Satuan', 'Harga', 'Total', 'Status', 'Dibayar', 'Metode', 'Catatan'])].concat(costs.map((c) => [c.date, CATL[c.cat] || '', c.desc || '', c.vendor || '', c.qty ? { v: Number(c.qty), s: 'q' } : '', c.unit || '', c.price ? n(c.price) : '', n(c.amount), CST[c.status][0], n(paidOf(c)), c.method || '', c.note || '']));
        const S4 = [h(['Tanggal', 'Keterangan', 'Detail', 'Masuk', 'Keluar', 'Saldo'])].concat(L.map((r, i) => [r.date, r.l, r.s, n(r.in), n(r.out), i ? { f: `F${i + 1}+D${i + 2}-E${i + 2}`, s: 'n' } : { f: 'D2-E2', s: 'n' }]));
        const S5 = [h(['Milestone', 'Bobot %', 'Nilai fee', 'Status', 'Target', 'Invoice', 'Dibayar', 'Sisa'])].concat(k.sched.map((t, i) => [t.label, t.fixed != null && t.fixed !== '' ? '' : { v: Number(t.percent), s: 'q' }, n(t.amount), MSS[t.msStatus || 'rencana'][0], t.dueDate || '', (invOfTerm(t.id) || {}).number || '', n(t.paid), { f: `C${i + 2}-G${i + 2}`, s: 'n' }]));
        const S6 = [h(['Vendor', 'Disetujui', 'Dibayar', 'Hutang'])].concat(Object.entries(vend).map(([v, a], i) => [v, n(a[0]), n(a[1]), { f: `B${i + 2}-C${i + 2}`, s: 'n' }]));
        const S7 = [h(['Waktu', 'Aksi', 'Detail'])].concat(aud.map((a) => [new Date(a.at).toLocaleString('id-ID'), a.action, a.detail || '']));
        const blob = window.XLSXWrite([{ name: 'Ringkasan', cols: [30, 20], rows: S1 }, { name: 'Budget vs Aktual', cols: [26, 16, 16, 16, 16], rows: S2, freeze: 1 }, { name: 'Biaya', cols: [11, 16, 34, 20, 8, 8, 14, 15, 11, 15, 14, 24], rows: S3, freeze: 1 },
          { name: 'Dana Proyek', cols: [11, 30, 34, 15, 15, 16], rows: S4, freeze: 1 }, { name: 'Fee & Milestone', cols: [28, 9, 16, 12, 11, 22, 15, 15], rows: S5, freeze: 1 }, { name: 'Vendor', cols: [28, 16, 16, 16], rows: S6, freeze: 1 }, { name: 'Riwayat', cols: [20, 30, 50], rows: S7, freeze: 1 }]);
        return { blob, name: `CostFee_${slug(p.name)}_${today()}.xlsx` };
      }
      const blob = await window.LaporanPDF.generic({ title: 'LAPORAN COST & FEE', sub: 'Dicetak ' + F.tanggal(today()), heading: p.name,
        meta: [[p.client && 'Klien: ' + p.client, p.code && 'Kode: ' + p.code, p.contractNo && 'Kontrak: ' + p.contractNo, p.pm && 'PM: ' + p.pm].filter(Boolean).join('   ·   '), [(p.location || p.address) && 'Lokasi: ' + (p.location || p.address), (p.start || p.end) && 'Periode: ' + fd(p.start) + ' – ' + fd(p.end), 'Status: ' + p.status + (p.cfClosed ? ' (ditutup)' : ''), 'Progres: ' + (Number(p.progress) || 0) + '%'].filter(Boolean).join('   ·   ')],
        boxes: [[['Total budget', rp(k.totalBudget)], ['Biaya aktual', rp(k.approved), '#9b5a3c'], ['Sisa budget', rp(k.remaining)], ['Saldo dana proyek', rp(k.fundBal)]], [['Total fee', rp(k.feeTotal)], ['Fee diakui', rp(k.earned)], ['Fee diterima', rp(k.received), '#4f6a33'], ['Fee belum diterima', rp(k.outstanding)]]],
        sections: [
          { title: 'Budget vs aktual', cols: [{ h: 'KATEGORI', w: 28 }, { h: 'BUDGET', w: 18, align: 'right' }, { h: 'AKTUAL', w: 18, align: 'right' }, { h: 'SELISIH', w: 18, align: 'right' }, { h: 'TERPAKAI', w: 12, align: 'right' }],
            rows: k.byCat.map((r) => ({ cells: [r.l, rp(r.budget), rp(r.approved), rp(r.budget - r.approved), r.budget ? Math.round(r.approved / r.budget * 100) + '%' : '-'] })).concat([{ bold: true, cells: ['Total (+ kontingensi ' + rp(k.cont) + ')', rp(k.totalBudget), rp(k.approved), rp(k.remaining), k.totalBudget ? Math.round(k.usedPct) + '%' : '-'] }]) },
          { title: 'Biaya proyek', size: 7.4, cols: [{ h: 'TANGGAL', w: 11 }, { h: 'KATEGORI', w: 13 }, { h: 'URAIAN', w: 30 }, { h: 'VENDOR', w: 15 }, { h: 'STATUS', w: 10 }, { h: 'TOTAL', w: 13, align: 'right' }, { h: 'DIBAYAR', w: 13, align: 'right' }],
            rows: costs.map((c) => ({ cells: [fd(c.date), CATL[c.cat] || '', c.desc || '', c.vendor || '', CST[c.status][0], rp(c.amount), rp(paidOf(c))], colors: c.status === 'disetujui' ? null : [null, null, '#8a8580', null, '#8a8580', '#8a8580', null] })).concat([{ bold: true, cells: ['', '', 'Total disetujui', '', '', rp(k.approved), rp(k.paid)] }]) },
          { title: 'Mutasi dana proyek', size: 7.4, cols: [{ h: 'TANGGAL', w: 12 }, { h: 'KETERANGAN', w: 40 }, { h: 'MASUK', w: 16, align: 'right' }, { h: 'KELUAR', w: 16, align: 'right' }, { h: 'SALDO', w: 16, align: 'right' }],
            rows: L.map((r) => ({ cells: [fd(r.date), r.l + (r.s ? ' · ' + r.s : ''), r.in ? rp(r.in) : '', r.out ? rp(r.out) : '', rp(r.bal)] })).concat([{ bold: true, cells: ['', 'Saldo akhir', rp(k.fundIn), rp(k.fundOut), rp(k.fundBal)] }]) },
          { title: 'Management fee per milestone', cols: [{ h: 'MILESTONE', w: 28 }, { h: '%', w: 7, align: 'right' }, { h: 'NILAI', w: 15, align: 'right' }, { h: 'STATUS', w: 12 }, { h: 'INVOICE', w: 20 }, { h: 'DIBAYAR', w: 15, align: 'right' }],
            rows: k.sched.map((t) => ({ cells: [t.label, t.fixed != null && t.fixed !== '' ? '-' : F.num(t.percent), rp(t.amount), MSS[t.msStatus || 'rencana'][0], (invOfTerm(t.id) || {}).number || '-', rp(t.paid)] })).concat([{ bold: true, cells: ['Total', '', rp(k.feeTotal), '', rp(k.invoiced), rp(k.received)] }]) },
          { title: 'Pembayaran vendor', cols: [{ h: 'VENDOR', w: 40 }, { h: 'DISETUJUI', w: 20, align: 'right' }, { h: 'DIBAYAR', w: 20, align: 'right' }, { h: 'HUTANG', w: 20, align: 'right' }], rows: Object.entries(vend).map(([v, a]) => ({ cells: [v, rp(a[0]), rp(a[1]), rp(a[0] - a[1])] })) },
          { title: 'Invoice fee', cols: [{ h: 'NOMOR', w: 30 }, { h: 'TANGGAL', w: 18 }, { h: 'JATUH TEMPO', w: 18 }, { h: 'NILAI', w: 18, align: 'right' }], rows: invs.map((i) => ({ cells: [i.number, fd(i.date), fd(i.dueDate), rp(invNet(i))] })) },
        ].concat(p.cfClosed ? [{ title: 'Penutupan', text: `Ditutup ${F.tanggal(p.cfClosed.date)}. Saldo dana akhir ${rp(p.cfClosed.fund)}. ${p.cfClosed.note || ''}` }] : []) }, biz, F);
      return { blob, name: `CostFee_${slug(p.name)}_${today()}.pdf` };
    }
    // semua proyek
    const live = cfProjects().filter((x) => x.status !== 'batal'), T = totals(live);
    if (kind === 'cfax') {
      const h = (a) => a.map((x) => ({ v: x, s: 'h' })), n = (v) => ({ v: Math.round(v || 0), s: 'n' }), N = T.ks.length;
      const S1 = [h(['Proyek', 'Klien', 'Status', 'Budget', 'Aktual', 'Sisa', 'Saldo dana', 'Total fee', 'Fee diakui', 'Fee ditagih', 'Fee diterima', 'Fee belum diterima'])]
        .concat(T.ks.map(([p, k], i) => [p.name, p.client || '', p.status, n(k.totalBudget), n(k.approved), { f: `D${i + 2}-E${i + 2}`, s: 'n' }, n(k.fundBal), n(k.feeTotal), n(k.earned), n(k.invoiced), n(k.received), { f: `H${i + 2}-K${i + 2}`, s: 'n' }]))
        .concat([[{ v: 'Total', s: 'b' }, '', ''].concat('DEFGHIJKL'.split('').map((c) => ({ f: `SUM(${c}2:${c}${N + 1})`, s: 'nb' })))]);
      const costs = W.of('cfcost').filter((c) => live.some((p) => p.id === c.projectId)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const S2 = [h(['Tanggal', 'Proyek', 'Kategori', 'Uraian', 'Vendor', 'Total', 'Status', 'Dibayar'])].concat(costs.map((c) => [c.date, (W.byId(c.projectId) || {}).name || '', CATL[c.cat] || '', c.desc || '', c.vendor || '', n(c.amount), CST[c.status][0], n(paidOf(c))]));
      const outInv = T.ks.flatMap(([p, k]) => k.sched.filter((t) => invOfTerm(t.id) && t.remaining > 0).map((t) => [invOfTerm(t.id).number, p.name, t.label, invOfTerm(t.id).dueDate || '', n(invNet(invOfTerm(t.id))), n(t.paid)]));
      const S3 = [h(['Invoice', 'Proyek', 'Milestone', 'Jatuh tempo', 'Nilai', 'Dibayar', 'Sisa'])].concat(outInv.map((r, i) => r.concat([{ f: `E${i + 2}-F${i + 2}`, s: 'n' }])));
      const vend = {}; costs.filter((c) => c.status === 'disetujui').forEach((c) => { const v = vend[c.vendor || '(tanpa vendor)'] = vend[c.vendor || '(tanpa vendor)'] || [0, 0]; v[0] += c.amount; v[1] += paidOf(c); });
      const S4 = [h(['Vendor', 'Disetujui', 'Dibayar', 'Hutang'])].concat(Object.entries(vend).map(([v, a], i) => [v, n(a[0]), n(a[1]), { f: `B${i + 2}-C${i + 2}`, s: 'n' }]));
      const fr = flowRows(live), S5 = [h(['Bulan', 'Dana proyek masuk', 'Dana proyek keluar', 'Fee masuk', 'Operasional kantor', 'Fee bersih'])].concat(fr.map((r, i) => [r.k, n(r.fin), n(r.fout), n(r.fee), n(r.ops), { f: `D${i + 2}-E${i + 2}`, s: 'n' }]));
      const blob = window.XLSXWrite([{ name: 'Rekap Proyek', cols: [26, 18, 9, 15, 15, 15, 15, 15, 15, 15, 15, 16], rows: S1, freeze: 1 }, { name: 'Biaya', cols: [11, 22, 16, 34, 20, 15, 11, 15], rows: S2, freeze: 1 }, { name: 'Invoice Belum Lunas', cols: [24, 22, 24, 12, 15, 15, 15], rows: S3, freeze: 1 }, { name: 'Vendor', cols: [28, 16, 16, 16], rows: S4, freeze: 1 }, { name: 'Laba Perusahaan', cols: [10, 18, 18, 15, 18, 15], rows: S5, freeze: 1 }]);
      return { blob, name: `CostFee_Rekap_${today()}.xlsx` };
    }
    const blob = await window.LaporanPDF.generic({ title: 'REKAP COST & FEE', sub: 'Dicetak ' + F.tanggal(today()) + ' · ' + T.R.l, landscape: true,
      boxes: [[['Total budget', rp(T.budget)], ['Biaya aktual', rp(T.actual), '#9b5a3c'], ['Saldo dana proyek', rp(T.fund)], ['Total fee', rp(T.fee)], ['Fee diterima', rp(T.received), '#4f6a33'], ['Fee bersih (' + T.R.l + ')', rp(T.net)]]],
      sections: [{ title: 'Per proyek', size: 7.4, cols: [{ h: 'PROYEK', w: 18 }, { h: 'BUDGET', w: 10, align: 'right' }, { h: 'AKTUAL', w: 10, align: 'right' }, { h: 'SISA', w: 10, align: 'right' }, { h: 'SALDO DANA', w: 10, align: 'right' }, { h: 'FEE', w: 10, align: 'right' }, { h: 'DIAKUI', w: 10, align: 'right' }, { h: 'DITAGIH', w: 10, align: 'right' }, { h: 'DITERIMA', w: 10, align: 'right' }, { h: 'BELUM', w: 10, align: 'right' }],
        rows: T.ks.map(([p, k]) => ({ cells: [p.name, rp(k.totalBudget), rp(k.approved), rp(k.remaining), rp(k.fundBal), rp(k.feeTotal), rp(k.earned), rp(k.invoiced), rp(k.received), rp(k.outstanding)] })).concat([{ bold: true, cells: ['Total', rp(T.budget), rp(T.actual), rp(T.remaining), rp(T.fund), rp(T.fee), rp(T.earned), rp(T.invoiced), rp(T.received), rp(T.outstanding)] }]) },
      { title: 'Laba perusahaan dari fee · 6 bulan', cols: [{ h: 'BULAN', w: 16 }, { h: 'DANA PROYEK MASUK', w: 17, align: 'right' }, { h: 'DANA PROYEK KELUAR', w: 17, align: 'right' }, { h: 'FEE MASUK', w: 17, align: 'right' }, { h: 'OPERASIONAL', w: 17, align: 'right' }, { h: 'FEE BERSIH', w: 16, align: 'right' }],
        rows: flowRows(live).map((r) => ({ cells: [C.BULAN[+r.k.slice(5) - 1] + ' ' + r.k.slice(0, 4), rp(r.fin), rp(r.fout), rp(r.fee), rp(r.ops), rp(r.fee - r.ops)] })) }] }, biz, F);
    return { blob, name: `CostFee_Rekap_${today()}.pdf` };
  }

  /* ---------------- aksi ---------------- */
  async function setCost(c, status, reason) {
    const p = W.byId(c.projectId);
    if (p && p.cfClosed) return W.toast('Proyek sudah ditutup');
    if (status === 'batal' && paidOf(c) > 0) return W.toast('Batalkan pembayarannya dulu (ada pembayaran tercatat)');
    await W.save('cfcost', Object.assign({}, c, { status, reason: reason || c.reason || '' }));
    await audit(c.projectId, c.id, { diajukan: 'Biaya diajukan', disetujui: 'Biaya disetujui', ditolak: 'Biaya ditolak', batal: c.status === 'disetujui' ? 'Biaya dibatalkan (reversal)' : 'Biaya dibatalkan', draft: 'Biaya jadi draf' }[status], `${c.desc} · ${rp(c.amount)}${reason ? ' · ' + reason : ''}`);
    await syncFee(W.byId(c.projectId));
  }
  async function setMs(t, s) {
    const p = W.byId(t.projectId); if (p && p.cfClosed) return W.toast('Proyek sudah ditutup');
    if (s === 'rencana' && (invOfTerm(t.id) || C.paidFor(W.of('tx'), t.id) > 0)) return W.toast('Milestone sudah punya invoice/pembayaran');
    await W.save('term', Object.assign({}, t, { msStatus: s, msAt: Date.now() }));
    await audit(t.projectId, t.id, { diajukan: 'Milestone diajukan selesai', disetujui: 'Milestone disetujui Owner', rencana: 'Milestone dikembalikan ke rencana' }[s], t.label);
  }
  async function click(a, el, e) {
    const id = el.dataset.id, ui = W.ui;
    switch (a) {
      case 'cf-tab': ui.cft = el.dataset.k; ui.cfLim = 40; W.render(); return true;
      case 'cf-open': W.closeSheet(); ui.tab = 'proj'; ui.pid = id; ui.cft = el.dataset.tab || 'ringkas'; W.render(); window.scrollTo(0, 0); return true;
      case 'cf-drill': drill(el.dataset.k); return true;
      case 'cf-newp': W.projectForm(null, { model: 'costfee' }); return true;
      case 'cf-more': ui.cfLim = (ui.cfLim || 40) + 40; W.render(); return true;
      case 'cf-cost-new': { const p = W.byId(id); if (p.cfClosed) return W.toast('Proyek sudah ditutup'); costForm(p, null); return true; }
      case 'cf-cost': costDetail(W.byId(id)); return true;
      case 'cf-cedit': { const c = W.byId(id); costForm(W.byId(c.projectId), c); return true; }
      case 'cf-cgo': {
        const c = W.byId(id), k = el.dataset.k; let reason = '';
        if (k === 'ditolak' || k === 'batal') { reason = prompt(k === 'batal' ? 'Alasan pembatalan / reversal:' : 'Alasan penolakan:'); if (!reason) return true; }
        await setCost(c, k, reason); W.closeSheet(); W.render(); W.toast({ diajukan: 'Biaya diajukan', disetujui: 'Biaya disetujui', ditolak: 'Biaya ditolak', batal: 'Biaya dibatalkan' }[k] || 'Tersimpan'); return true;
      }
      case 'cf-cpay': payForm(W.byId(id)); return true;
      case 'cf-pvoid': {
        const c = W.byId(id), x = (c.pays || []).find((y) => y.id === el.dataset.k); const reason = prompt('Alasan membatalkan pembayaran ' + rp(x.amount) + ':'); if (!reason) return true;
        await W.save('cfcost', Object.assign({}, c, { pays: c.pays.map((y) => (y.id === x.id ? Object.assign({}, y, { void: true, reason }) : y)) }));
        await audit(c.projectId, c.id, 'Pembayaran dibatalkan (reversal)', `${rp(x.amount)} · ${reason}`); costDetail(W.byId(id)); W.render(); return true;
      }
      case 'cf-att': {
        const r = W.byId(id), at = (r.att || []).find((x) => x.id === el.dataset.k);
        if (at.pmRef) { const u = await W.pmUrl(at.pmRef); if (u) window.open(u, '_blank'); else W.toast('Foto belum terunggah dari perangkat lapangan'); return true; }
        const b = await fget(at.id);
        if (b) { const u = URL.createObjectURL(b); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); }
        else if (at.driveId) window.open('https://drive.google.com/file/d/' + at.driveId + '/view', '_blank');
        else W.toast('Lampiran ada di perangkat lain dan belum terunggah ke Drive');
        return true;
      }
      case 'cf-fund-new': { const p = W.byId(id); if (p.cfClosed) return W.toast('Proyek sudah ditutup'); fundForm(p, el.dataset.dir); return true; }
      case 'cf-fund': fundDetail(W.byId(id)); return true;
      case 'cf-fvoid': {
        const f = W.byId(id), reason = prompt('Alasan pembatalan mutasi ' + rp(f.amount) + ':'); if (!reason) return true;
        await W.save('cffund', Object.assign({}, f, { status: 'void', reason })); await audit(f.projectId, f.id, 'Mutasi dana dibatalkan (reversal)', `${rp(f.amount)} · ${reason}`); W.closeSheet(); W.render(); return true;
      }
      case 'cf-recon': reconForm(W.byId(id)); return true;
      case 'cf-ms': msForm(W.byId(id)); return true;
      case 'cf-ms-add': { const d = document.createElement('div'); d.innerHTML = `<div class="termrow" data-tid=""><input name="label" placeholder="Milestone"><input name="percent" inputmode="decimal" placeholder="%"><input name="due" type="date"><button class="btn sm danger" type="button" data-act="rm-term">✕</button><input name="desc" placeholder="Deskripsi (opsional)" style="grid-column:1/-1"></div>`; document.getElementById('tRows').appendChild(d.firstChild); msSum(); return true; }
      case 'cf-ms-def': { const rows = [...document.querySelectorAll('#tRows .termrow')]; DEF_MS.forEach(([l, pc], i) => { let r = rows[i]; if (!r) { click('cf-ms-add', el); r = [...document.querySelectorAll('#tRows .termrow')][i]; } r.querySelector('[name=label]').value = l; r.querySelector('[name=percent]').value = pc; }); [...document.querySelectorAll('#tRows .termrow')].slice(DEF_MS.length).forEach((r) => { if (!r.dataset.tid) r.remove(); else r.querySelector('[name=percent]').value = 0; }); msSum(); return true; }
      case 'cf-ms-go': { const t = W.byId(id); await setMs(t, el.dataset.k); W.render(); W.toast('Milestone: ' + MSS[el.dataset.k][0]); return true; }
      case 'cf-feepay': feePayForm(W.byId(id)); return true;
      case 'cf-xfee': xfeeForm(W.byId(id)); return true;
      case 'cf-log': W.openSheet(`<div class="sbody">${W.head('Riwayat milestone')}<div class="card">${logHtml(logOf(id))}</div><div class="actions"><button class="btn sm" data-act="close">Tutup</button></div></div>`); return true;
      case 'cf-auditp': W.openSheet(`<div class="sbody">${W.head('Riwayat perubahan proyek')}<div class="card">${logHtml(W.of('audit').filter((x) => x.projectId === id).sort((a, b) => b.at - a.at).slice(0, 300))}</div><div class="actions"><button class="btn sm" data-act="close">Tutup</button></div></div>`); return true;
      case 'cf-remind': remind(W.byId(id)); return true;
      case 'cf-remlog': { const i = W.byId(id); await audit(i.projectId, i.id, 'Pengingat pembayaran dikirim', i.number); return false; }
      case 'cf-copy': { const t = document.getElementById('cfMsg'); try { await navigator.clipboard.writeText(t.value); W.toast('Teks disalin'); } catch (err) { t.select(); document.execCommand('copy'); W.toast('Teks disalin'); } return true; }
      case 'cf-bline': blineForm(W.byId(id), Number(el.dataset.i)); return true;
      case 'cf-bdel': { const p = W.byId(id), i = Number(el.dataset.i), x = p.cfBudget[i]; if (!confirm('Hapus baris budget "' + (x.desc || CATL[x.cat]) + '"?')) return true;
        await W.save('project', Object.assign({}, p, { cfBudget: p.cfBudget.filter((_, j) => j !== i) })); await audit(p.id, p.id, 'Baris budget dihapus', `${CATL[x.cat]} · ${x.desc || ''} · ${rp(x.amount)}`); W.closeSheet(); W.render(); return true; }
      case 'cf-bset': { const p = W.byId(id || W.ui.pid); const v = prompt('Kontingensi (% dari budget):', nf(Number(p.contPct) || 0)); if (v == null) return true; const n = C.parseDec(v); if (!(n >= 0 && n <= 100)) return W.toast('Isi 0–100');
        await W.save('project', Object.assign({}, p, { contPct: n })); await audit(p.id, p.id, 'Kontingensi diubah', nf(Number(p.contPct) || 0) + '% → ' + nf(n) + '%'); W.render(); return true; }
      case 'cf-brab': brabForm(W.byId(id)); return true;
      case 'cf-bxl': {
        const p = W.byId(id), lines = p.cfBudget || [], N = lines.length;
        const rows = [[{ v: 'Kategori', s: 'h' }, { v: 'Uraian', s: 'h' }, { v: 'Nilai (Rp)', s: 'h' }]].concat(lines.map((x) => [CATL[x.cat] || x.cat, x.desc || '', { v: Math.round(x.amount), s: 'in' }])).concat([[{ v: 'Total', s: 'b' }, '', { f: `SUM(C2:C${N + 1})`, v: sum(lines, (x) => x.amount), s: 'nb' }]]);
        const blob = window.XLSXWrite({ name: 'Budget', cols: [22, 44, 18], rows, freeze: 1 }), u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = `Budget_${slug(p.name)}.xlsx`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
        W.toast('Kategori: ' + CAT.map((c) => c[1]).join(', ')); return true;
      }
      case 'cf-close': closeForm(W.byId(id)); return true;
      case 'cf-reopen': { const p = W.byId(id), r = prompt('Alasan membuka kembali proyek:'); if (!r) return true; await W.save('project', Object.assign({}, p, { cfClosed: null, status: 'aktif' })); await audit(p.id, p.id, 'Proyek dibuka kembali', r); W.render(); return true; }
      case 'cf-rep': repSheet('Laporan ' + W.byId(id).name, [[el.dataset.kind, el.dataset.kind === 'cfpx' ? 'Excel (7 sheet: ringkasan, budget vs aktual, biaya, dana, fee, vendor, riwayat)' : 'PDF']], id); return true;
      case 'cf-rep-all': repSheet('Laporan Cost & Fee', [['cfa', 'Rekap semua proyek (PDF)'], ['cfax', 'Rekap semua proyek (Excel: rekap, biaya, invoice belum lunas, vendor, laba perusahaan)']]); return true;
    }
    return false;
  }

  async function submit(kind, f, d, id) {
    const n = f.querySelector('[name=nonce]');
    if (n) { if (used.has(n.value)) return W.toast('Sudah tersimpan'), 'x'; used.add(n.value); }
    try { return await doSubmit(kind, f, d, id); } catch (err) { if (n) used.delete(n.value); throw err; }
  }
  async function doSubmit(kind, f, d, id) {
    const files = f.querySelector('input[type=file]') ? [...f.querySelector('input[type=file]').files] : [];
    if (kind === 'cf-cost') {
      const p = W.byId(f.dataset.p), old = id ? W.byId(id) : null, qty = C.parseDec(d.qty), price = C.parseNum(d.price);
      let amount = C.parseNum(d.amount); if (!amount && qty && price) amount = Math.round(qty * price);
      if (!amount) return W.toast('Total belum diisi');
      if (old && old.status === 'disetujui') return W.toast('Biaya yang sudah disetujui tidak bisa diubah. Batalkan (reversal) lalu catat ulang.');
      const att = (old && old.att || []).concat(files.length ? await attach(files, d.desc) : []);
      const c = await W.save('cfcost', Object.assign({}, old, { id, projectId: p.id, date: d.date, cat: d.cat, desc: d.desc.trim(), vendor: d.vendor.trim(), qty: qty || '', unit: d.unit.trim(), price: price || '', amount, method: d.method, note: d.note.trim(), status: d.status, att, pays: old ? old.pays || [] : [], src: old ? old.src || 'keuangan' : 'keuangan' }));
      if (old) { const ch = ['date', 'cat', 'desc', 'vendor', 'amount'].filter((x) => String(old[x]) !== String(c[x])).map((x) => `${x}: ${x === 'amount' ? rp(old[x]) + ' → ' + rp(c[x]) : (old[x] || '-') + ' → ' + (c[x] || '-')}`); await audit(p.id, c.id, 'Biaya diubah', ch.join(' · ')); if (old.status !== c.status) await audit(p.id, c.id, 'Status: ' + CST[c.status][0], ''); }
      else await audit(p.id, c.id, 'Biaya dicatat (' + CST[c.status][0] + ')', `${c.desc} · ${rp(amount)}`);
      if (files.length) await audit(p.id, c.id, 'Lampiran ditambahkan', files.length + ' file');
      if (c.status === 'disetujui') await syncFee(W.byId(p.id));
      return 'done';
    }
    if (kind === 'cf-cpay') {
      const c = W.byId(id), amount = C.parseNum(d.amount), rem = c.amount - paidOf(c), p = W.byId(c.projectId), k = calc(p);
      if (c.status !== 'disetujui') return W.toast('Biaya harus disetujui dulu');
      if (!amount || amount <= 0) return W.toast('Jumlah belum diisi');
      if (amount > rem) return W.toast('Melebihi sisa tagihan ' + rp(rem));
      if (amount > k.fundBal && !confirm(`Saldo dana proyek hanya ${rp(k.fundBal)}. Tetap catat pembayaran ${rp(amount)}? (saldo akan minus)`)) return 'x';
      const att = files.length ? await attach(files, 'bayar_' + c.desc) : [];
      await W.save('cfcost', Object.assign({}, c, { pays: (c.pays || []).concat([{ id: 'py-' + uidn(), date: d.date, amount, method: d.method, note: d.note.trim() }]), att: (c.att || []).concat(att) }));
      await audit(c.projectId, c.id, 'Pembayaran biaya', `${rp(amount)} · ${d.method}${d.note ? ' · ' + d.note : ''}`);
      return 'done';
    }
    if (kind === 'cf-fund') {
      const p = W.byId(f.dataset.p), dir = f.dataset.dir, amount = C.parseNum(d.amount); if (!amount || amount <= 0) return W.toast('Jumlah belum diisi');
      if (dir === 'out' && amount > calc(p).fundBal && !confirm('Melebihi saldo dana proyek. Tetap simpan?')) return 'x';
      const att = files.length ? await attach(files, 'dana_' + p.name) : [];
      const r = await W.save('cffund', { projectId: p.id, dir, kind: dir === 'in' ? 'deposit' : 'refund', date: d.date, amount, method: d.method, ref: d.ref.trim(), note: d.note.trim(), status: 'ok', att });
      await audit(p.id, r.id, dir === 'in' ? 'Dana masuk dari klien' : 'Dana dikembalikan ke klien', `${rp(amount)}${d.ref ? ' · ' + d.ref : ''}`);
      return 'done';
    }
    if (kind === 'cf-recon') {
      const p = W.byId(id), k = calc(p), bank = C.parseNum(d.bank), diff = bank - k.fundBal;
      if (diff && d.adjust) { if (!d.reason.trim()) return W.toast('Isi alasan selisih'); const r = await W.save('cffund', { projectId: p.id, dir: diff > 0 ? 'in' : 'out', kind: 'adjust', date: d.date, amount: Math.abs(diff), note: d.reason.trim(), status: 'ok' }); await audit(p.id, r.id, 'Penyesuaian rekonsiliasi', `${rp(diff)} · ${d.reason}`); }
      await W.save('project', Object.assign({}, W.byId(p.id), { cfRecon: { date: d.date, bank, system: d.adjust ? bank : k.fundBal } }));
      await audit(p.id, p.id, 'Rekonsiliasi saldo dana', `bank ${rp(bank)} · sistem ${rp(k.fundBal)}`);
      return 'done';
    }
    if (kind === 'cf-ms') {
      const p = W.byId(id), rows = [...f.querySelectorAll('.termrow')].map((r) => ({ tid: r.dataset.tid, label: r.querySelector('[name=label]').value.trim(), percent: C.parseDec(r.querySelector('[name=percent]').value) || 0, due: r.querySelector('[name=due]').value, desc: (r.querySelector('[name=desc]') || {}).value || '' }));
      const s = sum(rows, (r) => r.percent), custom = !!d.custom;
      if (!rows.length) return W.toast('Minimal satu milestone');
      if (rows.some((r) => !r.label)) return W.toast('Nama milestone tidak boleh kosong');
      if (!custom && Math.abs(s - 100) > 0.01) return W.toast('Total bobot harus 100% (sekarang ' + nf(s) + '%). Centang skema khusus bila disengaja.');
      const pctTerms = W.of('term').filter((t) => t.projectId === id && (t.fixed == null || t.fixed === '')), keep = new Set(rows.map((r) => r.tid).filter(Boolean));
      const drop = pctTerms.filter((t) => !keep.has(t.id));
      if (drop.some((t) => C.paidFor(W.of('tx'), t.id) > 0 || invOfTerm(t.id))) return W.toast('Milestone yang sudah ada invoice/pembayaran tidak bisa dihapus');
      for (const t of drop) await W.del(t.id);
      const fixed = W.of('term').filter((t) => t.projectId === id && t.fixed != null && t.fixed !== '');
      for (let i = 0; i < rows.length; i++) { const r = rows[i], old = r.tid ? W.byId(r.tid) : null;
        await W.save('term', Object.assign({}, old, { id: r.tid || undefined, projectId: id, no: i + 1, label: r.label, percent: r.percent, fixed: null, dueDate: r.due, msDesc: r.desc.trim(), msStatus: old ? old.msStatus || 'rencana' : 'rencana', billed: old ? !!old.billed : false })); }
      for (let i = 0; i < fixed.length; i++) await W.save('term', Object.assign({}, fixed[i], { no: rows.length + i + 1 }));
      await W.save('project', Object.assign({}, W.byId(id), { cfCustom: custom }));
      await audit(id, id, 'Milestone & bobot diatur', rows.map((r) => r.label + ' ' + nf(r.percent) + '%').join(', ') + (custom ? ' · skema khusus' : ''));
      return 'done';
    }
    if (kind === 'cf-xfee') {
      const p = W.byId(id), amount = Math.round(Number(String(d.amount).replace(/[^\d-]/g, '')) || 0); if (!amount) return W.toast('Nilai belum diisi');
      if (d.kind === 'tambahan' && amount < 0) return W.toast('Fee tambahan harus positif. Pakai penyesuaian untuk pengurangan.');
      const no = Math.max(0, ...W.of('term').filter((t) => t.projectId === id).map((t) => t.no || 0)) + 1;
      const t = await W.save('term', { projectId: id, no, label: d.label.trim(), percent: 0, fixed: amount, dueDate: '', billed: false, msStatus: d.kind === 'penyesuaian' ? 'disetujui' : 'rencana', msDesc: d.reason.trim(), xfee: d.kind });
      await audit(id, t.id, d.kind === 'penyesuaian' ? 'Penyesuaian fee' : 'Fee tambahan', `${d.label} · ${rp(amount)} · ${d.reason}`);
      return 'done';
    }
    if (kind === 'cf-feepay') {
      const t = W.byId(id), p = W.byId(t.projectId), s = feeSched(p).find((x) => x.id === t.id), amount = C.parseNum(d.amount);
      if (t.msStatus !== 'disetujui') return W.toast('Milestone belum disetujui');
      if (!amount || amount <= 0) return W.toast('Jumlah belum diisi');
      if (amount > s.remaining) return W.toast('Melebihi sisa fee milestone ' + rp(s.remaining));
      if (W.of('tx').some((x) => x.cfNonce && x.cfNonce === d.nonce)) return W.toast('Pembayaran ini sudah tercatat');
      if (d.src === 'dana' && amount > calc(p).fundBal && !confirm('Saldo dana proyek tidak cukup. Tetap ambil fee dari dana proyek?')) return 'x';
      await W.ensureCat('in', 'Management fee');
      const tx = await W.save('tx', { kind: 'in', date: d.date, amount, category: 'Management fee', accountId: d.accountId, projectId: p.id, termId: t.id, liabilityId: '', note: [t.label, d.src === 'dana' ? 'diambil dari dana proyek' : '', d.note.trim()].filter(Boolean).join(' · '), cfNonce: d.nonce });
      if (d.src === 'dana') await W.save('cffund', { projectId: p.id, dir: 'out', kind: 'fee', date: d.date, amount, txId: tx.id, termId: t.id, note: t.label, status: 'ok' });
      await W.save('term', Object.assign({}, W.byId(t.id), { billed: true }));
      await audit(p.id, t.id, 'Pembayaran fee diterima', `${rp(amount)}${d.src === 'dana' ? ' · dari dana proyek' : ''}`);
      if (d.mkReceipt) { W.closeSheet(); W.render(); W.receiptForm(null, tx); return 'x'; }
      return 'done';
    }
    if (kind === 'cf-bline') {
      const p = W.byId(id), i = Number(f.dataset.i), amount = C.parseNum(d.amount); if (!amount) return W.toast('Nilai belum diisi');
      const lines = (p.cfBudget || []).slice(), line = { cat: d.cat, desc: d.desc.trim(), amount, src: i >= 0 ? lines[i].src || '' : '' };
      if (i >= 0) { await audit(p.id, p.id, 'Budget diubah', `${CATL[lines[i].cat]} ${rp(lines[i].amount)} → ${CATL[line.cat]} ${rp(amount)}`); lines[i] = line; } else { lines.push(line); await audit(p.id, p.id, 'Baris budget ditambah', `${CATL[line.cat]} · ${line.desc} · ${rp(amount)}`); }
      await W.save('project', Object.assign({}, p, { cfBudget: lines }));
      return 'done';
    }
    if (kind === 'cf-brab') {
      const p = W.byId(id), r = W.byId(d.rab), S = window.SCore, src = 'RAB ' + (r.projectName || '') + ' ' + (r.version || '');
      let add = [];
      if (d.mode === 'res') { const R = S.rabResources(r).by || {}; add = [['material', 'Material'], ['upah', 'Upah'], ['alat', 'Peralatan'], ['subkon', 'Pekerjaan lump sum / subkon']].filter(([k2]) => R[k2] > 0).map(([k2, l]) => ({ cat: k2, desc: l + ' (dari RAB)', amount: Math.round(R[k2]), src })); }
      else add = S.rabTotals(r).divs.map((g) => ({ cat: 'subkon', desc: g.name, amount: Math.round(g.total), src }));
      if (!add.length) return W.toast('RAB kosong');
      const keep = d.how === 'append' ? p.cfBudget || [] : (p.cfBudget || []).filter((x) => !/^RAB /.test(x.src || ''));
      await W.save('project', Object.assign({}, p, { cfBudget: keep.concat(add), budgetRabId: r.id }));
      await audit(p.id, p.id, 'Budget diambil dari RAB', `${src} · ${rp(sum(add, (x) => x.amount))}`);
      W.ui.cft = 'budget'; return 'done';
    }
    if (kind === 'cf-close') {
      const p = W.byId(id), k = calc(p);
      await W.save('project', Object.assign({}, p, { status: 'selesai', cfClosed: { date: today(), note: (d.note || '').trim(), fund: k.fundBal, fee: k.received, cost: k.approved } }));
      await audit(p.id, p.id, 'Proyek ditutup', `${d.note || ''} · biaya ${rp(k.approved)} · fee diterima ${rp(k.received)} · saldo dana ${rp(k.fundBal)}`);
      return 'done';
    }
    return 'x';
  }
  function input(e) {
    const t = e.target, ui = W.ui;
    if (t.id === 'cfQ') { clearTimeout(input._t); input._t = setTimeout(() => { ui.cfQ = t.value; const pos = t.selectionStart; W.render(); const n = document.getElementById('cfQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 300); return true; }
    if (t.closest && t.closest('form[data-form=cf-ms]') && t.name === 'percent') { msSum(); return true; }
    if (t.closest && t.closest('form[data-form=cf-cost]') && (t.name === 'qty' || t.name === 'price')) { const f = t.form, q = C.parseDec(f.qty.value), pr = C.parseNum(f.price.value); if (q && pr) f.amount.value = money(Math.round(q * pr)); return true; }
    return false;
  }
  function change(e) {
    const t = e.target, fm = t.form && t.form.dataset.form;
    const mine = ['cfSt', 'cfCat', 'cfMon', 'cfSort', 'cfPer', 'cfAtt', 'cfBx'].includes(t.id) || (fm === 'project' && (t.name === 'model' || t.name === 'feeMode'));
    if (mine) changeAsync(e).catch((err) => { console.error(err); W.toast('Gagal: ' + err.message); });
    return mine;
  }
  async function changeAsync(e) {
    const t = e.target, ui = W.ui;
    const map = { cfSt: 'cfSt', cfCat: 'cfCat', cfMon: 'cfMon', cfSort: 'cfSort', cfPer: 'cfPer' };
    if (map[t.id]) { ui[map[t.id]] = t.value; ui.cfLim = 40; W.render(); return true; }
    if (t.id === 'cfAtt') { const c = W.byId(t.dataset.id), files = [...t.files]; if (!files.length) return true; W.toast('Mengunggah lampiran…'); const att = await attach(files, c.desc); await W.save(c.type, Object.assign({}, W.byId(c.id), { att: (c.att || []).concat(att) })); await audit(c.projectId, c.id, 'Lampiran ditambahkan', files.length + ' file'); costDetail(W.byId(c.id)); return true; }
    if (t.id === 'cfBx') {
      const p = W.byId(t.dataset.id), file = t.files[0]; if (!file) return true;
      try {
        const X = await window.XLSXRead(file), cells = X.sheets[X.order[0]], lines = [];
        const rev = Object.fromEntries(CAT.map(([k, l]) => [l.toLowerCase(), k]));
        for (let r = 2; r < 2000; r++) { const c0 = cells['A' + r], c1 = cells['B' + r], c2 = cells['C' + r]; if (c0 == null && c1 == null && c2 == null) { if (r > 3 && cells['A' + (r + 1)] == null) break; continue; }
          if (String(c0 || '').toLowerCase() === 'total') continue; const amt = typeof c2 === 'number' ? c2 : C.parseNum(c2); if (!amt) continue;
          const key = String(c0 || '').trim().toLowerCase(), cat = rev[key] || CAT.find(([k, l]) => key && (l.toLowerCase().startsWith(key) || key.startsWith(k)))?.[0] || 'lain';
          lines.push({ cat, desc: String(c1 || '').trim(), amount: Math.round(amt), src: 'Excel' }); }
        if (!lines.length) return W.toast('Tidak ada baris. Format: kolom A Kategori, B Uraian, C Nilai.'), true;
        if (!confirm(`Ganti budget dengan ${lines.length} baris dari Excel (total ${rp(sum(lines, (x) => x.amount))})?`)) return true;
        await W.save('project', Object.assign({}, p, { cfBudget: lines })); await audit(p.id, p.id, 'Budget diimpor dari Excel', `${lines.length} baris · ${rp(sum(lines, (x) => x.amount))}`); W.render(); W.toast('Budget diimpor');
      } catch (err) { console.error(err); W.toast('Gagal membaca Excel: ' + err.message); }
      return true;
    }
    if (t.name === 'model' && t.form && t.form.dataset.form === 'project') { t.form.querySelectorAll('.cf-only').forEach((x) => { x.hidden = t.value !== 'costfee'; }); t.form.querySelectorAll('.lump-only').forEach((x) => { x.hidden = t.value === 'costfee'; }); return true; }
    if (t.name === 'feeMode' && t.form) { t.form.querySelectorAll('.cf-pct').forEach((x) => { x.hidden = t.value !== 'pct'; }); t.form.querySelectorAll('.cf-fix').forEach((x) => { x.hidden = t.value === 'pct'; }); return true; }
    return false;
  }
  // bagian form proyek (dipanggil app.js)
  function projectFields(p, pre) {
    const m = (p && p.model) || (pre && pre.model) || 'lump', cf = m === 'costfee', pct = p && p.feeMode === 'pct';
    return `<label>Model kontrak</label><select name="model">${opt('lump', 'Kontrak biasa (lump sum / termin)', !cf)}${opt('costfee', 'Cost + Fee (dana proyek terpisah dari fee)', cf)}</select>
      <div class="cf-only" ${cf ? '' : 'hidden'}>
        <div class="cols"><div><label>Kode proyek</label><input name="code" value="${esc(p ? p.code || '' : '')}"></div><div><label>No. kontrak</label><input name="contractNo" value="${esc(p ? p.contractNo || '' : '')}"></div></div>
        <div class="cols"><div><label>Lokasi proyek</label><input name="location" value="${esc(p ? p.location || '' : '')}"></div><div><label>Project manager</label><input name="pm" value="${esc(p ? p.pm || '' : '')}"></div></div>
        <div class="cols"><div><label>Mulai</label><input type="date" name="start" value="${esc(p ? p.start || '' : '')}"></div><div><label>Selesai</label><input type="date" name="end" value="${esc(p ? p.end || '' : '')}"></div></div>
        <div class="cols"><div><label>Cara hitung fee</label><select name="feeMode">${opt('fixed', 'Nilai tetap', !pct)}${opt('pct', '% dari biaya aktual', pct)}</select></div><div class="cf-pct" ${pct ? '' : 'hidden'}><label>Fee (%)</label><input name="feePct" inputmode="decimal" value="${esc(p && p.feePct != null ? nf(p.feePct) : '10')}"></div><div><label>Kontingensi (%)</label><input name="contPct" inputmode="decimal" value="${esc(p && p.contPct != null ? nf(p.contPct) : '5')}"></div></div>
        <div class="note">Nilai kontrak di bawah = total <b>management fee</b> Widemp (bukan nilai pekerjaan). Untuk fee persen, nilainya dihitung otomatis dari biaya aktual.</div>
      </div>`;
  }
  function projectData(d, old) {
    if (d.model !== 'costfee') return { model: d.model || (old && old.model) || 'lump' };
    return { model: 'costfee', code: (d.code || '').trim(), contractNo: (d.contractNo || '').trim(), location: (d.location || '').trim(), pm: (d.pm || '').trim(), start: d.start || '', end: d.end || '', feeMode: d.feeMode || 'fixed', feePct: C.parseDec(d.feePct) || 0, contPct: C.parseDec(d.contPct) || 0, cfBudget: (old && old.cfBudget) || [] };
  }
  async function afterProjectSave(p, old) {
    if (!isCF(p)) return;
    if (!old || old.model !== 'costfee') {
      const terms = W.of('term').filter((t) => t.projectId === p.id), txs = W.of('tx');
      if (!terms.some((t) => C.paidFor(txs, t.id) > 0 || invOfTerm(t.id))) {
        for (const t of terms) await W.del(t.id);
        for (let i = 0; i < DEF_MS.length; i++) await W.save('term', { projectId: p.id, no: i + 1, label: DEF_MS[i][0], percent: DEF_MS[i][1], billed: false, dueDate: '', msStatus: 'rencana' });
      } else for (const t of terms) if (!t.msStatus) await W.save('term', Object.assign({}, t, { msStatus: C.paidFor(txs, t.id) > 0 ? 'disetujui' : 'rencana' }));
      await audit(p.id, p.id, 'Model kontrak: Cost + Fee', `fee ${p.feeMode === 'pct' ? nf(p.feePct) + '% biaya aktual' : rp(p.contract)}`);
    }
    await syncFee(W.byId(p.id));
  }
  function guardInvoice(termId) {
    const t = termId && W.byId(termId), p = t && W.byId(t.projectId);
    if (isCF(p) && t.msStatus !== 'disetujui') { W.toast('Milestone "' + t.label + '" belum disetujui. Setujui dulu di Fee & milestone.'); return false; }
    return true;
  }

  window.CostFee = { init(api) { W = api; }, isCF, view, projectPage, click, submit, input, change, projectFields, projectData, afterProjectSave, guardInvoice, report, _t: { calc, totals } };
})();
