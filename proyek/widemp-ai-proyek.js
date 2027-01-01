/* Widemp Proyek — AI Triple-Output (Site Visit/Laporan), Impor Brief WA Pipeline, & Hub Konten Marketing (Rp 0/bulan) */
(function (root) {
  'use strict';

  const AI = () => root.WidempAI;
  const W = () => root.WP;

  const PILLARS = [
    'Video Lapangan / MK',
    'Carousel Desain & Bisnis',
    'Showcase / Before-After',
  ];
  const CSTATUS = ['Ide', 'Siap Batching', 'Dijadwalkan', 'Tayang'];
  const SERVICES = ['Desain arsitektur', 'Desain interior', 'Desain + pengawasan', 'Pengawasan', 'Build / interior', 'Produksi furnitur', 'Renovasi', 'Lainnya'];

  function bioUrl() {
    const base = location.href.split(/[?#]/)[0].replace(/\/proyek\/[^/]*$/, '/');
    return base + 'bio/';
  }

  function konsultasiUrl() {
    const base = location.href.split(/[?#]/)[0].replace(/\/proyek\/[^/]*$/, '/');
    return base + 'konsultasi/';
  }

  function quickRepliesList() {
    const kUrl = konsultasiUrl();
    const bUrl = bioUrl();
    return [
      {
        cmd: '/brief',
        title: 'Balasan Pertama & Pra-Kualifikasi',
        desc: 'Kirim saat calon klien baru chat tanya harga atau konsultasi.',
        text: 'Halo Kak, terima kasih sudah menghubungi *Widemp Atelier* (Arsitektur, Interior, Design & Build, dan Manajemen Konstruksi).\n\nSupaya kami bisa beri gambaran awal & estimasi yang tepat, silakan isi form brief singkat (±1 menit) di link ini:\n' + kUrl + '\n\nAtau balas langsung 6 info ini ya Kak:\n1. Jenis bangunan (Rumah / Interior / Kafe / Kantor / Ruko)\n2. Lokasi proyek\n3. Perkiraan luas (m²)\n4. Layanan (Desain / Design & Build / Interior / Pengawasan MK)\n5. Rencana mulai\n6. Kisaran budget\n\nTerima kasih!',
      },
      {
        cmd: '/opsi-mk',
        title: 'Opsi Pengawasan / MK (Penyelamat Leads)',
        desc: 'Kirim saat klien sudah punya tukang sendiri atau budget bangun ketat.',
        text: 'Sangat paham Kak, tidak masalah jika pembangunan dikerjakan tukang/pemborong pilihan Kakak sendiri.\n\nAgar hasil tetap rapi sesuai gambar, material tidak meleset, dan biaya tidak membengkak, di *Widemp Atelier* tersedia opsi *Jasa Pengawasan / Manajemen Konstruksi (MK)* (paket bulanan atau *per kunjungan*):\n• Cek kesesuaian pekerjaan tukang dengan gambar kerja & RAB\n• Cek mutu material & titik rawan (struktur, waterproofing, MEP, finishing)\n• Laporan progres tertulis & foto setiap kunjungan\n\nMau saya kirimkan gambaran skemanya Kak?',
      },
      {
        cmd: '/tagih',
        title: 'Pengingat Termin / Invoice Sopan',
        desc: 'Untuk follow-up pembayaran termin atau invoice yang jatuh tempo.',
        text: 'Selamat pagi/siang Pak/Bu [Nama], semoga sehat selalu.\n\nIzin mengingatkan terkait pembayaran *[Termin X / Invoice INV/WA/...]* untuk proyek *[Nama Proyek]* sebesar *Rp [Nominal]* (jatuh tempo [Tanggal]).\n\nPembayaran dapat ditransfer ke:\nBank Central Asia (BCA) · No. Rek: *4020336167*\na.n. Imandika Rinaldy Pasha\n\nMohon berkenan kirim bukti transfer jika sudah dilakukan agar segera kami terbitkan kwitansinya. Terima kasih banyak!',
      },
      {
        cmd: '/bio',
        title: 'Kirim Link Bio & Layanan Lengkap',
        desc: 'Bagikan halaman ringkas layanan & konsultasi Widemp Atelier.',
        text: 'Halo Kak, info layanan lengkap & form konsultasi *Widemp Atelier* (Rumah Tinggal, Interior, Kafe/Kantor/Ruko, & Opsi Pengawasan MK) bisa langsung diakses lewat link ini ya:\n' + bUrl,
      },
    ];
  }

  function scrubClient(text, p) {
    let out = String(text || '');
    if (p && p.client) {
      const c = p.client.trim();
      if (c.length >= 3) out = out.replace(new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), 'klien');
    }
    return out;
  }

  /* ========================================================================
   * 1. PIPELINE: Impor Brief WA (/konsultasi/ WLEAD1 atau chat bebas) + Opsi MK
   * ======================================================================== */
  function openOpsiMkWa(lead) {
    if (!lead) return;
    const nm = String(lead.name || 'Kak').replace(/^(rumah|proyek|kafe|ruko|kantor|interior)\s*[–-]\s*/i, '');
    const text = [
      'Halo ' + nm + ', sangat paham — tidak masalah sama sekali jika pembangunan ingin dikerjakan oleh tukang/pemborong pilihan sendiri.',
      '',
      'Justru agar desain tetap terbangun rapi sesuai gambar, spesifikasi material tidak meleset, dan biaya tidak membengkak di tengah jalan, di *Widemp Atelier* kami menyediakan opsi *Jasa Pengawasan / Manajemen Konstruksi (MK)* — bisa paket bulanan atau *Pengawasan per Kunjungan*.',
      '',
      'Tugas kami mewakili di lapangan:',
      '• Cek kesesuaian pekerjaan tukang dengan gambar kerja & RAB,',
      '• Cek kualitas material & titik rawan (struktur, waterproofing, MEP, finishing),',
      '• Laporan progres tertulis & dokumentasi setiap kunjungan.',
      '',
      'Kalau berkenan, kita bisa mulai dari Desain dulu lalu lanjut opsi Pengawasan berkala. Mau saya kirimkan gambaran skemanya?',
    ].join('\n');
    window.open(AI().waUrl(lead.phone || '', text), '_blank', 'noopener');
  }

  function heuristicParseLead(raw) {
    const s = String(raw || '');
    const pick = (rx) => { const m = s.match(rx); return m ? m[1].trim() : ''; };
    const name = pick(/(?:nama|klien)\s*[:=-]\s*([^\n]+)/i) || 'Calon Klien Baru';
    const btype = pick(/(?:jenis\s*bangunan|tipe)\s*[:=-]\s*([^\n]+)/i);
    const phoneM = s.match(/(?:\+?62|0)8[\d\s-]{7,13}/);
    const location = pick(/lokasi(?:\s*proyek)?\s*[:=-]\s*([^\n]+)/i);
    const svcRaw = pick(/layanan\s*[:=-]\s*([^\n]+)/i);
    const srcRaw = pick(/(?:info\s*dari|sumber)\s*[:=-]\s*([^\n]+)/i);
    let service = 'Build / interior';
    if (/pengawasan|mk\b/i.test(svcRaw || s)) service = /desain/i.test(svcRaw || s) ? 'Desain + pengawasan' : 'Pengawasan';
    else if (/interior/i.test(svcRaw || btype)) service = /produksi|furnitur/i.test(svcRaw || s) ? 'Produksi furnitur' : 'Desain interior';
    else if (/desain/i.test(svcRaw)) service = 'Desain arsitektur';
    else if (/renov/i.test(svcRaw)) service = 'Renovasi';

    let value = 0;
    const bM = s.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|m|miliar)\b/i);
    if (bM) {
      const n = parseFloat(bM[1].replace(',', '.')) || 0;
      value = /m/i.test(bM[2]) ? Math.round(n * 1e9) : Math.round(n * 1e6);
    }
    const source = /tiktok|ig|instagram/i.test(srcRaw || s) ? 'Instagram' : /relasi|teman|rekomen/i.test(srcRaw || s) ? 'Relasi / rekomendasi' : /web|google/i.test(srcRaw || s) ? 'Website' : 'WhatsApp';
    return {
      name: btype && !name.toLowerCase().includes(btype.toLowerCase()) ? btype + ' – ' + name : name,
      phone: phoneM ? phoneM[0].replace(/[\s-]/g, '') : '',
      location,
      service,
      value,
      source,
      note: s.replace(/Ref Brief:\s*WLEAD1:[A-Za-z0-9_-]+/g, '').trim(),
    };
  }

  function openLeadImport() {
    const wp = W(), ai = AI();
    const ov = wp.openModal(`
      <h3>📥 Impor Brief WA ke Pipeline</h3>
      <p class="small mut" style="margin:0 0 8px">Tempel pesan WhatsApp dari Form Konsultasi (mengandung <code>WLEAD1:...</code>) atau chat calon klien biasa. Data akan dibaca otomatis untuk dimasukkan ke Pipeline.</p>
      <textarea id="liRaw" rows="6" placeholder="Tempel pesan WA dari calon klien di sini…"></textarea>
      <div class="mact" style="margin-top:8px">
        <button type="button" class="btn pri" id="liParse">⚡ Baca Otomatis</button>
        ${ai.hasKey() ? '<button type="button" class="btn" id="liAi">✨ Ekstrak dengan Gemini AI</button>' : ''}
        <span class="sp"></span>
        <button type="button" class="btn ghost" data-close>Tutup</button>
      </div>
      <div id="liStat" class="small" style="margin-top:8px"></div>
      <div id="liForm"></div>
    `, true);

    function showLeadPreview(d) {
      const box = ov.querySelector('#liForm');
      const svc = SERVICES.includes(d.service) ? d.service : 'Build / interior';
      box.innerHTML = `
        <hr style="border:0;border-top:1px solid var(--line);margin:12px 0">
        <div class="row">
          <label>Nama calon klien / proyek<input id="lpName" value="${wp.esc(d.name || '')}"></label>
          <label>No. WhatsApp<input id="lpPhone" type="tel" value="${wp.esc(d.phone || '')}"></label>
        </div>
        <div class="row">
          <label>Lokasi<input id="lpLoc" value="${wp.esc(d.location || '')}"></label>
          <label>Kebutuhan<select id="lpSvc">${SERVICES.map((s) => '<option' + (s === svc ? ' selected' : '') + '>' + wp.esc(s) + '</option>').join('')}</select></label>
        </div>
        <div class="row">
          <label>Perkiraan nilai (Rp)<input id="lpVal" type="number" value="${wp.esc(d.value || '')}"></label>
          <label>Follow-up berikutnya<input id="lpFol" type="date" value="${wp.addD(wp.today(), 2)}"></label>
        </div>
        <label>Sumber<select id="lpSrc">${['Instagram', 'WhatsApp', 'Relasi / rekomendasi', 'Website', 'Klien lama', 'Lainnya'].map((s) => '<option' + (s === (d.source || 'WhatsApp') ? ' selected' : '') + '>' + s + '</option>').join('')}</select></label>
        <label>Catatan brief<textarea id="lpNote" rows="4">${wp.esc(d.note || '')}</textarea></label>
        <div class="mact" style="margin-top:10px">
          <span class="sp"></span>
          <button type="button" class="btn pri" id="lpSave">✓ Simpan ke Pipeline</button>
        </div>`;
      box.querySelector('#lpSave').onclick = () => {
        const name = box.querySelector('#lpName').value.trim();
        if (!name) return wp.toast('Nama calon klien wajib diisi');
        const S = wp.getS();
        S.leads = S.leads || [];
        S.leads.push({
          id: wp.uid(),
          created: wp.today(),
          stage: 'Prospek',
          name,
          phone: box.querySelector('#lpPhone').value.trim(),
          location: box.querySelector('#lpLoc').value.trim(),
          service: box.querySelector('#lpSvc').value,
          value: Number(box.querySelector('#lpVal').value) || 0,
          follow: box.querySelector('#lpFol').value || wp.addD(wp.today(), 2),
          source: box.querySelector('#lpSrc').value,
          note: box.querySelector('#lpNote').value.trim(),
        });
        ov.remove();
        wp.save('✓ Calon klien ditambahkan ke Pipeline');
      };
    }

    ov.querySelector('#liParse').onclick = () => {
      const raw = ov.querySelector('#liRaw').value.trim();
      const st = ov.querySelector('#liStat');
      if (!raw) return wp.toast('Tempel teks brief atau chat WA dulu');
      const decoded = ai.decodeLead(raw);
      if (decoded) {
        st.innerHTML = '<span style="color:var(--ok,#2f6b48)">✓ Kode brief form konsultasi terdeteksi (100% akurat). Periksa lalu klik Simpan.</span>';
        showLeadPreview(decoded);
      } else {
        st.textContent = '✓ Diekstrak dari teks chat (mode cepat). Silakan lengkapi bila perlu lalu klik Simpan.';
        showLeadPreview(heuristicParseLead(raw));
      }
    };

    const aiBtn = ov.querySelector('#liAi');
    if (aiBtn) aiBtn.onclick = async () => {
      const raw = ov.querySelector('#liRaw').value.trim();
      const st = ov.querySelector('#liStat');
      if (!raw) return wp.toast('Tempel chat WA dulu');
      const decoded = ai.decodeLead(raw);
      if (decoded) { st.textContent = '✓ Kode brief terdeteksi langsung.'; return showLeadPreview(decoded); }
      aiBtn.disabled = true; aiBtn.textContent = 'Memproses…';
      st.textContent = 'Membaca chat dengan Gemini AI…';
      try {
        const prompt = [
          'Ekstrak data calon klien dari chat WhatsApp berikut ke JSON untuk Pipeline Widemp Atelier.',
          'Pilih service dari daftar ini: ' + JSON.stringify(SERVICES),
          'Kembalikan HANYA JSON objek: {"name":"Jenis - Nama Klien","phone":"08...","location":"kota","service":"...","value":200000000,"source":"Instagram|WhatsApp|Relasi / rekomendasi|Website|Lainnya","note":"ringkasan kebutuhan, luas, budget, target mulai"}',
          'Chat:\n"""\n' + raw + '\n"""',
        ].join('\n');
        const res = await ai.callGemini({ prompt, json: true });
        st.innerHTML = '<span style="color:var(--ok,#2f6b48)">✓ Berhasil diekstrak Gemini AI.</span>';
        showLeadPreview(res);
      } catch (err) {
        st.innerHTML = '<span style="color:var(--bad,#b3392f)">⚠ ' + wp.esc(err.message) + '</span>';
      } finally {
        aiBtn.disabled = false; aiBtn.textContent = '✨ Ekstrak dengan Gemini AI';
      }
    };
  }

  /* ========================================================================
   * 2. AI TRIPLE OUTPUT: 1 Voice Note / Catatan → Widemp Proyek + WA Klien + Konten
   * ======================================================================== */
  function buildFieldPrompt(raw, p, mode) {
    return [
      'Bertindaklah sebagai asisten proyek arsitektur, interior, dan manajemen konstruksi (MK) untuk Widemp Atelier.',
      'Proyek: ' + (p ? p.name : '-') + ' | Lokasi: ' + (p && p.location ? p.location : '-') + ' | Klien: ' + (p && p.client ? p.client : '-'),
      'Target input: ' + (mode === 'visit' ? 'Site Visit / Kunjungan Pengawasan' : 'Laporan Harian Lapangan'),
      '',
      'Dari catatan/transkrip lapangan di bawah ini, kembalikan HANYA JSON objek dengan struktur persis berikut:',
      '{',
      '  "work": "ringkasan progres pekerjaan hari ini (rapi, poin singkat)",',
      '  "prog": 60,',
      '  "workers": 4,',
      '  "material": "material masuk / dibutuhkan (atau kosong)",',
      '  "finds": ["temuan QC 1", "temuan QC 2"],',
      '  "issues": "kendala lapangan / revisi scope change klien (tandai [SCOPE CHANGE] bila di luar RAB)",',
      '  "instr": "instruksi atau tindak lanjut ke mandor/pelaksana",',
      '  "waClient": "pesan update WhatsApp sopan, profesional, transparan maks 140 kata untuk dikirim ke klien hari ini",',
      '  "content": {',
      '    "pillar": "Video Lapangan / MK",',
      '    "title": "judul ide konten singkat (TANPA nama klien/alamat)",',
      '    "hook": "kalimat hook 3 detik pertama maks 15 kata",',
      '    "points": "3 poin edukasi singkat untuk voiceover 35 detik",',
      '    "visual": "saran klip visual untuk CapCut"',
      '  }',
      '}',
      '',
      'Catatan/transkrip mentah:',
      '"""',
      raw,
      '"""',
    ].join('\n');
  }

  function heuristicFieldOutput(raw, p) {
    const clean = String(raw || '').trim();
    const progM = clean.match(/(\d{1,3})\s*(?:%|persen)/i);
    const wrkM = clean.match(/(\d{1,2})\s*(?:orang|tukang|pekerja|tenaga)/i);
    const sents = clean.split(/(?:\.\s+|\n+)/).map((s) => s.trim()).filter(Boolean);
    const finds = sents.filter((s) => /belum|retak|bocor|rembes|salah|bongkar|tahan|datar|perbaiki|kurang|masalah|kendala/i.test(s));
    const scope = sents.filter((s) => /tambah|revisi|di luar rab|minta|ubah/i.test(s));
    const instr = sents.filter((s) => /minta|pastikan|besok|harus|wajib|kirim|tes/i.test(s));
    const safeTitle = 'Catatan Lapangan & QC: ' + (p ? p.name.replace(/pak\s+\w+|bu\s+\w+|ibu\s+\w+/gi, '').trim() || 'Proyek Berjalan' : 'Proyek');
    const waClient = [
      'Selamat sore ' + ((p && p.client) || 'Bapak/Ibu') + ', izin menyampaikan update singkat proyek *' + (p ? p.name : '') + '* hari ini:',
      '',
      '• Progres: ' + (sents[0] || clean.slice(0, 140)),
      finds.length ? '• Pengecekan Kualitas (QC): ' + finds[0] : '',
      scope.length ? '• Catatan Tambahan / Revisi: ' + scope[0] + ' (akan kami hitung estimasinya untuk konfirmasi sebelum dikerjakan).' : '',
      '',
      'Terima kasih banyak. Jika ada pertanyaan silakan kabari saya.',
    ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');

    return {
      work: sents.slice(0, 2).join('\n'),
      prog: progM ? Math.min(100, Number(progM[1])) : '',
      workers: wrkM ? Number(wrkM[1]) : '',
      material: '',
      finds,
      issues: scope.concat(finds.slice(0, 1)).join('\n'),
      instr: instr.join('\n'),
      waClient,
      content: {
        pillar: 'Video Lapangan / MK',
        title: safeTitle,
        hook: 'Pas site visit hari ini, kami langsung cek detail penting ini sebelum terlambat!',
        points: scrubClient(finds.length ? finds.join('\n') : clean.slice(0, 260), p),
        visual: 'Klip 3–5 detik detail area lapangan + teks 3 poin edukasi di CapCut.',
      },
    };
  }

  function openAiFieldNote(defaultMode, defaultPid) {
    const wp = W(), ai = AI(), S = wp.getS();
    const projs = S.projects.filter((p) => (p.status || 'Berjalan') !== 'Selesai');
    const allProjs = projs.length ? projs : S.projects;
    if (!allProjs.length) return wp.toast('Buat proyek dulu sebelum mencatat laporan');
    const pid0 = defaultPid || (wp.P() && wp.P().id) || allProjs[0].id;
    const mode0 = defaultMode || 'visit';

    const ov = wp.openModal(`
      <h3>✨ Catat Cepat Lapangan (1 Input → 3 Output)</h3>
      <p class="small mut" style="margin:0 0 8px">Rekam suara atau tempel catatan acak habis Site Visit / rapat. Sekali proses langsung jadi: <b>(1) Data Widemp Proyek</b>, <b>(2) Update WA Klien</b>, dan <b>(3) Bahan Konten Marketing</b>.</p>
      <div class="row">
        <label>Proyek<select id="afProj">${allProjs.map((p) => '<option value="' + p.id + '"' + (p.id === pid0 ? ' selected' : '') + '>' + wp.esc(p.name) + '</option>').join('')}</select></label>
        <label>Simpan ke<select id="afMode"><option value="visit"${mode0 === 'visit' ? ' selected' : ''}>Site Visit / Kunjungan Pengawasan</option><option value="lapangan"${mode0 === 'lapangan' ? ' selected' : ''}>Laporan Harian Lapangan</option></select></label>
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin:6px 0 4px">
        <label style="margin:0;flex:1">Catatan mentah / hasil rekam suara</label>
        <button type="button" class="btn sm" id="afMic">🎙️ Rekam Suara</button>
      </div>
      <textarea id="afRaw" rows="5" placeholder="Ceritakan santai: progres yang selesai, temuan QC di lapangan, revisi/permintaan tambahan klien, material yang perlu dikirim besok…"></textarea>
      <div class="mact" style="margin-top:8px">
        ${ai.hasKey() ? '<button type="button" class="btn pri" id="afAi">✨ Proses 3 Output (Gemini AI)</button>' : ''}
        <button type="button" class="btn ${ai.hasKey() ? '' : 'pri'}" id="afFast">⚡ Olah Cepat (Offline / Tempel JSON)</button>
        <button type="button" class="btn sm" id="afCopyP">📋 Salin Prompt 2</button>
        <span class="sp"></span>
        <button type="button" class="btn ghost" data-close>Tutup</button>
      </div>
      <div id="afStat" class="small" style="margin-top:8px"></div>
      <div id="afOut"></div>
    `, true);

    const rawEl = ov.querySelector('#afRaw');
    const micBtn = ov.querySelector('#afMic');
    const dict = ai.createDictation({
      onText: (t) => { rawEl.value = (rawEl.value ? rawEl.value + ' ' : '') + t; },
      onState: (on) => { micBtn.textContent = on ? '⏹ Stop Rekam…' : '🎙️ Rekam Suara'; micBtn.classList.toggle('pri', on); },
      onError: (e) => wp.toast('Mikrofon: ' + e),
    });
    if (!dict) { micBtn.disabled = true; micBtn.title = 'Browser tidak mendukung dikte suara; gunakan tombol mikrofon di keyboard HP'; }
    else micBtn.onclick = () => dict.toggle();
    ov.addEventListener('click', (e) => { if (e.target.hasAttribute('data-close') && dict) dict.stop(); });

    const curP = () => wp.proj(ov.querySelector('#afProj').value);
    const curMode = () => ov.querySelector('#afMode').value;

    function renderResult(res) {
      const p = curP(), mode = curMode();
      const box = ov.querySelector('#afOut');
      const findsTxt = Array.isArray(res.finds) ? res.finds.join('\n') : String(res.finds || '');
      const cnt = res.content || {};
      box.innerHTML = `
        <hr style="border:0;border-top:1px solid var(--line);margin:12px 0">
        <h4 style="margin:0 0 6px">1️⃣ Output ke ${mode === 'visit' ? 'Site Visit' : 'Laporan Harian'} (${wp.esc(p.name)})</h4>
        <div class="row">
          <label>Progres (%)<input id="aoProg" type="number" min="0" max="100" value="${wp.esc(res.prog ?? '')}"></label>
          <label>Tenaga kerja<input id="aoWrk" type="number" min="0" value="${wp.esc(res.workers ?? '')}"></label>
        </div>
        <label>Pekerjaan berlangsung<textarea id="aoWork" rows="2">${wp.esc(res.work || '')}</textarea></label>
        <label>Temuan QC (satu per baris)<textarea id="aoFinds" rows="2">${wp.esc(findsTxt)}</textarea></label>
        <div class="row">
          <label>Kendala / Scope Change<textarea id="aoIssues" rows="2">${wp.esc(res.issues || '')}</textarea></label>
          <label>Instruksi / Material<textarea id="aoInstr" rows="2">${wp.esc([res.instr, res.material ? 'Material: ' + res.material : ''].filter(Boolean).join('\n'))}</textarea></label>
        </div>
        <div class="mact" style="margin:6px 0 14px"><button type="button" class="btn pri" id="aoSaveProy">💾 Simpan ke ${mode === 'visit' ? 'Site Visit' : 'Laporan Lapangan'}</button></div>

        <h4 style="margin:0 0 6px">2️⃣ Output Update WhatsApp Klien</h4>
        <textarea id="aoWa" rows="5">${wp.esc(res.waClient || '')}</textarea>
        <div class="mact" style="margin:6px 0 14px">
          <button type="button" class="btn pri" id="aoSendWa">💬 Kirim WA Klien</button>
          <button type="button" class="btn sm" id="aoCopyWa">Salin WA</button>
        </div>

        <h4 style="margin:0 0 6px">3️⃣ Output Bahan Konten Marketing (Privasi Klien Aman)</h4>
        <div class="row">
          <label>Pilar<select id="aoPil">${PILLARS.map((x) => '<option' + (x === cnt.pillar ? ' selected' : '') + '>' + x + '</option>').join('')}</select></label>
          <label>Judul ide<input id="aoCTitle" value="${wp.esc(cnt.title || '')}"></label>
        </div>
        <label>Hook 3 detik pertama<input id="aoCHook" value="${wp.esc(cnt.hook || '')}"></label>
        <label>Poin isi &amp; saran visual<textarea id="aoCPts" rows="3">${wp.esc([cnt.points, cnt.visual ? 'Visual: ' + cnt.visual : ''].filter(Boolean).join('\n'))}</textarea></label>
        <div class="mact" style="margin-top:6px"><button type="button" class="btn pri" id="aoSaveCnt">🎬 Simpan ke Bank Konten</button></div>
      `;

      box.querySelector('#aoSaveProy').onclick = () => {
        const work = box.querySelector('#aoWork').value.trim();
        const prog = box.querySelector('#aoProg').value;
        const workers = box.querySelector('#aoWrk').value;
        const finds = box.querySelector('#aoFinds').value.split('\n').map((s) => s.trim()).filter(Boolean);
        const issues = box.querySelector('#aoIssues').value.trim();
        const instr = box.querySelector('#aoInstr').value.trim();
        const S = wp.getS();
        if (mode === 'visit') {
          const prev = S.visits.filter((x) => x.pid === p.id).sort((a, b) => (b.no || 0) - (a.no || 0))[0];
          const pl = wp.vPlan(p);
          const now = new Date();
          const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
          const v = {
            id: wp.uid(), pid: p.id, no: (prev ? prev.no : 0) + 1, date: wp.today(),
            tin: hhmm, tout: '', weather: 'Cerah', workers, mandor: prev ? prev.mandor || '' : '',
            stages: prev ? (prev.stages || []).slice() : ['Umum & K3'], check: [],
            work: [work, issues ? 'Catatan/Scope: ' + issues : ''].filter(Boolean).join('\n'),
            prog, finds: finds.map((t) => ({ t })), instr, next: wp.addD(wp.today(), 7),
            photos: [], follow: [], status: 'draft', billable: !!(pl.count || pl.rate), by: wp.me(), at: Date.now(),
          };
          S.visits.push(v);
          finds.forEach((ft) => {
            S.defects.push({ id: wp.uid(), pid: p.id, title: ft, loc: '', cat: 'Mutu pekerjaan', sev: 'Sedang', pic: '', date: wp.today(), due: wp.addD(wp.today(), 7), note: instr, status: 'Terbuka', before: [], after: [], visitId: v.id, by: wp.me() });
          });
          wp.save('✓ Draf Site Visit #' + v.no + ' tersimpan (' + finds.length + ' temuan masuk Pengawasan)');
        } else {
          const rr = {
            id: wp.uid(), pid: p.id, date: wp.today(), weather: 'Cerah', workers, workersDetail: '',
            prog, work, material: '', issues: [issues].concat(finds).filter(Boolean).join('\n'),
            by: wp.me(), photos: [],
          };
          S.reports.push(rr);
          const cf = wp.curPhase(p);
          if (cf && prog !== '' && +prog > 0) { cf.progress = Math.min(100, +prog); p.progAt = Date.now(); }
          rr.total = wp.progOf(p);
          wp.save('✓ Laporan Harian tersimpan');
        }
        const b = box.querySelector('#aoSaveProy');
        b.disabled = true; b.textContent = '✓ Tersimpan di Widemp Proyek';
      };

      box.querySelector('#aoSendWa').onclick = () => {
        const ph = (wp.vPlan(p) && wp.vPlan(p).phone) || '';
        window.open(ai.waUrl(ph, box.querySelector('#aoWa').value.trim()), '_blank', 'noopener');
      };
      box.querySelector('#aoCopyWa').onclick = () => wp.copyText(box.querySelector('#aoWa').value.trim());

      box.querySelector('#aoSaveCnt').onclick = () => {
        const S = wp.getS();
        S.contents = S.contents || [];
        S.contents.unshift({
          id: wp.uid(),
          created: wp.today(),
          pid: p.id,
          projectLabel: p.name,
          pillar: box.querySelector('#aoPil').value,
          title: box.querySelector('#aoCTitle').value.trim() || 'Ide Konten Lapangan',
          hook: box.querySelector('#aoCHook').value.trim(),
          body: box.querySelector('#aoCPts').value.trim(),
          script: '',
          status: 'Siap Batching',
          source: mode === 'visit' ? 'Site Visit' : 'Laporan Lapangan',
        });
        wp.save('✓ Bahan konten disimpan ke menu Konten & Marketing');
        const b = box.querySelector('#aoSaveCnt');
        b.disabled = true; b.textContent = '✓ Tersimpan di Bank Konten';
      };
    }

    const aiBtn = ov.querySelector('#afAi');
    if (aiBtn) aiBtn.onclick = async () => {
      const raw = rawEl.value.trim();
      const st = ov.querySelector('#afStat');
      if (!raw) return wp.toast('Isi catatan atau rekam suara dulu');
      if (dict) dict.stop();
      aiBtn.disabled = true; aiBtn.textContent = 'Memproses 3 Output…';
      st.textContent = 'Gemini AI sedang menyusun laporan, WA klien, dan ide konten…';
      try {
        const res = await ai.callGemini({ prompt: buildFieldPrompt(raw, curP(), curMode()), json: true });
        st.innerHTML = '<span style="color:var(--ok,#2f6b48)">✓ 3 Output siap! Tinjau lalu klik simpan/kirim di tiap bagian.</span>';
        renderResult(res);
      } catch (err) {
        st.innerHTML = '<span style="color:var(--bad,#b3392f)">⚠ ' + wp.esc(err.message) + '</span>';
      } finally {
        aiBtn.disabled = false; aiBtn.textContent = '✨ Proses 3 Output (Gemini AI)';
      }
    };

    ov.querySelector('#afFast').onclick = () => {
      const raw = rawEl.value.trim();
      const st = ov.querySelector('#afStat');
      if (!raw) return wp.toast('Isi catatan atau tempel JSON hasil Prompt 2 dulu');
      if (dict) dict.stop();
      try {
        const j = ai.extractJson(raw);
        if (j && (j.work || j.waClient)) {
          st.innerHTML = '<span style="color:var(--ok,#2f6b48)">✓ JSON Prompt 2 berhasil dimuat!</span>';
          return renderResult(j);
        }
      } catch (e) { /* lanjut heuristic */ }
      st.textContent = '✓ Draf cepat dibuat (mode offline). Rapikan seperlunya lalu klik simpan/kirim.';
      renderResult(heuristicFieldOutput(raw, curP()));
    };

    ov.querySelector('#afCopyP').onclick = () => {
      const raw = rawEl.value.trim() || '[TEMPEL TRANSKRIP VOICE NOTE DI SINI]';
      wp.copyText(buildFieldPrompt(raw, curP(), curMode()));
    };
  }

  /* ========================================================================
   * 3. MARKETING & KONTEN HUB (R.konten) + Harvest 1-Klik dari Proyek/Visit/Laporan
   * ======================================================================== */
  function harvestFromVisit(v) {
    const wp = W(), S = wp.getS(), p = wp.proj(v.pid);
    if (!p) return;
    const ng = (v.check || []).filter((c) => c.r === 'Perbaiki').map((c) => c.t + (c.n ? ' (' + c.n + ')' : ''));
    const fds = (v.finds || []).map((f) => f.t);
    const notes = [v.work ? 'Pekerjaan: ' + v.work : '', ng.concat(fds).length ? 'Temuan QC: ' + ng.concat(fds).join('; ') : '', v.instr ? 'Solusi/Instruksi: ' + v.instr : ''].filter(Boolean).join('\n');
    S.contents = S.contents || [];
    S.contents.unshift({
      id: wp.uid(), created: wp.today(), pid: p.id, projectLabel: p.name,
      pillar: 'Video Lapangan / MK',
      title: 'QC Lapangan #' + v.no + ' · ' + scrubClient(p.name, p),
      hook: ng.concat(fds).length ? 'Pas site visit hari ini, kami langsung cek detail ini sebelum terlambat!' : 'Update progres lapangan & standar pengawasan MK Widemp Atelier.',
      body: scrubClient(notes, p),
      script: '', status: 'Siap Batching', source: 'Site Visit #' + v.no,
    });
    wp.save('✓ Bahan dari Site Visit #' + v.no + ' masuk ke Bank Konten');
  }

  function harvestFromReport(r) {
    const wp = W(), S = wp.getS(), p = wp.proj(r.pid);
    if (!p) return;
    const notes = [r.work ? 'Progres: ' + r.work : '', r.issues ? 'Kendala & Solusi: ' + r.issues : '', r.material ? 'Material: ' + r.material : ''].filter(Boolean).join('\n');
    S.contents = S.contents || [];
    S.contents.unshift({
      id: wp.uid(), created: wp.today(), pid: p.id, projectLabel: p.name,
      pillar: 'Video Lapangan / MK',
      title: 'Progres ' + wp.fD(r.date) + ' · ' + scrubClient(p.name, p),
      hook: 'Ini cara kami memastikan pekerjaan di lapangan tetap sesuai gambar & jadwal.',
      body: scrubClient(notes, p),
      script: '', status: 'Siap Batching', source: 'Laporan ' + wp.fD(r.date),
    });
    wp.save('✓ Bahan dari Laporan Lapangan masuk ke Bank Konten');
  }

  function harvestFromProject(p) {
    const wp = W(), S = wp.getS();
    const notes = [
      p.service ? 'Layanan: ' + p.service : '',
      p.location ? 'Area: ' + p.location : '',
      p.note ? 'Ringkasan: ' + p.note : '',
    ].filter(Boolean).join('\n');
    S.contents = S.contents || [];
    S.contents.unshift({
      id: wp.uid(), created: wp.today(), pid: p.id, projectLabel: p.name,
      pillar: p.status === 'Selesai' ? 'Showcase / Before-After' : 'Carousel Desain & Bisnis',
      title: (p.status === 'Selesai' ? 'Transformasi ' : 'Bedah Desain ') + scrubClient(p.name, p),
      hook: p.status === 'Selesai' ? 'Dari ruang kosong menjadi ruang fungsional yang rapi dan nyaman.' : '3 keputusan desain penting di proyek ini biar ruang lega & biaya efisien.',
      body: scrubClient(notes, p),
      script: '', status: 'Siap Batching', source: p.status === 'Selesai' ? 'Proyek Selesai' : 'Proyek Aktif',
    });
    wp.save('✓ Bahan dari proyek masuk ke Bank Konten');
  }

  function openContentForm(c) {
    const wp = W(), S = wp.getS(), isNew = !c;
    const v = c || { pillar: PILLARS[0], status: 'Ide', created: wp.today() };
    const ov = wp.openModal(`
      <h3>${isNew ? '+ Ide Konten Baru' : 'Detail & Naskah Konten'}</h3>
      <div class="row">
        <label>Pilar Konten<select id="cfPil">${PILLARS.map((x) => '<option' + (x === v.pillar ? ' selected' : '') + '>' + x + '</option>').join('')}</select></label>
        <label>Status<select id="cfSt">${CSTATUS.map((x) => '<option' + (x === v.status ? ' selected' : '') + '>' + x + '</option>').join('')}</select></label>
      </div>
      <label>Judul Ide<input id="cfTit" value="${wp.esc(v.title || '')}" placeholder="mis. 3 Pos Biaya Renovasi Ruko Jadi Kafe"></label>
      <label>Hook 3 Detik Pertama<input id="cfHook" value="${wp.esc(v.hook || '')}" placeholder="Kalimat pembuka agar orang berhenti scroll"></label>
      <label>Bahan / Catatan Lapangan<textarea id="cfBody" rows="3">${wp.esc(v.body || '')}</textarea></label>
      <label>Naskah Jadi (Voiceover / Slide Carousel / Caption / Prompt Google Flow)<textarea id="cfScr" rows="7" placeholder="Klik tombol Generate AI di bawah atau tulis naskah akhir di sini…">${wp.esc(v.script || '')}</textarea></label>
      <div class="mact" style="margin-top:8px">
        ${AI().hasKey() ? '<button type="button" class="btn" id="cfGen">✨ Generate Naskah AI</button>' : ''}
        <button type="button" class="btn sm" id="cfCopy">📋 Salin Prompt</button>
        ${!isNew ? '<button type="button" class="btn sm danger" id="cfDel">Hapus</button>' : ''}
        <span class="sp"></span>
        <button type="button" class="btn ghost" data-close>Tutup</button>
        <button type="button" class="btn pri" id="cfSave">Simpan</button>
      </div>
    `, true);

    const buildSinglePrompt = () => {
      const pil = ov.querySelector('#cfPil').value;
      const tit = ov.querySelector('#cfTit').value.trim();
      const hk = ov.querySelector('#cfHook').value.trim();
      const bd = ov.querySelector('#cfBody').value.trim();
      const fmt = pil.includes('Carousel')
        ? 'Buatkan teks Carousel Canva 6 Slide (Slide 1 Hook, Slide 2 Masalah, Slide 3-4 Solusi Desain/Teknis, Slide 5 Dampak/Tips, Slide 6 CTA ketik KONSULTASI di WA) + Caption edukatif pemicu Save + 6 hashtag.'
        : pil.includes('Showcase')
          ? 'Buatkan 3 teks layar singkat (15-20 detik), 2 prompt bahasa Inggris untuk Google Flow (gerakan kamera lambat realistis tanpa mengubah bentuk bangunan asli), serta Caption singkat + CTA WA + 6 hashtag.'
          : 'Buatkan tabel Voiceover 35 detik (Detik | Visual Lapangan | Naskah Lisan Natural | Teks Layar), Caption IG/TikTok + CTA halus (Desain/Build/Opsi Pengawasan MK) + 6 hashtag.';
      return `Bertindaklah sebagai Creative Director Widemp Atelier (Design & Build Arsitektur, Interior, Kafe/Kantor/Ruko, & MK).\nPilar: ${pil}\nJudul: ${tit}\nHook awal: ${hk}\nBahan lapangan:\n${bd}\n\n${fmt}\nAturan: Bahasa Indonesia natural berwibawa tapi ramah, jaga privasi klien (tanpa alamat/nama klien/RAB privat).`;
    };

    const genBtn = ov.querySelector('#cfGen');
    if (genBtn) genBtn.onclick = async () => {
      genBtn.disabled = true; genBtn.textContent = 'Menyusun naskah…';
      try {
        const txt = await AI().callGemini({ prompt: buildSinglePrompt(), json: false });
        ov.querySelector('#cfScr').value = txt;
        wp.toast('✓ Naskah berhasil dibuat Gemini AI');
      } catch (err) { wp.toast('Gagal: ' + err.message); }
      finally { genBtn.disabled = false; genBtn.textContent = '✨ Generate Naskah AI'; }
    };
    ov.querySelector('#cfCopy').onclick = () => wp.copyText(buildSinglePrompt());
    const delBtn = ov.querySelector('#cfDel');
    if (delBtn) delBtn.onclick = () => { S.contents = (S.contents || []).filter((x) => x.id !== c.id); ov.remove(); wp.save('Konten dihapus'); };
    ov.querySelector('#cfSave').onclick = () => {
      const data = {
        pillar: ov.querySelector('#cfPil').value,
        status: ov.querySelector('#cfSt').value,
        title: ov.querySelector('#cfTit').value.trim() || 'Ide Konten',
        hook: ov.querySelector('#cfHook').value.trim(),
        body: ov.querySelector('#cfBody').value.trim(),
        script: ov.querySelector('#cfScr').value.trim(),
      };
      S.contents = S.contents || [];
      if (isNew) S.contents.unshift(Object.assign({ id: wp.uid(), created: wp.today(), source: 'Manual' }, data));
      else Object.assign(c, data);
      ov.remove();
      wp.save('Konten tersimpan');
    };
  }

  function openHookResearchModal() {
    const wp = W(), ai = AI();
    const ov = wp.openModal(`
      <h3>🔍 Riset Outlier &amp; 5 Variasi Hook (15 Menit)</h3>
      <p class="small mut" style="margin:0 0 8px">Masukkan 1 referensi video <i>outlier</i> atau pertanyaan calon klien yang sering muncul di WA untuk dipecah menjadi 5 variasi hook 3 detik pertama + rencana seri.</p>
      <label>Topik / Referensi Outlier / Pertanyaan WA<textarea id="hrTop" rows="3" placeholder="mis. Video akun kecil 180rb views bahas bangun rumah pakai tukang sendiri tanpa gambar kerja ujungnya bongkar ulang…"></textarea></label>
      <label>Target Segmen<select id="hrSeg"><option>Rumah Tinggal &amp; Interior</option><option>Kafe / Kantor / Ruko</option><option>Opsi Pengawasan / MK</option></select></label>
      <div class="mact" style="margin-top:8px">
        ${ai.hasKey() ? '<button type="button" class="btn pri" id="hrRun">✨ Buat 5 Hook (Gemini AI)</button>' : ''}
        <button type="button" class="btn sm" id="hrCopy">📋 Salin Prompt 5</button>
        <span class="sp"></span>
        <button type="button" class="btn ghost" data-close>Tutup</button>
      </div>
      <div id="hrOut" style="margin-top:10px"></div>
    `, true);

    const mkP = () => {
      const top = ov.querySelector('#hrTop').value.trim() || '[ISI TOPIK / OUTLIER]';
      const seg = ov.querySelector('#hrSeg').value;
      return `Bertindaklah sebagai Growth Strategist media sosial untuk Widemp Atelier (Design & Build Arsitektur, Interior, Kafe/Ruko, & MK).\nTopik / Referensi Outlier: ${top}\nTarget Segmen: ${seg}\n\nTugas:\n1. Jelaskan singkat 3 alasan topik ini memicu Save/Share/Komentar.\n2. Buat 5 Variasi Hook 3 detik pertama (maks 15 kata, bahasa lisan): (1) Mencegah Kerugian, (2) Angka/Budget, (3) Solusi Ruang, (4) POV Pengawasan MK, (5) Perbandingan pemicu komentar.\n3. Saran visual 3 detik pertama.\n4. Rencana Seri "Gandakan yang Menang" (3 ide lanjutan bila performa bagus).`;
    };
    ov.querySelector('#hrCopy').onclick = () => wp.copyText(mkP());
    const run = ov.querySelector('#hrRun');
    if (run) run.onclick = async () => {
      if (!ov.querySelector('#hrTop').value.trim()) return wp.toast('Isi topik atau pertanyaan dulu');
      run.disabled = true; run.textContent = 'Meriset hook…';
      try {
        const txt = await ai.callGemini({ prompt: mkP(), json: false });
        ov.querySelector('#hrOut').innerHTML = '<textarea rows="12" style="width:100%">' + wp.esc(txt) + '</textarea><div class="mact" style="margin-top:6px"><button type="button" class="btn sm" id="hrCp">Salin Hasil</button><button type="button" class="btn sm pri" id="hrSv">Simpan ke Bank Konten</button></div>';
        ov.querySelector('#hrCp').onclick = () => wp.copyText(txt);
        ov.querySelector('#hrSv').onclick = () => {
          const S = wp.getS(); S.contents = S.contents || [];
          S.contents.unshift({ id: wp.uid(), created: wp.today(), pillar: PILLARS[0], title: 'Riset Hook: ' + ov.querySelector('#hrTop').value.trim().slice(0, 50), hook: '', body: ov.querySelector('#hrTop').value.trim(), script: txt, status: 'Ide', source: 'Riset Outlier' });
          ov.remove(); wp.save('✓ Hasil riset hook tersimpan');
        };
      } catch (err) { wp.toast('Gagal: ' + err.message); }
      finally { run.disabled = false; run.textContent = '✨ Buat 5 Hook (Gemini AI)'; }
    };
  }

  function openBatchModal() {
    const wp = W(), ai = AI(), S = wp.getS();
    const pool = (S.contents || []).filter((c) => c.status === 'Siap Batching' || c.status === 'Ide');
    const b1 = pool.find((c) => c.pillar.includes('Lapangan')) || pool[0];
    const b2 = pool.find((c) => c.pillar.includes('Carousel') && c !== b1) || pool[1];
    const b3 = pool.find((c) => c.pillar.includes('Showcase') && c !== b1 && c !== b2) || pool[2];
    const fmtB = (c) => c ? c.title + (c.body ? ' — ' + c.body.slice(0, 220) : '') : '';

    const ov = wp.openModal(`
      <h3>🎬 Sesi Batching 1 Minggu (3 Konten Sekaligus)</h3>
      <p class="small mut" style="margin:0 0 8px">Otomatis mengambil bahan dari Bank Konten Anda untuk menghasilkan paket <b>Selasa (Video MK)</b>, <b>Kamis (Carousel Canva)</b>, dan <b>Sabtu (Showcase + Google Flow)</b>.</p>
      <label>Bahan 1 — Selasa (Video Lapangan / MK)<textarea id="bt1" rows="2">${wp.esc(fmtB(b1))}</textarea></label>
      <label>Bahan 2 — Kamis (Carousel Rumah/Interior atau Kafe/Ruko)<textarea id="bt2" rows="2">${wp.esc(fmtB(b2))}</textarea></label>
      <label>Bahan 3 — Sabtu (Showcase / Before-After)<textarea id="bt3" rows="2">${wp.esc(fmtB(b3))}</textarea></label>
      <div class="mact" style="margin-top:8px">
        ${ai.hasKey() ? '<button type="button" class="btn pri" id="btRun">✨ Generate Paket 1 Minggu (Gemini AI)</button>' : ''}
        <button type="button" class="btn sm" id="btCopy">📋 Salin Prompt 4</button>
        <span class="sp"></span>
        <button type="button" class="btn ghost" data-close>Tutup</button>
      </div>
      <div id="btOut" style="margin-top:10px"></div>
    `, true);

    const mkP = () => `Bertindaklah sebagai Creative Director & Copywriter Widemp Atelier (Design & Build Arsitektur, Interior, Kafe/Kantor/Ruko, & MK).\nBuatkan paket konten 1 minggu (3 konten):\n- Bahan 1 (Video Lapangan/MK - Selasa): ${ov.querySelector('#bt1').value.trim() || '[isi temuan lapangan]'}\n- Bahan 2 (Carousel 6 Slide - Kamis): ${ov.querySelector('#bt2').value.trim() || '[isi topik desain rumah/kafe]'}\n- Bahan 3 (Video Showcase/Before-After - Sabtu): ${ov.querySelector('#bt3').value.trim() || '[isi deskripsi proyek/3D]'}\n\nHasilkan:\n1. KONTEN 1: Tabel Voiceover 35 detik (Detik | Visual | Naskah Lisan | Teks Layar) + Caption + CTA WA (KONSULTASI) + 6 hashtag.\n2. KONTEN 2: Teks 6 Slide Carousel Canva (Slide 1 Hook maks 8 kata s/d Slide 6 CTA) + Caption edukatif pemicu Save.\n3. KONTEN 3: 3 Teks layar singkat + 2 prompt bahasa Inggris untuk Google Flow (gerakan kamera lambat realistis menjaga geometri & material asli) + Caption.\nJaga privasi klien (tanpa alamat/nama klien/RAB privat).`;

    ov.querySelector('#btCopy').onclick = () => wp.copyText(mkP());
    const run = ov.querySelector('#btRun');
    if (run) run.onclick = async () => {
      run.disabled = true; run.textContent = 'Menyusun 3 konten…';
      try {
        const txt = await ai.callGemini({ prompt: mkP(), json: false });
        ov.querySelector('#btOut').innerHTML = '<textarea rows="14" style="width:100%">' + wp.esc(txt) + '</textarea><div class="mact" style="margin-top:6px"><button type="button" class="btn pri" id="btCp">Salin Semua Paket Minggu Ini</button></div>';
        ov.querySelector('#btCp').onclick = () => wp.copyText(txt);
      } catch (err) { wp.toast('Gagal: ' + err.message); }
      finally { run.disabled = false; run.textContent = '✨ Generate Paket 1 Minggu (Gemini AI)'; }
    };
  }

  /* ---------- Render View: Konten & Marketing (#konten) ---------- */
  function renderKonten() {
    const wp = W(), S = wp.getS();
    const list = S.contents || [];
    const bUrl = bioUrl();
    const kUrl = konsultasiUrl();
    const qrs = quickRepliesList();
    const stFilter = wp.UI.cst || '';
    const shown = list.filter((c) => !stFilter || c.status === stFilter);

    // kandidat panen terbaru dari proyek
    const recVisits = (S.visits || []).filter((v) => wp.proj(v.pid)).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 4);
    const recReports = (S.reports || []).filter((r) => wp.proj(r.pid)).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 3);
    const doneProjs = (S.projects || []).filter((p) => p.status === 'Selesai').slice(0, 4);

    let h = '<div class="hd"><h2>Konten &amp; Marketing</h2><span class="sp"></span>'
      + '<button class="btn" id="mkHook">🔍 Riset Hook</button>'
      + '<button class="btn" id="mkBatch">🎬 Batching 1 Minggu</button>'
      + '<button class="btn pri" id="mkNew">+ Ide Konten</button></div>';

    h += '<div class="card" style="margin-bottom:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">'
      + '<div style="flex:1;min-width:220px"><b>Link Bio IG / TikTok (1-Klik di HP)</b><div class="small mut">Pasang link ini di bio IG/TikTok: calon klien langsung dapat menu Konsultasi, WA Langsung, Rumah/Interior, Kafe/Ruko &amp; Opsi MK.</div></div>'
      + '<button class="btn sm pri" id="mkCopyB">Salin Link Bio</button>'
      + '<a class="btn sm" href="' + wp.esc(bUrl) + '" target="_blank" rel="noopener">Buka Bio ↗</a>'
      + '<button class="btn sm" id="mkCopyK">Salin Form Saja</button>'
      + '<button class="btn sm" id="mkImpL">📥 Impor Brief WA</button>'
      + '</div></div>';

    h += '<div class="card" style="margin-bottom:12px"><h3 style="margin:0 0 6px">💬 Quick Replies WhatsApp (Siap Pakai 1-Klik)</h3>'
      + '<p class="small mut" style="margin:0 0 10px">Ketuk <b>Buka WA</b> untuk langsung kirim ke calon klien, atau ketuk <b>Salin</b> lalu tempel sekali ke <i>WhatsApp Business → Fitur Bisnis → Balas Cepat</i> di HP Anda.</p>'
      + '<div class="list">' + qrs.map((q, idx) => '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
      + '<span style="flex:1;min-width:180px"><b><code>' + wp.esc(q.cmd) + '</code> · ' + wp.esc(q.title) + '</b><br><span class="small mut">' + wp.esc(q.desc) + '</span></span>'
      + '<button class="btn sm" data-qr-cp="' + idx + '">📋 Salin</button>'
      + '<button class="btn sm pri" data-qr-wa="' + idx + '">💬 Buka WA</button>'
      + '</div>').join('') + '</div></div>';

    h += '<div class="grid g4" style="margin-bottom:12px">'
      + '<div class="card kpi"><div class="small mut">Total Bank Konten</div><div class="v">' + list.length + '</div></div>'
      + '<div class="card kpi"><div class="small mut">Siap Batching</div><div class="v">' + list.filter((c) => c.status === 'Siap Batching').length + '</div></div>'
      + '<div class="card kpi"><div class="small mut">Dijadwalkan</div><div class="v">' + list.filter((c) => c.status === 'Dijadwalkan').length + '</div></div>'
      + '<div class="card kpi"><div class="small mut">Sudah Tayang</div><div class="v">' + list.filter((c) => c.status === 'Tayang').length + '</div></div>'
      + '</div>';

    h += '<div class="card" style="margin-bottom:12px"><h3 style="margin:0 0 8px">Panen Bahan Otomatis dari Widemp Proyek</h3><p class="small mut" style="margin:0 0 8px">Ambil 1 klik dari catatan Site Visit, Laporan Lapangan, atau Proyek Selesai (nama klien disamarkan otomatis untuk privasi).</p><div class="list">';
    const harvestHtml = []
      .concat(recVisits.map((v) => '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:180px"><b>Site Visit #' + v.no + ' · ' + wp.esc(wp.proj(v.pid).name) + '</b><br><span class="small mut">' + wp.fD(v.date) + (v.work ? ' · ' + wp.esc(v.work).slice(0, 80) : '') + '</span></span><button class="btn sm" data-hv-v="' + v.id + '">+ Ambil Jadi Bahan</button></div>'))
      .concat(recReports.map((r) => '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:180px"><b>Laporan · ' + wp.esc(wp.proj(r.pid).name) + '</b><br><span class="small mut">' + wp.fD(r.date) + (r.work ? ' · ' + wp.esc(r.work).slice(0, 80) : '') + '</span></span><button class="btn sm" data-hv-r="' + r.id + '">+ Ambil Jadi Bahan</button></div>'))
      .concat(doneProjs.map((p) => '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:180px"><b>Proyek Selesai · ' + wp.esc(p.name) + '</b><br><span class="small mut">' + wp.esc([p.service, p.location].filter(Boolean).join(' · ')) + '</span></span><button class="btn sm" data-hv-p="' + p.id + '">+ Ambil Showcase</button></div>'));
    h += (harvestHtml.length ? harvestHtml.join('') : '<div class="small mut">Belum ada catatan Site Visit, Laporan, atau Proyek Selesai. Gunakan tombol <b>✨ Catat Cepat AI</b> di Site Visit atau tambah ide manual di atas.</div>') + '</div></div>';

    h += '<div class="st-chips">' + [['', 'Semua']].concat(CSTATUS.map((s) => [s, s])).map(([k, l]) => '<button class="chip' + (stFilter === k ? ' on' : '') + '" data-cst="' + k + '">' + l + ' <small>' + (k ? list.filter((x) => x.status === k).length : list.length) + '</small></button>').join('') + '</div>';

    h += '<div class="list">' + (shown.length ? shown.map((c) => '<div class="card" style="cursor:pointer" data-copen="' + c.id + '"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1">' + wp.esc(c.title) + '</b><span class="tag acc">' + wp.esc(c.pillar) + '</span><span class="tag ' + (c.status === 'Tayang' ? 'ok' : c.status === 'Siap Batching' ? 'warn' : '') + '">' + wp.esc(c.status) + '</span></div>'
      + (c.hook ? '<div class="small" style="margin-top:4px"><b>Hook:</b> ' + wp.esc(c.hook) + '</div>' : '')
      + (c.body ? '<div class="small mut" style="margin-top:3px">' + wp.esc(c.body).slice(0, 140) + (c.body.length > 140 ? '…' : '') + '</div>' : '')
      + '<div class="small mut" style="margin-top:6px">' + wp.esc(c.source || '') + (c.script ? ' · ✓ Naskah siap' : ' · Belum ada naskah') + '</div></div>').join('')
      : '<div class="card empty">Belum ada bahan konten di filter ini. Ketuk <b>+ Ide Konten</b> atau ambil dari proyek di atas.</div>') + '</div>';

    return h;
  }

  function afterKonten() {
    const wp = W(), S = wp.getS();
    const el = (id) => document.getElementById(id);
    if (el('mkNew')) el('mkNew').onclick = () => openContentForm();
    if (el('mkHook')) el('mkHook').onclick = () => openHookResearchModal();
    if (el('mkBatch')) el('mkBatch').onclick = () => openBatchModal();
    if (el('mkCopyB')) el('mkCopyB').onclick = () => wp.copyText(bioUrl());
    if (el('mkCopyK')) el('mkCopyK').onclick = () => wp.copyText(konsultasiUrl());
    if (el('mkImpL')) el('mkImpL').onclick = () => openLeadImport();
    const qrs = quickRepliesList();
    document.querySelectorAll('[data-qr-cp]').forEach((b) => { b.onclick = () => wp.copyText(qrs[Number(b.dataset.qrCp)].text); });
    document.querySelectorAll('[data-qr-wa]').forEach((b) => { b.onclick = () => window.open(AI().waUrl('', qrs[Number(b.dataset.qrWa)].text), '_blank', 'noopener'); });
    document.querySelectorAll('[data-cst]').forEach((b) => { b.onclick = () => { wp.UI.cst = b.dataset.cst; wp.render(); }; });
    document.querySelectorAll('[data-copen]').forEach((c) => { c.onclick = () => openContentForm((S.contents || []).find((x) => x.id === c.dataset.copen)); });
    document.querySelectorAll('[data-hv-v]').forEach((b) => { b.onclick = () => harvestFromVisit(S.visits.find((v) => v.id === b.dataset.hvV)); });
    document.querySelectorAll('[data-hv-r]').forEach((b) => { b.onclick = () => harvestFromReport(S.reports.find((r) => r.id === b.dataset.hvR)); });
    document.querySelectorAll('[data-hv-p]').forEach((b) => { b.onclick = () => harvestFromProject(S.projects.find((p) => p.id === b.dataset.hvP)); });
  }

  /* ---------- Settings Card for Proyek Pengaturan (Shared localStorage with Keuangan) ---------- */
  function aiSettingsCard() {
    const ai = AI(), wp = W();
    const key = ai.getKey(), mdl = ai.getModel();
    return '<div class="card"><h3 style="margin-bottom:6px">Asisten AI (Gemini API Gratis)</h3>'
      + '<p class="small mut">Dipakai bersama oleh Widemp Proyek &amp; Widemp Keuangan. API Key disimpan lokal hanya di browser perangkat ini (<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">ambil gratis di Google AI Studio</a>).</p>'
      + '<div class="row"><label>Gemini API Key<input id="pAiKey" type="password" value="' + wp.esc(key) + '" placeholder="AIzaSy…"></label>'
      + '<label>Model AI<select id="pAiMdl">' + ai.MODELS.map(([v, l]) => '<option value="' + v + '"' + (v === mdl ? ' selected' : '') + '>' + wp.esc(l) + '</option>').join('') + '</select></label></div>'
      + '<div class="mact" style="margin-top:8px"><button type="button" class="btn sm pri" id="pAiSave">Simpan AI</button><button type="button" class="btn sm" id="pAiTest">Uji Koneksi</button>' + (key ? '<button type="button" class="btn sm danger" id="pAiClr">Hapus Key</button>' : '') + '</div>'
      + '<div id="pAiStat" class="small" style="margin-top:6px">' + (key ? '✓ API Key aktif (' + wp.esc(mdl) + ').' : 'Belum diisi — mode Offline / Salin Prompt tetap aktif.') + '</div></div>';
  }

  function bindAiSettings() {
    const ai = AI(), wp = W();
    const sv = document.getElementById('pAiSave');
    if (sv) sv.onclick = () => {
      ai.setKey(document.getElementById('pAiKey').value.trim());
      ai.setModel(document.getElementById('pAiMdl').value);
      wp.toast('✓ Pengaturan AI tersimpan di perangkat ini');
      wp.render();
    };
    const cl = document.getElementById('pAiClr');
    if (cl) cl.onclick = () => { ai.setKey(''); wp.toast('API Key dihapus'); wp.render(); };
    const ts = document.getElementById('pAiTest');
    if (ts) ts.onclick = async () => {
      const k = document.getElementById('pAiKey').value.trim();
      if (k) { ai.setKey(k); ai.setModel(document.getElementById('pAiMdl').value); }
      const st = document.getElementById('pAiStat');
      if (st) st.textContent = 'Menguji koneksi…';
      try {
        const r = await ai.testConnection();
        if (st) st.innerHTML = '<span style="color:var(--ok,#2f6b48)">✓ Terhubung (' + wp.esc(r.slice(0, 25)) + ')</span>';
        wp.toast('✓ Gemini AI terhubung!');
      } catch (err) {
        if (st) st.innerHTML = '<span style="color:var(--bad,#b3392f)">⚠ ' + wp.esc(err.message) + '</span>';
      }
    };
  }

  root.WidempAIProyek = {
    openLeadImport,
    openOpsiMkWa,
    openAiFieldNote,
    harvestFromVisit,
    harvestFromReport,
    harvestFromProject,
    renderKonten,
    afterKonten,
    aiSettingsCard,
    bindAiSettings,
  };
})(typeof self !== 'undefined' ? self : this);
