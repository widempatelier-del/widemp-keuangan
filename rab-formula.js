/* Rumus gaya Excel untuk RAB spreadsheet Widemp.
   Kolom: A Uraian · B Volume · C Sat · D Harga satuan · E Jumlah · F Spesifikasi · G Divisi · H Ruangan · I Keterangan
   Baris = nomor item (kolom No). Disimpan dengan referensi ke ID item ({id:B}), jadi tetap benar walau baris dipindah/disisipkan. */
(() => {
  'use strict';
  const COLS = ['desc', 'qty', 'unit', 'price', 'tot', 'spec', 'division', 'room', 'remark'];
  const LET = 'ABCDEFGHI';
  const ALIAS = { JUMLAH: 'SUM', PEMBULATAN: 'ROUND', 'RATA-RATA': 'AVERAGE', RATARATA: 'AVERAGE', AKAR: 'SQRT', JIKA: 'IF', MAKS: 'MAX', MAKSIMUM: 'MAX', MINIMUM: 'MIN', 'PEMBULATAN.ATAS': 'ROUNDUP', 'PEMBULATAN.BAWAH': 'ROUNDDOWN', BULAT: 'INT', MUTLAK: 'ABS', PANGKAT: 'POWER', SISA: 'MOD', HASILKALI: 'PRODUCT', 'PEMBULATAN.KE.ATAS': 'CEILING', 'PEMBULATAN.KE.BAWAH': 'FLOOR', ROUNDUPP: 'ROUNDUP' };
  class FErr extends Error { constructor(code) { super(code); this.code = code; } }
  const E = (c) => { throw new FErr(c); };

  /* ---------- token ---------- */
  // mode 'id': angka gaya Indonesia (1.500.000 / 2,5), pemisah argumen ; atau ,
  // mode 'en': rumus internal Excel (1500000.5, pemisah ,)
  function lex(s, mode) {
    const out = []; let i = 0;
    const rx = {
      ws: /\s+/y, iref: /\{([^:}]+):([A-Z#]+)\}/y,
      aref: /\$?([A-Za-z]{1,3})\$?(\d{1,6})(?![\w(])/y,
      numId: /\d{1,3}(?:\.\d{3})+(?:,\d+)?(?!\d)|\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?/y,
      numEn: /\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\.\d+/y,
      fn: /([A-Za-z][A-Za-z0-9]*(?:[.-][A-Za-z0-9]+)*)\s*\(/y,
      name: /[A-Za-z_][A-Za-z0-9_.]*/y, str: /"((?:[^"]|"")*)"/y, op: /<>|<=|>=|[-+*/^%(),;:<>=&]/y, err: /#REF!|#[A-Z/0!?]+/y,
    };
    const at = (r) => { r.lastIndex = i; const m = r.exec(s); if (m) i = r.lastIndex; return m; };
    while (i < s.length) {
      let m;
      if (at(rx.ws)) continue;
      if ((m = at(rx.iref))) { out.push({ t: 'ref', id: m[1], col: m[2] }); continue; }
      if ((m = at(rx.err))) { out.push({ t: 'err', v: m[0] }); continue; }
      if ((m = at(rx.str))) { out.push({ t: 'str', v: m[1].replace(/""/g, '"') }); continue; }
      if ((m = at(rx.fn))) { const n = m[1].toUpperCase(); out.push({ t: 'fn', v: ALIAS[n] || n }); continue; }
      if ((m = at(rx.aref))) { out.push({ t: 'aref', col: m[1].toUpperCase(), row: +m[2] }); continue; }
      if ((m = at(mode === 'en' ? rx.numEn : rx.numId))) { out.push({ t: 'num', v: parseNum(m[0], mode) }); continue; }
      if ((m = at(rx.op))) { out.push({ t: m[0] === ';' ? ',' : m[0] }); continue; }
      if ((m = at(rx.name))) { const n = m[0].toUpperCase(); out.push(n === 'PI' ? { t: 'num', v: Math.PI } : n === 'TRUE' || n === 'BENAR' ? { t: 'num', v: 1 } : n === 'FALSE' || n === 'SALAH' ? { t: 'num', v: 0 } : { t: 'err', v: '#NAME?' }); continue; }
      out.push({ t: 'err', v: '#NAME?' }); i++;
    }
    return out;
  }
  function parseNum(t, mode) {
    if (mode === 'en') return Number(t);
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
    return Number(t.replace(',', '.'));
  }
  const fmtNum = (v, mode) => { const s = String(Math.round(v * 1e10) / 1e10); return mode === 'en' ? s : s.replace('.', ','); };

  /* ---------- serialisasi ---------- */
  // tok → teks; ref(tok) mengembalikan teks referensi
  function ser(toks, ref, mode) {
    return toks.map((k) => k.t === 'num' ? fmtNum(k.v, mode) : k.t === 'fn' ? k.v + '(' : k.t === 'str' ? '"' + k.v.replace(/"/g, '""') + '"' : k.t === 'err' ? k.v : (k.t === 'ref' || k.t === 'aref') ? ref(k) : k.t === ',' ? (mode === 'en' ? ',' : ';') : k.t).join('');
  }
  /** teks pengguna (alamat, tanpa '=') → bentuk simpan (ID) */
  function toInternal(text, ids) {
    return ser(lex(text, 'id'), (k) => {
      if (k.t === 'ref') return '{' + k.id + ':' + k.col + '}';
      const ci = LET.indexOf(k.col), id = ids[k.row - 1];
      return ci < 0 || !id ? '{#REF:' + (ci < 0 ? '#' : k.col) + '}' : '{' + id + ':' + k.col + '}';
    }, 'id');
  }
  /** bentuk simpan → alamat yang ditampilkan (B5, SUM(E2:E9)) */
  function toAddress(f, idx) {
    return ser(lex(f, 'id'), (k) => { if (k.t === 'aref') return k.col + k.row; const n = idx.get(k.id); return n == null ? '#REF!' : k.col + (n + 1); }, 'id');
  }
  /** bentuk simpan → rumus Excel (pemisah koma, titik desimal) */
  function toExcel(f, idx, colMap, rowOf) {
    const toks = lex(f, 'id'); let bad = false;
    const s = ser(toks, (k) => { const n = idx.get(k.id); if (n == null || !colMap[k.col]) { bad = true; return '#REF!'; } return colMap[k.col] + rowOf(n); }, 'en');
    return bad ? null : s;
  }
  /** rumus Excel (internal, en) → bentuk simpan; refMap(colLetter,row) → {id,col} atau null */
  function fromExcel(f, refMap) {
    const toks = lex(String(f).replace(/^=/, ''), 'en'); let ok = true;
    const s = ser(toks, (k) => { if (k.t === 'ref') { ok = false; return ''; } const m = refMap(k.col, k.row); if (!m) { ok = false; return ''; } return '{' + m.id + ':' + m.col + '}'; }, 'id');
    if (toks.some((k) => k.t === 'err' || (k.t === 'fn' && !FN[k.v]))) ok = false;
    return ok ? s : null;
  }

  /* ---------- fungsi ---------- */
  const flat = (a) => a.flat(Infinity).filter((x) => typeof x === 'number');
  const num1 = (x) => { if (Array.isArray(x)) E('#VALUE!'); if (typeof x !== 'number' || Number.isNaN(x)) E('#VALUE!'); return x; };
  const rnd = (v, d, f) => { const k = Math.pow(10, d || 0); return f(v * k * (1 + Math.sign(v) * 1e-12)) / k; };
  const FN = {
    SUM: (...a) => flat(a).reduce((s, x) => s + x, 0),
    PRODUCT: (...a) => flat(a).reduce((s, x) => s * x, 1),
    AVERAGE: (...a) => { const v = flat(a); if (!v.length) E('#DIV/0!'); return v.reduce((s, x) => s + x, 0) / v.length; },
    MIN: (...a) => { const v = flat(a); return v.length ? Math.min(...v) : 0; },
    MAX: (...a) => { const v = flat(a); return v.length ? Math.max(...v) : 0; },
    COUNT: (...a) => flat(a).length,
    ROUND: (v, d = 0) => { v = num1(v); d = num1(d); return d >= 0 ? rnd(v, d, (x) => Math.sign(x) * Math.round(Math.abs(x))) : Math.round(v / Math.pow(10, -d)) * Math.pow(10, -d); },
    ROUNDUP: (v, d = 0) => { v = num1(v); d = num1(d); const k = Math.pow(10, d); return Math.sign(v) * Math.ceil(Math.abs(v) * k - 1e-9) / k; },
    ROUNDDOWN: (v, d = 0) => { v = num1(v); d = num1(d); const k = Math.pow(10, d); return Math.sign(v) * Math.floor(Math.abs(v) * k + 1e-9) / k; },
    CEILING: (v, s = 1) => { v = num1(v); s = num1(s); return s ? Math.ceil(v / s - 1e-9) * s : 0; },
    FLOOR: (v, s = 1) => { v = num1(v); s = num1(s); return s ? Math.floor(v / s + 1e-9) * s : 0; },
    MROUND: (v, s) => { v = num1(v); s = num1(s); return s ? Math.round(v / s) * s : 0; },
    INT: (v) => Math.floor(num1(v)), ABS: (v) => Math.abs(num1(v)),
    SQRT: (v) => { v = num1(v); if (v < 0) E('#NUM!'); return Math.sqrt(v); },
    POWER: (a, b) => Math.pow(num1(a), num1(b)),
    MOD: (a, b) => { a = num1(a); b = num1(b); if (!b) E('#DIV/0!'); return a - b * Math.floor(a / b); },
    IF: (c, a = 1, b = 0) => (num1(c) ? a : b),
    AND: (...a) => (flat(a).every(Boolean) ? 1 : 0), OR: (...a) => (flat(a).some(Boolean) ? 1 : 0),
    PI: () => Math.PI,
  };

  /* ---------- parser + evaluasi ---------- */
  function evaluate(f, ctx) {
    const toks = lex(f, 'id'); let p = 0;
    const peek = () => toks[p], take = (t) => { const k = toks[p]; if (!k || (t && k.t !== t)) E('#VALUE!'); p++; return k; };
    function expr() { return cmp(); }
    function cmp() { let a = add(); for (;;) { const k = peek(); if (!k || !['=', '<>', '<', '>', '<=', '>='].includes(k.t)) return a; p++; const b = add(); a = num1(a); const c = num1(b); a = { '=': a === c, '<>': a !== c, '<': a < c, '>': a > c, '<=': a <= c, '>=': a >= c }[k.t] ? 1 : 0; } }
    function add() { let a = mul(); for (;;) { const k = peek(); if (!k || (k.t !== '+' && k.t !== '-')) return a; p++; const b = mul(); a = k.t === '+' ? num1(a) + num1(b) : num1(a) - num1(b); } }
    function mul() { let a = pw(); for (;;) { const k = peek(); if (!k || (k.t !== '*' && k.t !== '/')) return a; p++; const b = pw(); if (k.t === '*') a = num1(a) * num1(b); else { if (!num1(b)) E('#DIV/0!'); a = num1(a) / b; } } }
    function pw() { let a = un(); while (peek() && peek().t === '^') { p++; a = Math.pow(num1(a), num1(un())); } return a; }
    function un() { const k = peek(); if (k && (k.t === '-' || k.t === '+')) { p++; const v = un(); return k.t === '-' ? -num1(v) : num1(v); } return post(); }
    function post() { let v = prim(); while (peek() && peek().t === '%') { p++; v = num1(v) / 100; } return v; }
    function prim() {
      const k = take();
      if (k.t === 'num') return k.v;
      if (k.t === 'err') E(k.v.replace(/^#REF$/, '#REF!'));
      if (k.t === 'str') E('#VALUE!');
      if (k.t === '(') { const v = expr(); take(')'); return v; }
      if (k.t === 'fn') { const fn = FN[k.v]; if (!fn) E('#NAME?'); const args = []; if (peek() && peek().t === ')') p++; else { for (;;) { args.push(expr()); const n = take(); if (n.t === ')') break; if (n.t !== ',') E('#VALUE!'); } } return fn(...args); }
      if (k.t === 'ref') { if (peek() && peek().t === ':') { p++; const b = take('ref'); return ctx.range(k, b); } return ctx.cell(k.id, k.col); }
      if (k.t === 'aref') E('#REF!');
      return E('#VALUE!');
    }
    if (!toks.length) return 0;
    const v = expr(); if (p < toks.length) E('#VALUE!');
    if (Array.isArray(v)) E('#VALUE!');
    if (typeof v !== 'number' || !Number.isFinite(v)) E('#NUM!');
    return v;
  }

  /** hitung semua rumus RAB; mengisi it.qty / it.price dan it.qtyErr / it.priceErr. Mengubah r (salinan) & mengembalikannya. */
  function evalRab(r) {
    const items = r.items || []; if (!items.some((it) => it.qtyF || it.priceF)) return r;
    const idx = new Map(items.map((it, i) => [it.id, i])), memo = new Map(), stack = new Set();
    const val = (it, key) => {
      const fk = key === 'qty' ? 'qtyF' : 'priceF', mk = it.id + ':' + key;
      if (!it[fk]) return Number(it[key]) || 0;
      if (memo.has(mk)) { const m = memo.get(mk); if (m instanceof FErr) throw m; return m; }
      if (stack.has(mk)) E('#CIRC!');
      stack.add(mk);
      try { const v = evaluate(it[fk], ctx); memo.set(mk, v); return v; } catch (e) { const er = e instanceof FErr ? e : new FErr('#VALUE!'); memo.set(mk, er); throw er; } finally { stack.delete(mk); }
    };
    const cell = (id, col) => {
      const i = idx.get(id); if (i == null) E('#REF!'); const it = items[i];
      if (col === 'B') return val(it, 'qty'); if (col === 'D') return val(it, 'price'); if (col === 'E') return val(it, 'qty') * val(it, 'price');
      const raw = it[COLS[LET.indexOf(col)]]; const n = Number(String(raw == null ? '' : raw).replace(',', '.'));
      if (raw === '' || raw == null) return 0; if (Number.isFinite(n)) return n; return E('#VALUE!');
    };
    const ctx = { cell, range(a, b) { const i0 = idx.get(a.id), i1 = idx.get(b.id); if (i0 == null || i1 == null || a.col !== b.col) E('#REF!'); const out = []; for (let i = Math.min(i0, i1); i <= Math.max(i0, i1); i++) { try { out.push(cell(items[i].id, a.col)); } catch (e) { if (e instanceof FErr && e.code === '#VALUE!') continue; throw e; } } return out; } };
    items.forEach((it) => {
      ['qty', 'price'].forEach((key) => {
        const fk = key + 'F', ek = key + 'Err'; if (!it[fk]) { delete it[ek]; return; }
        try { const v = val(it, key); it[key] = key === 'qty' ? Math.round(v * 10000) / 10000 : Math.round(v * 100) / 100; delete it[ek]; }
        catch (e) { it[key] = 0; it[ek] = e instanceof FErr ? e.code : '#VALUE!'; }
      });
      if (it.qtyF) it.qtyExpr = '';
    });
    return r;
  }
  const isFormula = (s) => /^\s*=/.test(String(s || ''));
  window.RabF = { LET, COLS, toInternal, toAddress, toExcel, fromExcel, evalRab, evaluate, isFormula, FErr, FN };
})();
