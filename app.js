/* =========================================================================
   Rapor Muatan Lokal Sekolah - Frontend (vanilla JS)
   Backend: Google Apps Script  |  Database: Google Spreadsheet
   ========================================================================= */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG;

  /* ------------------------------ Helpers ------------------------------ */
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer = null;
  function toast(msg, type) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'toast' + (type ? ' ' + type : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  function loading(btn, on, label) {
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.textContent;
      btn.disabled = true;
      btn.textContent = label || 'Memproses...';
    } else {
      btn.disabled = false;
      if (btn.dataset.label) btn.textContent = btn.dataset.label;
    }
  }

  function openModal(html) {
    $('modalBox').innerHTML = html;
    $('modalBack').hidden = false;
  }
  function closeModal() {
    $('modalBack').hidden = true;
    $('modalBox').innerHTML = '';
  }

  var BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  /** Menyeragamkan tanggal menjadi format "23 Desember 2026".
      Menerima Date, teks ISO, atau hasil toString() Date dari Spreadsheet
      (cth: "Wed Dec 23 2026 00:00:00 GMT+0700 (Waktu Indonesia Barat)").
      Bila kosong / tidak terbaca, memakai tanggal hari ini. */
  function formatTanggalID(v) {
    var d;
    if (v instanceof Date) {
      d = v;
    } else {
      var s = String(v == null ? '' : v).trim();
      if (s) d = new Date(s.replace(/\s*\([^)]*\)\s*$/, ''));
    }
    if (!d || isNaN(d.getTime())) d = new Date();
    return d.getDate() + ' ' + BULAN_ID[d.getMonth()] + ' ' + d.getFullYear();
  }

  function downloadCSV(filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(';');
    }).join('\r\n');

    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* -------------------------------- API -------------------------------- */
  var state = {
    token: localStorage.getItem('re_token') || '',
    user: null,
    settings: {},
    ekstra: [],
    kelas: [],
    page: '',
    filter: { kode: '', kelas: '', semester: '', tahun: '' }
  };

  function api(action, payload, noAuth) {
    var body = {
      action: action,
      token: noAuth ? '' : state.token,
      payload: payload || {}
    };

    var timer = null;
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    if (ctrl) timer = setTimeout(function () { ctrl.abort(); }, 45000);
    function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }

    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      stopTimer();
      if (!res.ok) throw new Error('Server merespons dengan status ' + res.status);
      return res.json();
    }, function (err) {
      stopTimer();
      if (err && err.name === 'AbortError') {
        throw new Error('Permintaan ke server terlalu lama (timeout). Coba lagi.');
      }
      throw new Error('Tidak dapat menghubungi server. Periksa koneksi internet dan URL API.');
    }).then(function (json) {
      if (!json || json.ok !== true) {
        var err = new Error((json && json.error) || 'Terjadi kesalahan pada server.');
        err.code = json && json.code;
        throw err;
      }
      return json.data;
    });
  }

  /* ------------------------------- Login ------------------------------- */
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('loginBtn');
    $('loginMsg').textContent = '';
    loading(btn, true, 'Memeriksa...');

    api('login', { username: $('loginUser').value.trim(), password: $('loginPass').value }, true)
      .then(function (data) {
        state.token = data.token;
        state.user = data.user;
        localStorage.setItem('re_token', state.token);
        return startApp();
      })
      .catch(function (err) {
        $('loginMsg').textContent = err.message;
      })
      .then(function () { loading(btn, false); });
  });

  $('logoutBtn').addEventListener('click', function () {
    api('logout').catch(function () { });
    logout();
  });

  function logout() {
    localStorage.removeItem('re_token');
    state.token = '';
    state.user = null;
    $('view-app').hidden = true;
    $('view-login').hidden = false;
    $('loginPass').value = '';
    $('loginMsg').textContent = '';
  }

  /* ------------------------------- Shell ------------------------------- */
  var NAV = {
    admin: [
      { id: 'penilaian', icon: '\u270E', label: 'Input Nilai' },
      { id: 'siswa', icon: '\u263A', label: 'Data Siswa' },
      { id: 'ekstra', icon: '\u2691', label: 'Muatan Lokal' },
      { id: 'pembina', icon: '\u2691', label: 'Guru Pembina' },
      { id: 'anggota', icon: '\u2714', label: 'Anggota Mulok' },
      { id: 'progres', icon: '\u25A6', label: 'Progres Nilai' },
      { id: 'aturan', icon: '\u2261', label: 'Aturan Nilai' },
      { id: 'pengaturan', icon: '\u2699', label: 'Pengaturan' }
    ],
    pembina: [
      { id: 'penilaian', icon: '\u270E', label: 'Input Nilai' },
      { id: 'anggota', icon: '\u2714', label: 'Anggota Mulok' }
    ]
  };

  $('menuBtn').addEventListener('click', function () {
    $('sidebar').classList.toggle('open');
  });

  $('nav').addEventListener('click', function (e) {
    var btn = e.target.closest('.nav-item');
    if (!btn) return;
    state.page = btn.dataset.page;
    $('sidebar').classList.remove('open');
    renderPage();
  });

  function startApp() {
    return api('bootstrap').then(function (data) {
      state.user = data.user;
      state.settings = data.settings || {};
      state.ekstra = data.ekstra || [];
      state.kelas = data.kelas || [];

      state.filter.tahun = state.settings.tahun_ajaran || CFG.TAHUN_AJARAN;
      state.filter.semester = state.settings.semester || CFG.SEMESTER[0];
      state.filter.kode = state.ekstra.length ? state.ekstra[0].kode : '';
      state.filter.kelas = '';

      $('view-login').hidden = true;
      $('view-app').hidden = false;
      $('topSchool').textContent = state.settings.nama_sekolah || CFG.APP_TITLE;
      $('topYear').textContent = 'T.A. ' + (state.settings.tahun_ajaran || '-') +
        ' \u2022 Semester ' + (state.settings.semester || '-');
      $('topUser').textContent = state.user.nama + ' \u2022 ' +
        (state.user.role === 'admin' ? 'Administrator' : 'Guru Pembina');

      state.page = state.user.role === 'admin' ? 'penilaian' : 'penilaian';
      document.title = CFG.APP_TITLE + ' - ' + (state.settings.nama_sekolah || '');
      renderPage();
    });
  }

  function renderPage() {
    var nav = NAV[state.user.role] || NAV.pembina;
    if (!nav.some(function (n) { return n.id === state.page; })) state.page = nav[0].id;

    $('nav').innerHTML = nav.map(function (n) {
      return '<button class="nav-item' + (state.page === n.id ? ' active' : '') +
        '" data-page="' + n.id + '"><span>' + n.icon + '</span><span>' + esc(n.label) + '</span></button>';
    }).join('');

    var page = PAGES[state.page];
    $('content').innerHTML = page.render();
    if (page.after) page.after();
  }

  /* --------------------------- Shared UI bits -------------------------- */
  function ekstraOptions(selected) {
    return state.ekstra.map(function (e) {
      return '<option value="' + esc(e.kode) + '"' + (e.kode === selected ? ' selected' : '') + '>' +
        esc(e.kode + ' - ' + e.nama) + '</option>';
    }).join('');
  }

  function kelasOptions(selected) {
    return '<option value="">Semua Kelas</option>' + state.kelas.map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(k) + '</option>';
    }).join('');
  }

  function semesterOptions(selected) {
    return CFG.SEMESTER.map(function (s) {
      return '<option value="' + esc(s) + '"' + (s === selected ? ' selected' : '') + '>' + esc(s) + '</option>';
    }).join('');
  }

  /** Aturan predikat aktif: dari Pengaturan (dinamis) atau bawaan config.js. */
  function predikatAturan() {
    var raw = state.settings ? state.settings.predikat_aturan : '';
    var arr = null;
    if (raw) {
      try { arr = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch (e) { arr = null; }
    }
    if (!arr || !arr.length) arr = (CFG.PREDIKAT_RANGE || []).slice();
    return arr.filter(function (r) { return r && r.kode != null && isFinite(Number(r.min)); })
      .map(function (r) {
        return { kode: String(r.kode).toUpperCase(), label: String(r.label || ''), min: Number(r.min) };
      })
      .sort(function (a, b) { return b.min - a.min; });
  }

  /** Menentukan kode predikat dari nilai angka 0-100. Kosong bila nilai kosong. */
  function predikatDariNilai(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return '';
    var n = Number(s);
    if (isNaN(n)) return '';
    var range = predikatAturan();
    for (var i = 0; i < range.length; i++) {
      if (n >= range[i].min) return range[i].kode;
    }
    return '';
  }

  /** Teks predikat lengkap, mis. "A (Sangat Baik)". */
  function predikatLabel(v) {
    var kode = predikatDariNilai(v);
    if (!kode) return '-';
    var label = '';
    predikatAturan().forEach(function (p) { if (p.kode === kode) label = p.label; });
    return kode + (label ? ' (' + label + ')' : '');
  }

  function filterBar() {
    var kode = state.filter.kode;
    return '<div class="toolbar">' +
      '<label class="field"><span>Muatan Lokal</span>' +
      '<select id="fKode"' + (state.ekstra.length < 2 ? ' disabled' : '') + '>' +
      ekstraOptions(kode) + '</select></label>' +
      '<label class="field"><span>Kelas</span><select id="fKelas">' + kelasOptions(state.filter.kelas) + '</select></label>' +
      '<label class="field"><span>Semester</span><select id="fSemester">' + semesterOptions(state.filter.semester) + '</select></label>' +
      '<label class="field"><span>Tahun Ajaran</span><input type="text" id="fTahun" value="' + esc(state.filter.tahun) + '"></label>' +
      '<button class="btn primary" id="btnMuat">Muat Data</button>' +
      '</div>';
  }

  function readFilter() {
    state.filter.kode = $('fKode').value;
    state.filter.kelas = $('fKelas').value;
    state.filter.semester = $('fSemester').value;
    state.filter.tahun = $('fTahun').value.trim() || CFG.TAHUN_AJARAN;
  }

  /* ============================ PAGE: PENILAIAN ======================== */
  var nilaiRows = [];   // { nis, nama, kelas, predikat, deskripsi }

  var PAGES = {};

  PAGES.penilaian = {
    render: function () {
      if (!state.ekstra.length) {
        return '<div class="panel"><div class="empty">Belum ada data muatan lokal.<br>' +
          (state.user.role === 'admin' ? 'Tambahkan pada menu <b>Muatan Lokal</b> terlebih dahulu.' : 'Hubungi administrator.') +
          '</div></div>';
      }
      if (state.user.role !== 'admin' && !state.kelas.length) {
        return '<div class="panel"><div class="empty">Akun Anda belum diberi <b>Kelas / Rombel</b>.<br>' +
          'Hubungi administrator untuk mengatur kelas yang Anda ampu pada menu <b>Guru Pembina</b>.</div></div>';
      }
      return '' +
        '<div class="panel">' +
        '<div class="panel-head"><h2>Input Nilai Muatan Lokal</h2>' +
        '<div class="toolbar">' +
        '<button class="btn ok" id="btnCetakSemua">Cetak Semua</button>' +
        '<button class="btn" id="btnExportNilai">Export CSV</button>' +
        '<button class="btn primary" id="btnSimpanNilai">Simpan Semua</button>' +
        '</div></div>' +
        '<div class="panel-body">' + filterBar() + '</div>' +
        '</div>' +
        '<div class="panel">' +
        '<div class="panel-head"><h2>Daftar Nilai</h2><span class="muted small" id="infoRows">Tekan "Muat Data"</span></div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Pilih muatan lokal lalu tekan <b>Muat Data</b>.</div>' +
        '</div></div></div>';
    },
    after: function () {
      var btnMuat = $('btnMuat');
      if (btnMuat) {
        btnMuat.addEventListener('click', loadNilai);
        $('btnSimpanNilai').addEventListener('click', saveNilai);
        $('btnExportNilai').addEventListener('click', exportNilai);
        $('btnCetakSemua').addEventListener('click', cetakSemua);
        loadNilai();
      }
    }
  };

  function loadNilai() {
    var btn = $('btnMuat');
    readFilter();
    if (!state.filter.kode) { toast('Pilih muatan lokal terlebih dahulu.', 'err'); return; }
    loading(btn, true, 'Memuat...');

    Promise.all([
      api('listAnggota', { kode_ekstra: state.filter.kode, tahun_ajaran: state.filter.tahun }),
      api('listSiswa'),
      api('listNilai', {
        kode_ekstra: state.filter.kode,
        tahun_ajaran: state.filter.tahun,
        semester: state.filter.semester
      })
    ]).then(function (res) {
      var anggota = res[0], siswa = res[1], nilai = res[2];
      var siswaMap = {}, nilaiMap = {};
      siswa.forEach(function (s) { siswaMap[String(s.nis)] = s; });
      nilai.forEach(function (n) { nilaiMap[String(n.nis)] = n; });

      nilaiRows = anggota.map(function (a) {
        var s = siswaMap[String(a.nis)] || {};
        var n = nilaiMap[String(a.nis)] || {};
        return {
          nis: String(a.nis),
          nama: s.nama || a.nis,
          kelas: s.kelas || '',
          nilai: n.nilai == null ? '' : String(n.nilai),
          predikat: n.predikat || '',
          deskripsi: n.deskripsi || ''
        };
      }).filter(function (r) {
        return !state.filter.kelas || r.kelas === state.filter.kelas;
      }).sort(function (a, b) {
        return (a.kelas + a.nama).localeCompare(b.kelas + b.nama);
      });

      renderNilaiTable();
    }).catch(function (err) {
      toast(err.message, 'err');
    }).then(function () { loading(btn, false); });
  }

  function renderNilaiTable() {
    var wrap = $('tblWrap');
    if (!nilaiRows.length) {
      wrap.innerHTML = '<div class="empty">Belum ada siswa yang terdaftar pada muatan lokal ini.<br>' +
        'Tambahkan pada menu <b>Anggota Mulok</b>.</div>';
      $('infoRows').textContent = '0 siswa';
      return;
    }

    var html = '<table class="data"><thead><tr>' +
      '<th class="num">No</th><th>NIS</th><th>Nama Siswa</th><th>Kelas</th>' +
      '<th style="width:90px">Nilai</th><th style="width:150px">Predikat</th>' +
      '<th>Deskripsi Capaian</th><th class="act">Aksi</th>' +
      '</tr></thead><tbody>';

    nilaiRows.forEach(function (r, i) {
      html += '<tr data-nis="' + esc(r.nis) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td>' + esc(r.nis) + '</td>' +
        '<td><b>' + esc(r.nama) + '</b></td>' +
        '<td>' + esc(r.kelas) + '</td>' +
        '<td><input type="number" class="nilai" min="0" max="100" step="1" value="' + esc(r.nilai) + '" placeholder="-"></td>' +
        '<td class="pred-cell"><b>' + esc(predikatLabel(r.nilai)) + '</b></td>' +
        '<td><textarea class="desc" placeholder="Deskripsi capaian...">' + esc(r.deskripsi) + '</textarea></td>' +
        '<td class="act"><button class="btn small" data-print="' + esc(r.nis) + '">Cetak</button></td>' +
        '</tr>';
    });
    html += '</tbody></table>';

    wrap.innerHTML = html;
    $('infoRows').textContent = nilaiRows.length + ' siswa';

    wrap.querySelectorAll('input.nilai').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var cell = inp.closest('tr').querySelector('.pred-cell');
        if (cell) cell.innerHTML = '<b>' + esc(predikatLabel(inp.value)) + '</b>';
      });
    });

    wrap.querySelectorAll('[data-print]').forEach(function (b) {
      b.addEventListener('click', function () { cetakRaport(b.dataset.print); });
    });
  }

  function collectNilai() {
    var items = [];
    document.querySelectorAll('#tblWrap tbody tr').forEach(function (tr) {
      var nilaiEl = tr.querySelector('.nilai');
      var desc = tr.querySelector('.desc').value.trim();
      items.push({
        nis: tr.dataset.nis,
        kode_ekstra: state.filter.kode,
        tahun_ajaran: state.filter.tahun,
        semester: state.filter.semester,
        nilai: nilaiEl ? nilaiEl.value.trim() : '',
        deskripsi: desc
      });
    });
    return items;
  }

  function saveNilai() {
    if (!nilaiRows.length) { toast('Tidak ada data untuk disimpan.', 'err'); return; }
    var btn = $('btnSimpanNilai');
    loading(btn, true, 'Menyimpan...');

    api('saveNilai', { items: collectNilai() }).then(function (data) {
      toast('Berhasil menyimpan ' + data.saved + ' nilai.', 'ok');
      loadNilai();
    }).catch(function (err) {
      toast(err.message, 'err');
    }).then(function () { loading(btn, false); });
  }

  function exportNilai() {
    if (!nilaiRows.length) { toast('Tidak ada data untuk diekspor.', 'err'); return; }
    var rows = [['No', 'NIS', 'Nama', 'Kelas', 'Muatan Lokal', 'Tahun Ajaran', 'Semester', 'Nilai', 'Predikat', 'Deskripsi']];
    var ekstra = state.ekstra.filter(function (e) { return e.kode === state.filter.kode; })[0];
    var namaEkstra = ekstra ? ekstra.nama : state.filter.kode;

    collectNilai().forEach(function (it, i) {
      var r = nilaiRows[i];
      rows.push([i + 1, it.nis, r.nama, r.kelas, namaEkstra, state.filter.tahun, state.filter.semester,
        it.nilai, predikatDariNilai(it.nilai), it.deskripsi]);
    });

    downloadCSV('nilai_' + state.filter.kode + '_' + state.filter.semester + '_' +
      state.filter.tahun.replace('/', '-') + '.csv', rows);
    toast('File CSV berhasil dibuat.', 'ok');
  }

  /* ============================== CETAK RAPORT ========================= */
  /** Tinggi area cetak A4: 297mm dikurangi margin @page 15mm atas+bawah. */
  var PAGE_CONTENT_MM = 262;
  function mmToPx(mm) { return mm * 96 / 25.4; }

  function rpHeadHtml(d) {
    var st = d.settings || {};
    return '<div class="rp-head">' +
      '<div class="rp-school">' + esc(st.nama_sekolah || '-') + '</div>' +
      '<div class="rp-addr">' + esc(st.alamat_sekolah || '') + '</div>' +
      '</div>' +
      '<div class="rp-title">LAPORAN HASIL BELAJAR MUATAN LOKAL</div>' +
      '<table class="rp-ident">' +
      '<tr><td class="k">Nama Peserta Didik</td><td class="s">:</td><td><b>' + esc(d.siswa.nama) + '</b></td></tr>' +
      '<tr><td class="k">NIS / NISN</td><td class="s">:</td><td>' + esc(d.siswa.nis) + ' / ' + esc(d.siswa.nisn || '-') + '</td></tr>' +
      '<tr><td class="k">Kelas</td><td class="s">:</td><td>' + esc(d.siswa.kelas) + '</td></tr>' +
      '<tr><td class="k">Tahun Ajaran</td><td class="s">:</td><td>' + esc(d.tahun_ajaran) + '</td></tr>' +
      '<tr><td class="k">Semester</td><td class="s">:</td><td>' + esc(d.semester) + '</td></tr>' +
      '</table>';
  }

  function rpRowHtml(n, i) {
    return '<tr><td style="text-align:center">' + (i + 1) + '</td>' +
      '<td>' + esc(n.nama_ekstra || n.kode_ekstra) + '</td>' +
      '<td style="text-align:center">' + esc(n.nilai == null || n.nilai === '' ? '-' : n.nilai) + '</td>' +
      '<td style="text-align:center"><b>' + esc(n.predikat || '-') + '</b></td>' +
      '<td>' + esc(n.deskripsi || '-') + '</td></tr>';
  }

  function rpTableHtml(d, idxList) {
    var nilai = d.nilai || [];
    var parts = [];
    (idxList || []).forEach(function (i) { if (nilai[i]) parts.push(rpRowHtml(nilai[i], i)); });
    var body = parts.length ? parts.join('')
      : '<tr><td colspan="5" style="text-align:center">Belum ada data nilai</td></tr>';
    return '<table class="rp-table"><thead><tr>' +
      '<th style="width:40px">No</th><th style="width:160px">Muatan Lokal</th>' +
      '<th style="width:56px">Nilai</th><th style="width:80px">Predikat</th><th>Deskripsi Capaian</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  function rpFootHtml(d) {
    var st = d.settings || {};
    return '<div class="rp-foot">' +
      '<div class="box"><div>Mengetahui,</div><div>Orang Tua/Wali</div>' +
      '<div class="space"></div><div>................................................</div></div>' +
      '<div class="box"><div>' + esc(st.kota || '') + ', ' + esc(formatTanggalID(st.tanggal_raport)) + '</div>' +
      '<div>Kepala Sekolah</div><div class="space"></div>' +
      '<div><b><u>' + esc(st.kepala_sekolah || '................................') + '</u></b><br>' +
      'NIP. ' + esc(st.nip_kepala_sekolah || '................................') + '</div></div>' +
      '</div>';
  }

  function rpPagefootHtml(d, halaman, total) {
    return '<div class="rp-pagefoot">' +
      '<span>' + esc([d.siswa.nis, d.siswa.nisn || '-', d.siswa.nama].join('_')) + '</span>' +
      '<span>Halaman ' + halaman + ' dari ' + total + '</span>' +
      '</div>';
  }

  /** Membagi baris tabel menjadi beberapa halaman berdasarkan tinggi tiap bagian.
      Mengembalikan array: setiap elemen berisi daftar indeks baris untuk halaman tsb. */
  function paginateRows(rowH, pageH, topH, thH, afterTableH, tableMb, pfH) {
    var pages = [];
    var i = 0, pageIndex = 0;
    while (true) {
      var top = pageIndex === 0 ? topH : 0;
      var remH = 0;
      for (var j = i; j < rowH.length; j++) remH += rowH[j];

      // Bila sisa baris + blok bawah (tanda tangan) masih muat, selesaikan di halaman ini.
      if (remH <= pageH - top - thH - afterTableH) {
        var rest = [];
        for (; i < rowH.length; i++) rest.push(i);
        pages.push(rest);
        break;
      }

      var avail = pageH - top - thH - pfH - tableMb;
      var rows = [], used = 0;
      for (; i < rowH.length; i++) {
        if (used + rowH[i] > avail) break;
        used += rowH[i];
        rows.push(i);
      }
      if (!rows.length) {
        if (i < rowH.length) { rows.push(i); i++; }
        else { pages.push([]); break; }
      }
      pages.push(rows);
      pageIndex++;
    }
    return pages;
  }

  /** Menyusun raport menjadi satu atau beberapa halaman A4.
      Jumlah lembar dihitung per siswa; tiap lembar diberi "Halaman X dari Y". */
  function buildRaportPages(d) {
    var nilai = d.nilai || [];
    var allIdx = nilai.map(function (_, i) { return i; });

    // Ukur tinggi tiap bagian memakai lebar kertas sebenarnya (180mm = 210mm - 2x15mm).
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-10000px;top:0;width:180mm;visibility:hidden;';
    probe.innerHTML = '<div class="raport" style="min-height:0">' +
      rpHeadHtml(d) + rpTableHtml(d, allIdx) + rpFootHtml(d) + rpPagefootHtml(d, 1, 1) + '</div>';
    document.body.appendChild(probe);

    var rap = probe.firstChild;
    var contRect = rap.getBoundingClientRect();
    var table = rap.querySelector('.rp-table');
    var tableRect = table.getBoundingClientRect();
    var thead = table.querySelector('thead');
    var pagefoot = rap.querySelector('.rp-pagefoot');

    var topH = tableRect.top - contRect.top;
    var thH = thead.getBoundingClientRect().height;
    var afterTableH = contRect.bottom - tableRect.bottom;
    var tableMb = parseFloat(getComputedStyle(table).marginBottom) || 0;
    var pfH = pagefoot.getBoundingClientRect().height;

    var rowH = [];
    var trs = table.querySelectorAll('tbody tr');
    for (var r = 0; r < trs.length; r++) rowH.push(trs[r].getBoundingClientRect().height);

    document.body.removeChild(probe);

    var pages = paginateRows(rowH, mmToPx(PAGE_CONTENT_MM), topH, thH, afterTableH, tableMb, pfH);
    var total = pages.length;

    return pages.map(function (idxList, pi) {
      return '<div class="raport">' +
        (pi === 0 ? rpHeadHtml(d) : '') +
        rpTableHtml(d, idxList) +
        (pi === total - 1 ? rpFootHtml(d) : '') +
        rpPagefootHtml(d, pi + 1, total) +
        '</div>';
    });
  }

  function doPrint(htmlList) {
    $('printArea').innerHTML = htmlList.join('');
    window.print();
  }

  function cetakRaport(nis) {
    toast('Menyiapkan raport...');
    api('raportSiswa', {
      nis: nis,
      tahun_ajaran: state.filter.tahun,
      semester: state.filter.semester
    }).then(function (data) {
      doPrint(buildRaportPages(data));
    }).catch(function (err) {
      toast(err.message, 'err');
    });
  }

  /** Menyusun HTML seluruh raport pada daftar nilai.
      Hanya 2 permintaan ke server (semua nilai + data siswa) agar tidak
      menggantung, bukan satu permintaan berurutan untuk tiap siswa. */
  function ambilSemuaRaport() {
    return Promise.all([
      api('listNilai', { tahun_ajaran: state.filter.tahun, semester: state.filter.semester }),
      api('listSiswa')
    ]).then(function (res) {
      var nilaiSemua = res[0] || [];
      var siswa = res[1] || [];

      var siswaMap = {};
      siswa.forEach(function (s) { siswaMap[String(s.nis)] = s; });

      var nilaiBySiswa = {};
      nilaiSemua.forEach(function (n) {
        if (!n.predikat) return;
        var nis = String(n.nis);
        (nilaiBySiswa[nis] = nilaiBySiswa[nis] || []).push({
          kode_ekstra: n.kode_ekstra,
          nama_ekstra: n.nama_ekstra,
          nilai: n.nilai,
          predikat: n.predikat,
          deskripsi: n.deskripsi
        });
      });

      var hasil = [];
      nilaiRows.forEach(function (r) {
        var s = siswaMap[String(r.nis)] || {};
        hasil = hasil.concat(buildRaportPages({
          siswa: {
            nis: String(r.nis),
            nisn: s.nisn || '',
            nama: s.nama || r.nama,
            kelas: s.kelas || r.kelas || ''
          },
          settings: state.settings || {},
          tahun_ajaran: state.filter.tahun,
          semester: state.filter.semester,
          nilai: nilaiBySiswa[String(r.nis)] || []
        }));
      });
      return hasil;
    });
  }

  function cetakSemua() {
    if (!nilaiRows.length) { toast('Tidak ada data untuk dicetak.', 'err'); return; }
    toast('Menyiapkan ' + nilaiRows.length + ' raport...');
    ambilSemuaRaport().then(function (hasil) {
      if (!hasil.length) { toast('Tidak ada raport yang bisa dicetak.', 'err'); return; }
      doPrint(hasil);
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  /* ============================ PAGE: PROGRES ========================== */
  /** Persentase aman (0 bila tidak ada target). */
  function pct(a, b) { return b > 0 ? Math.round((a * 100) / b) : 0; }

  /** Kelas warna sel berdasarkan tingkat keterisian. */
  function selClass(c) {
    if (!c.total) return 'pg-na';
    if (c.dinilai >= c.total) return 'pg-full';
    if (c.dinilai > 0) return 'pg-part';
    return 'pg-none';
  }

  function progresSummary(t) {
    var p = pct(t.dinilai, t.total);
    return '<div class="pg-summary">' +
      '<div class="pg-num"><b>' + t.total + '</b><span class="muted small">Target siswa</span></div>' +
      '<div class="pg-num"><b class="pg-ok">' + t.dinilai + '</b><span class="muted small">Sudah dinilai</span></div>' +
      '<div class="pg-num"><b class="pg-bad">' + (t.total - t.dinilai) + '</b><span class="muted small">Belum dinilai</span></div>' +
      '<div class="pg-num"><b>' + p + '%</b><span class="muted small">Keterisian</span></div>' +
      '</div>' +
      '<div class="pg-bar big"><span style="width:' + p + '%"></span></div>';
  }

  function renderProgres(d) {
    var wrap = $('progresHasil');
    if (!d || !d.ekstra || !d.ekstra.length) {
      wrap.innerHTML = '<div class="panel"><div class="empty">Belum ada data anggota / nilai ' +
        'untuk tahun ajaran &amp; semester ini.</div></div>';
      return;
    }

    var kelasList = d.kelas.map(function (k) { return k.kelas; });
    var selMap = {};
    d.sel.forEach(function (c) { selMap[c.kode + '|' + c.kelas] = c; });

    var html = '<div class="panel">' +
      '<div class="panel-head"><h2>Ringkasan</h2>' +
      '<span class="muted small">T.A. ' + esc(d.tahun_ajaran) + ' \u2022 Semester ' + esc(d.semester) + '</span></div>' +
      '<div class="panel-body">' + progresSummary(d.total) + '</div></div>';

    if (kelasList.length) {
      html += '<div class="panel">' +
        '<div class="panel-head"><h2>Matriks Muatan Lokal \u00D7 Rombel</h2>' +
        '<span class="muted small">Angka = sudah dinilai / total siswa</span></div>' +
        '<div class="panel-body flush"><div class="table-wrap"><table class="data pg-matrix"><thead><tr>' +
        '<th>Muatan Lokal</th>' +
        kelasList.map(function (k) { return '<th class="pg-col">' + esc(k) + '</th>'; }).join('') +
        '<th class="pg-col">Total</th></tr></thead><tbody>';

      d.ekstra.forEach(function (e) {
        html += '<tr><td><b>' + esc(e.kode) + '</b><br><span class="muted small">' + esc(e.nama) + '</span></td>';
        kelasList.forEach(function (k) {
          var c = selMap[e.kode + '|' + k] || { total: 0, dinilai: 0 };
          html += '<td class="pg-cell ' + selClass(c) + '">' +
            (c.total ? (c.dinilai + '/' + c.total) : '-') + '</td>';
        });
        html += '<td class="pg-cell pg-total ' + selClass(e) + '">' + e.dinilai + '/' + e.total + '</td></tr>';
      });

      html += '<tr class="pg-sumrow"><td>TOTAL</td>';
      kelasList.forEach(function (k) {
        var kk = { total: 0, dinilai: 0 };
        d.kelas.forEach(function (x) { if (x.kelas === k) kk = x; });
        html += '<td class="pg-cell pg-total">' + kk.dinilai + '/' + kk.total + '</td>';
      });
      html += '<td class="pg-cell pg-total">' + d.total.dinilai + '/' + d.total.total + '</td></tr>';
      html += '</tbody></table></div></div></div>';
    }

    html += '<div class="panel">' +
      '<div class="panel-head"><h2>Progres per Rombel</h2></div>' +
      '<div class="panel-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
      '<th>Rombel</th><th class="num">Target</th><th class="num">Sudah</th><th class="num">Belum</th><th>Keterisian</th>' +
      '</tr></thead><tbody>';
    d.kelas.forEach(function (k) {
      var p = pct(k.dinilai, k.total);
      html += '<tr><td><b>' + esc(k.kelas) + '</b></td><td class="num">' + k.total + '</td>' +
        '<td class="num pg-ok">' + k.dinilai + '</td><td class="num pg-bad">' + (k.total - k.dinilai) + '</td>' +
        '<td><div class="pg-bar"><span style="width:' + p + '%"></span></div>' +
        '<span class="small muted">' + p + '%</span></td></tr>';
    });
    html += '</tbody></table></div></div></div>';

    wrap.innerHTML = html;
  }

  function loadProgres() {
    var btn = $('btnMuatProgres');
    var tahun = ($('pgTahun').value || '').trim() || CFG.TAHUN_AJARAN;
    var semester = $('pgSemester').value;
    state.filter.tahun = tahun;
    state.filter.semester = semester;
    loading(btn, true, 'Memuat...');
    api('progresNilai', { tahun_ajaran: tahun, semester: semester })
      .then(function (d) { renderProgres(d); })
      .catch(function (err) { toast(err.message, 'err'); })
      .then(function () { loading(btn, false); });
  }

  PAGES.progres = {
    render: function () {
      return '' +
        '<div class="panel">' +
        '<div class="panel-head"><h2>Progres Pengisian Nilai</h2>' +
        '<div class="toolbar"><button class="btn primary" id="btnMuatProgres">Muat Data</button></div></div>' +
        '<div class="panel-body"><div class="toolbar">' +
        '<label class="field"><span>Semester</span><select id="pgSemester">' + semesterOptions(state.filter.semester) + '</select></label>' +
        '<label class="field"><span>Tahun Ajaran</span><input type="text" id="pgTahun" value="' + esc(state.filter.tahun) + '"></label>' +
        '</div></div></div>' +
        '<div id="progresHasil"><div class="panel"><div class="empty">Tekan <b>Muat Data</b> untuk menampilkan progres.</div></div></div>';
    },
    after: function () {
      var btn = $('btnMuatProgres');
      if (btn) { btn.addEventListener('click', loadProgres); loadProgres(); }
    }
  };

  /* ======================== PAGE: ATURAN NILAI ========================= */
  function aturanRowHtml(kode, label, min) {
    return '<tr>' +
      '<td><input type="text" class="atKode" maxlength="4" value="' + esc(kode) + '" placeholder="A"></td>' +
      '<td><input type="text" class="atLabel" value="' + esc(label) + '" placeholder="Sangat Baik"></td>' +
      '<td><input type="number" class="atMin" min="0" max="100" step="1" value="' +
      esc(min == null || min === '' ? '' : min) + '" placeholder="90"></td>' +
      '<td class="act"><button class="btn small danger" data-del-aturan="1">Hapus</button></td>' +
      '</tr>';
  }

  function renderAturanRows() {
    var tbody = document.querySelector('#tblAturan tbody');
    var list = predikatAturan();
    if (!list.length) list = [{ kode: '', label: '', min: '' }];
    tbody.innerHTML = list.map(function (r) { return aturanRowHtml(r.kode, r.label, r.min); }).join('');
    updateAturanPreview();
  }

  function collectAturan() {
    var list = [];
    document.querySelectorAll('#tblAturan tbody tr').forEach(function (tr) {
      var kode = tr.querySelector('.atKode').value.trim().toUpperCase();
      var label = tr.querySelector('.atLabel').value.trim();
      var minRaw = tr.querySelector('.atMin').value.trim();
      if (!kode && minRaw === '') return;
      list.push({ kode: kode, label: label, min: minRaw });
    });
    return list;
  }

  function updateAturanPreview() {
    var el = $('aturanPreview');
    if (!el) return;
    var list = collectAturan().filter(function (r) { return r.kode && r.min !== ''; })
      .map(function (r) { return { kode: r.kode, label: r.label, min: Number(r.min) }; })
      .sort(function (a, b) { return b.min - a.min; });
    if (!list.length) { el.textContent = ''; return; }
    el.innerHTML = 'Pratinjau: ' + list.map(function (r) {
      return 'nilai \u2265 ' + r.min + ' \u2192 <b>' + esc(r.kode) + '</b>' +
        (r.label ? ' (' + esc(r.label) + ')' : '');
    }).join(' \u2022 ');
  }

  PAGES.aturan = {
    render: function () {
      return '<div class="panel">' +
        '<div class="panel-head"><h2>Aturan Nilai &amp; Predikat</h2>' +
        '<div class="toolbar">' +
        '<button class="btn" id="btnTambahAturan">+ Tambah Predikat</button>' +
        '<button class="btn primary" id="btnSimpanAturan">Simpan Aturan</button>' +
        '</div></div>' +
        '<div class="panel-body">' +
        '<p class="muted small">Tentukan batas <b>nilai minimal</b> tiap predikat. Predikat pada rapor dihitung ' +
        'otomatis dari nilai angka memakai aturan ini. Wajib ada satu baris dengan nilai minimal <b>0</b> ' +
        'agar semua nilai (0-100) memiliki predikat.</p>' +
        '<div class="table-wrap"><table class="data" id="tblAturan"><thead><tr>' +
        '<th style="width:130px">Predikat</th><th>Keterangan</th>' +
        '<th style="width:160px">Nilai minimal</th><th class="act">Aksi</th>' +
        '</tr></thead><tbody></tbody></table></div>' +
        '<p class="muted small" id="aturanPreview"></p>' +
        '</div></div>';
    },
    after: function () {
      renderAturanRows();
      var tbl = $('tblAturan');
      tbl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-del-aturan]');
        if (!b) return;
        var tr = b.closest('tr');
        var tbody = tr.parentNode;
        tbody.removeChild(tr);
        if (!tbody.children.length) tbody.insertAdjacentHTML('beforeend', aturanRowHtml('', '', ''));
        updateAturanPreview();
      });
      tbl.addEventListener('input', updateAturanPreview);
      $('btnTambahAturan').addEventListener('click', function () {
        document.querySelector('#tblAturan tbody').insertAdjacentHTML('beforeend', aturanRowHtml('', '', ''));
      });
      $('btnSimpanAturan').addEventListener('click', saveAturan);
    }
  };

  function saveAturan() {
    var list = collectAturan();
    if (!list.length) { toast('Tambahkan minimal satu predikat.', 'err'); return; }

    var kodeSet = {}, adaNol = false;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r.kode) { toast('Kode predikat wajib diisi.', 'err'); return; }
      var n = Number(r.min);
      if (r.min === '' || !isFinite(n) || Math.floor(n) !== n || n < 0 || n > 100) {
        toast('Nilai minimal predikat ' + r.kode + ' harus bilangan bulat 0-100.', 'err'); return;
      }
      if (kodeSet[r.kode]) { toast('Kode predikat "' + r.kode + '" dipakai lebih dari sekali.', 'err'); return; }
      kodeSet[r.kode] = true;
      if (n === 0) adaNol = true;
      r.min = n;
    }
    if (!adaNol) { toast('Wajib ada satu predikat dengan nilai minimal 0.', 'err'); return; }

    list.sort(function (a, b) { return b.min - a.min; });

    var btn = $('btnSimpanAturan');
    loading(btn, true, 'Menyimpan...');
    api('saveSettings', { settings: { predikat_aturan: JSON.stringify(list) } })
      .then(function (res) {
        state.settings = res.settings || state.settings;
        toast('Aturan nilai tersimpan.', 'ok');
        renderAturanRows();
      })
      .catch(function (err) { toast(err.message, 'err'); })
      .then(function () { loading(btn, false); });
  }

  /* ============================ PAGE: SISWA ============================ */
  PAGES.siswa = {
    render: function () {
      return '<div class="panel">' +
        '<div class="panel-head"><h2>Data Siswa</h2><div class="toolbar">' +
        '<button class="btn" id="btnImportSiswa">Import Massal</button>' +
        '<button class="btn primary" id="btnAddSiswa">+ Tambah Siswa</button>' +
        '</div></div>' +
        '<div class="panel-body">' +
        '<label class="field grow"><span>Pencarian</span>' +
        '<input type="text" id="qSiswa" placeholder="Cari nama / NIS / kelas..."></label>' +
        '</div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Memuat data...</div></div></div>' +
        '</div>';
    },
    after: function () {
      $('btnAddSiswa').addEventListener('click', function () { formSiswa(null); });
      $('btnImportSiswa').addEventListener('click', formImportSiswa);
      $('qSiswa').addEventListener('input', renderSiswa);
      loadSiswa();
    }
  };

  var siswaCache = [];

  function loadSiswa() {
    api('listSiswa', { semua: true }).then(function (data) {
      siswaCache = data;
      renderSiswa();
    }).catch(function (err) {
      toast(err.message, 'err');
      $('tblWrap').innerHTML = '<div class="empty">Gagal memuat data.</div>';
    });
  }

  function renderSiswa() {
    var q = ($('qSiswa').value || '').toLowerCase();
    var rows = siswaCache.filter(function (s) {
      return !q || (s.nis + ' ' + (s.nisn || '') + ' ' + s.nama + ' ' + s.kelas).toLowerCase().indexOf(q) >= 0;
    });

    if (!rows.length) {
      $('tblWrap').innerHTML = '<div class="empty">Tidak ada data siswa.</div>';
      return;
    }

    var html = '<table class="data"><thead><tr><th class="num">No</th><th>NIS</th><th>NISN</th>' +
      '<th>Nama</th><th>Kelas</th><th>L/P</th><th>Status</th><th class="act">Aksi</th></tr></thead><tbody>';

    rows.forEach(function (s, i) {
      html += '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td>' + esc(s.nis) + '</td><td>' + esc(s.nisn) + '</td>' +
        '<td><b>' + esc(s.nama) + '</b></td><td>' + esc(s.kelas) + '</td>' +
        '<td>' + esc(s.jenis_kelamin) + '</td>' +
        '<td><span class="badge ' + (s.aktif ? 'on' : 'off') + '">' + (s.aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
        '<td class="act"><button class="btn small" data-edit="' + esc(s.nis) + '">Edit</button> ' +
        '<button class="btn small danger" data-del="' + esc(s.nis) + '">Hapus</button></td></tr>';
    });
    html += '</tbody></table>';
    $('tblWrap').innerHTML = html;

    $('tblWrap').querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        formSiswa(siswaCache.filter(function (s) { return s.nis === b.dataset.edit; })[0]);
      });
    });
    $('tblWrap').querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () { hapusSiswa(b.dataset.del); });
    });
  }

  function formSiswa(s) {
    var isNew = !s;
    s = s || { nis: '', nisn: '', nama: '', kelas: '', jenis_kelamin: 'L', aktif: true };

    openModal('<h3>' + (isNew ? 'Tambah Siswa' : 'Edit Siswa') + '</h3>' +
      '<label class="field"><span>NIS</span><input type="text" id="mNis" value="' + esc(s.nis) + '"' +
      (isNew ? '' : ' readonly') + '></label>' +
      '<label class="field"><span>NISN</span><input type="text" id="mNisn" value="' + esc(s.nisn) + '"></label>' +
      '<label class="field"><span>Nama Lengkap</span><input type="text" id="mNama" value="' + esc(s.nama) + '"></label>' +
      '<label class="field"><span>Kelas</span><input type="text" id="mKelas" value="' + esc(s.kelas) + '" placeholder="cth: 7A"></label>' +
      '<label class="field"><span>Jenis Kelamin</span><select id="mJK">' +
      '<option value="L"' + (s.jenis_kelamin === 'L' ? ' selected' : '') + '>Laki-laki</option>' +
      '<option value="P"' + (s.jenis_kelamin === 'P' ? ' selected' : '') + '>Perempuan</option></select></label>' +
      '<label class="checkline"><input type="checkbox" id="mAktif"' + (s.aktif ? ' checked' : '') + '> Siswa aktif</label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Simpan</button></div>');

    $('mCancel').addEventListener('click', closeModal);
    $('mSave').addEventListener('click', function () {
      var data = {
        nis: $('mNis').value.trim(),
        nisn: $('mNisn').value.trim(),
        nama: $('mNama').value.trim(),
        kelas: $('mKelas').value.trim(),
        jenis_kelamin: $('mJK').value,
        aktif: $('mAktif').checked
      };
      if (!data.nis || !data.nama) { toast('NIS dan Nama wajib diisi.', 'err'); return; }
      loading($('mSave'), true, 'Menyimpan...');
      api('saveSiswa', { siswa: data, baru: isNew }).then(function () {
        closeModal(); toast('Data siswa tersimpan.', 'ok'); loadSiswa(); refreshKelas();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  function hapusSiswa(nis) {
    if (!confirm('Hapus siswa dengan NIS ' + nis + '? Data nilai siswa ini juga akan dihapus.')) return;
    api('deleteSiswa', { nis: nis }).then(function () {
      toast('Siswa dihapus.', 'ok'); loadSiswa();
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  function formImportSiswa() {
    openModal('<h3>Import Massal Siswa</h3>' +
      '<p class="muted small">Salin data dari Excel dengan urutan kolom:<br>' +
      '<b>NIS, NISN, Nama, Kelas, L/P</b> (satu siswa per baris).</p>' +
      '<label class="field"><textarea id="mBulk" style="min-height:180px" ' +
      'placeholder="2401, 0091234567, Ahmad Fauzi, 7A, L&#10;2402, 0091234568, Siti Aminah, 7A, P"></textarea></label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Import</button></div>');

    $('mCancel').addEventListener('click', closeModal);
    $('mSave').addEventListener('click', function () {
      var lines = $('mBulk').value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) { toast('Belum ada data untuk diimport.', 'err'); return; }

      var items = lines.map(function (line) {
        var c = line.split(/\t|;|,/).map(function (x) { return x.trim(); });
        return { nis: c[0] || '', nisn: c[1] || '', nama: c[2] || '', kelas: c[3] || '', jenis_kelamin: (c[4] || 'L').toUpperCase()[0] };
      }).filter(function (x) { return x.nis && x.nama; });

      if (!items.length) { toast('Format data tidak dikenali.', 'err'); return; }
      loading($('mSave'), true, 'Mengimport...');
      api('importSiswa', { items: items }).then(function (r) {
        closeModal(); toast(r.inserted + ' siswa ditambahkan, ' + r.updated + ' diperbarui.', 'ok');
        loadSiswa(); refreshKelas();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  /* ========================== PAGE: MUATAN LOKAL ==================== */
  PAGES.ekstra = {
    render: function () {
      return '<div class="panel"><div class="panel-head"><h2>Daftar Muatan Lokal</h2>' +
        '<button class="btn primary" id="btnAddEkstra">+ Tambah</button></div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Memuat data...</div></div></div></div>';
    },
    after: function () {
      $('btnAddEkstra').addEventListener('click', function () { formEkstra(null); });
      loadEkstra();
    }
  };

  function loadEkstra() {
    api('listEkstra', { semua: true }).then(function (data) {
      if (!data.length) { $('tblWrap').innerHTML = '<div class="empty">Belum ada muatan lokal.</div>'; return; }

      var html = '<table class="data"><thead><tr><th class="num">No</th><th>Kode</th><th>Nama</th>' +
        '<th>Guru Pembina</th><th>Status</th><th class="act">Aksi</th></tr></thead><tbody>';
      data.forEach(function (e, i) {
        var pembina = (e.pembina || []).map(function (p) {
          return p.nama + (p.kelas ? ' (' + p.kelas + ')' : '');
        }).join(', ') || '-';
        html += '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(e.kode) + '</b></td>' +
          '<td>' + esc(e.nama) + '</td><td>' + esc(pembina) + '</td>' +
          '<td><span class="badge ' + (e.aktif ? 'on' : 'off') + '">' + (e.aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
          '<td class="act"><button class="btn small" data-edit="' + esc(e.kode) + '">Edit</button> ' +
          '<button class="btn small danger" data-del="' + esc(e.kode) + '">Hapus</button></td></tr>';
      });
      html += '</tbody></table>';
      $('tblWrap').innerHTML = html;

      $('tblWrap').querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function () { formEkstra(data.filter(function (x) { return x.kode === b.dataset.edit; })[0]); });
      });
      $('tblWrap').querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () { hapusEkstra(b.dataset.del); });
      });
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  function formEkstra(e) {
    var isNew = !e;
    e = e || { kode: '', nama: '', deskripsi: '', aktif: true, pembina: [] };

    var pembinaTxt = (e.pembina || []).map(function (p) {
      return p.nama + (p.kelas ? ' (' + p.kelas + ')' : '');
    }).join(', ');

    openModal('<h3>' + (isNew ? 'Tambah Muatan Lokal' : 'Edit Muatan Lokal') + '</h3>' +
      '<label class="field"><span>Kode (singkat, tanpa spasi)</span><input type="text" id="mKode" value="' +
      esc(e.kode) + '"' + (isNew ? '' : ' readonly') + ' placeholder="cth: ASWAJA"></label>' +
      '<label class="field"><span>Nama Muatan Lokal</span><input type="text" id="mNama" value="' + esc(e.nama) + '" placeholder="cth: Aswaja"></label>' +
      '<label class="field"><span>Keterangan</span><input type="text" id="mKet" value="' + esc(e.deskripsi) + '"></label>' +
      '<p class="muted small">Guru pembina: <b>' + (esc(pembinaTxt) || '-') + '</b><br>' +
      'Pembina diatur pada menu <b>Guru Pembina</b> (kolom Mulok &amp; Kelas), sehingga satu muatan lokal ' +
      'dapat dibina oleh beberapa guru dari rombel berbeda.</p>' +
      '<label class="checkline"><input type="checkbox" id="mAktif"' + (e.aktif ? ' checked' : '') + '> Aktif</label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Simpan</button></div>');

    $('mCancel').addEventListener('click', closeModal);
    $('mSave').addEventListener('click', function () {
      var data = {
        kode: $('mKode').value.trim().toUpperCase(),
        nama: $('mNama').value.trim(),
        deskripsi: $('mKet').value.trim(),
        aktif: $('mAktif').checked
      };
      if (!data.kode || !data.nama) { toast('Kode dan Nama wajib diisi.', 'err'); return; }
      loading($('mSave'), true, 'Menyimpan...');
      api('saveEkstra', { ekstra: data, baru: isNew }).then(function () {
        closeModal(); toast('Data muatan lokal tersimpan.', 'ok');
        refreshEkstra();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  function hapusEkstra(kode) {
    if (!confirm('Hapus muatan lokal "' + kode + '"? Data anggota dan nilai terkait juga akan dihapus.')) return;
    api('deleteEkstra', { kode: kode }).then(function () {
      toast('Muatan Lokal dihapus.', 'ok'); refreshEkstra();
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  /* ============================ PAGE: PEMBINA ========================== */
  PAGES.pembina = {
    render: function () {
      return '<div class="panel"><div class="panel-head"><h2>Akun Guru &amp; Administrator</h2>' +
        '<button class="btn primary" id="btnAddUser">+ Tambah Akun</button></div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Memuat data...</div></div></div></div>';
    },
    after: function () {
      $('btnAddUser').addEventListener('click', function () { formUser(null); });
      loadUsers();
    }
  };

  /** Tabel centang pemetaan tugas: baris = muatan lokal, kolom = kelas/rombel. */
  function pairMatrixHtml(pairsSet) {
    if (!state.ekstra.length || !state.kelas.length) {
      return '<p class="muted small">Lengkapi data <b>Muatan Lokal</b> dan <b>Kelas</b> ' +
        '(isi kolom Kelas pada menu Data Siswa) terlebih dahulu untuk mengatur pemetaan tugas.</p>';
    }
    var head = '<tr><th>Muatan Lokal</th>' + state.kelas.map(function (k) {
      return '<th style="text-align:center">' + esc(k) + '</th>';
    }).join('') + '</tr>';

    var body = state.ekstra.map(function (e) {
      var cells = state.kelas.map(function (k) {
        var key = e.kode + ':' + k;
        return '<td style="text-align:center"><input type="checkbox" class="mPair" value="' + esc(key) + '"' +
          (pairsSet.indexOf(key.toUpperCase()) >= 0 ? ' checked' : '') + '></td>';
      }).join('');
      return '<tr><td><b>' + esc(e.kode) + '</b></td>' + cells + '</tr>';
    }).join('');

    return '<div class="table-wrap" style="max-height:220px;overflow:auto">' +
      '<table class="data"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function loadUsers() {
    api('listUsers').then(function (data) {
      if (!data.length) { $('tblWrap').innerHTML = '<div class="empty">Belum ada akun.</div>'; return; }

      var html = '<table class="data"><thead><tr><th class="num">No</th><th>Username</th><th>Nama</th>' +
        '<th>Peran</th><th>Mulok yang Dibina</th><th>Kelas / Rombel</th><th>Pemetaan Tugas</th><th>Status</th><th class="act">Aksi</th></tr></thead><tbody>';
      data.forEach(function (u, i) {
        html += '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(u.username) + '</b></td>' +
          '<td>' + esc(u.nama) + '</td>' +
          '<td><span class="badge ' + (u.role === 'admin' ? 'admin' : 'pembina') + '">' +
          (u.role === 'admin' ? 'Administrator' : 'Guru Pembina') + '</span></td>' +
          '<td>' + esc(u.ekstra || '-') + '</td>' +
          '<td>' + esc(u.kelas || (u.role === 'admin' ? 'semua kelas' : '-')) + '</td>' +
          '<td>' + esc(u.pasangan || '-') + '</td>' +
          '<td><span class="badge ' + (u.aktif ? 'on' : 'off') + '">' + (u.aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
          '<td class="act"><button class="btn small" data-edit="' + esc(u.username) + '">Edit</button> ' +
          '<button class="btn small danger" data-del="' + esc(u.username) + '">Hapus</button></td></tr>';
      });
      html += '</tbody></table>';
      $('tblWrap').innerHTML = html;

      $('tblWrap').querySelectorAll('[data-edit]').forEach(function (b) {
        b.addEventListener('click', function () { formUser(data.filter(function (x) { return x.username === b.dataset.edit; })[0]); });
      });
      $('tblWrap').querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () { hapusUser(b.dataset.del); });
      });
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  function formUser(u) {
    var isNew = !u;
    u = u || { username: '', nama: '', role: 'pembina', ekstra: '', kelas: '', aktif: true };

    var cekEkstra = state.ekstra.map(function (e) { return e.kode; });
    var dipilih = String(u.ekstra || '').split(',').map(function (x) { return x.trim().toUpperCase(); });

    var cekKelas = state.kelas.slice();
    var dipilihKelas = String(u.kelas || '').split(',').map(function (x) { return x.trim().toUpperCase(); })
      .filter(function (k) { return cekKelas.indexOf(k) >= 0; });

    var pasanganSet = String(u.pasangan || '').split(',').map(function (x) { return x.trim().toUpperCase(); })
      .filter(function (x) { return x.indexOf(':') > 0; });

    openModal('<h3>' + (isNew ? 'Tambah Akun' : 'Edit Akun') + '</h3>' +
      '<label class="field"><span>Username</span><input type="text" id="mUser" value="' + esc(u.username) + '"' +
      (isNew ? '' : ' readonly') + '></label>' +
      '<label class="field"><span>Password ' + (isNew ? '' : '(kosongkan bila tidak diubah)') + '</span>' +
      '<input type="text" id="mPass" value="" placeholder="' + (isNew ? 'minimal 4 karakter' : 'biarkan kosong') + '"></label>' +
      '<label class="field"><span>Nama Lengkap</span><input type="text" id="mNama" value="' + esc(u.nama) + '"></label>' +
      '<label class="field"><span>Peran</span><select id="mRole">' +
      '<option value="pembina"' + (u.role === 'pembina' ? ' selected' : '') + '>Guru Pembina</option>' +
      '<option value="admin"' + (u.role === 'admin' ? ' selected' : '') + '>Administrator</option></select></label>' +
      '<label class="field"><span>Mulok yang Dibina</span>' +
      (cekEkstra.length
        ? cekEkstra.map(function (k) {
          return '<label class="checkline"><input type="checkbox" class="mEkstra" value="' + esc(k) + '"' +
            (dipilih.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(k) + '</label>';
        }).join('')
        : '<p class="muted small">Belum ada data muatan lokal.</p>') +
      '</label>' +
      '<label class="field"><span>Kelas / Rombel yang Diampu</span>' +
      (cekKelas.length
        ? cekKelas.map(function (k) {
          return '<label class="checkline"><input type="checkbox" class="mKelas" value="' + esc(k) + '"' +
            (dipilihKelas.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(k) + '</label>';
        }).join('') +
          '<p class="muted small">Guru hanya dapat melihat &amp; menilai siswa pada kelas yang dicentang. ' +
          'Kosongkan untuk akun Administrator (akses semua kelas).</p>'
        : '<p class="muted small">Belum ada data kelas. Isi dahulu kolom Kelas pada menu Data Siswa.</p>') +
      '</label>' +
      '<label class="field"><span>Pemetaan Tugas (Muatan Lokal \u00D7 Rombel)</span>' + pairMatrixHtml(pasanganSet) +
      '<p class="muted small">Centang sel untuk menetapkan <b>muatan lokal tertentu pada rombel tertentu</b> saja ' +
      '(contoh: ASWAJA untuk 7A). Bila ada sel dicentang, guru hanya dapat menilai mulok tersebut pada rombel ' +
      'yang dicentang. Bila tidak ada sel dicentang, guru dapat menilai semua kombinasi Muatan Lokal &amp; Kelas di atas.</p></label>' +
      '<label class="checkline"><input type="checkbox" id="mAktif"' + (u.aktif ? ' checked' : '') + '> Akun aktif</label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Simpan</button></div>');

    $('mCancel').addEventListener('click', closeModal);

    // Mencentang sel pemetaan otomatis mencentang Mulok & Kelas terkait.
    document.querySelectorAll('.mPair').forEach(function (c) {
      c.addEventListener('change', function () {
        if (!c.checked) return;
        var parts = c.value.split(':');
        document.querySelectorAll('.mEkstra').forEach(function (b) { if (b.value === parts[0]) b.checked = true; });
        document.querySelectorAll('.mKelas').forEach(function (b) { if (b.value === parts[1]) b.checked = true; });
      });
    });

    $('mSave').addEventListener('click', function () {
      var ekstra = [];
      document.querySelectorAll('.mEkstra:checked').forEach(function (c) { ekstra.push(c.value); });
      var kelas = [];
      document.querySelectorAll('.mKelas:checked').forEach(function (c) { kelas.push(c.value); });
      var pasangan = [];
      document.querySelectorAll('.mPair:checked').forEach(function (c) { pasangan.push(c.value); });

      var data = {
        username: $('mUser').value.trim().toLowerCase(),
        password: $('mPass').value,
        nama: $('mNama').value.trim(),
        role: $('mRole').value,
        ekstra: ekstra.join(','),
        kelas: kelas.join(','),
        pasangan: pasangan.join(','),
        aktif: $('mAktif').checked
      };
      if (!data.username || !data.nama) { toast('Username dan Nama wajib diisi.', 'err'); return; }
      if (isNew && data.password.length < 4) { toast('Password minimal 4 karakter.', 'err'); return; }

      loading($('mSave'), true, 'Menyimpan...');
      api('saveUser', { user: data, baru: isNew }).then(function () {
        closeModal(); toast('Akun tersimpan.', 'ok'); loadUsers();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  function hapusUser(username) {
    if (username === state.user.username) { toast('Anda tidak dapat menghapus akun sendiri.', 'err'); return; }
    if (!confirm('Hapus akun "' + username + '"?')) return;
    api('deleteUser', { username: username }).then(function () {
      toast('Akun dihapus.', 'ok'); loadUsers();
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  /* ============================ PAGE: ANGGOTA ========================== */
  PAGES.anggota = {
    render: function () {
      if (!state.ekstra.length) {
        return '<div class="panel"><div class="empty">Belum ada data muatan lokal.</div></div>';
      }
      return '<div class="panel">' +
        '<div class="panel-head"><h2>Anggota Muatan Lokal</h2>' +
        '<div class="toolbar">' +
        '<button class="btn" id="btnMassal">Daftarkan Massal per Rombel</button>' +
        '<button class="btn ok" id="btnSaveAnggota">Simpan Keanggotaan</button>' +
        '</div></div>' +
        '<div class="panel-body">' + filterBar() + '</div>' +
        '<div class="panel-body">' +
        '<label class="field"><span>Pencarian Siswa</span>' +
        '<input type="text" id="qAnggota" placeholder="Cari nama / NIS..."></label>' +
        '</div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Memuat data...</div></div></div></div>';
    },
    after: function () {
      if (!state.ekstra.length) return;
      $('btnMuat').addEventListener('click', function () { readFilter(); loadAnggota(); });
      $('btnMassal').addEventListener('click', formMassalAnggota);
      $('btnSaveAnggota').addEventListener('click', saveAnggota);
      $('qAnggota').addEventListener('input', renderAnggota);
      loadAnggota();
    }
  };

  /** Mendaftarkan seluruh siswa aktif satu rombel ke beberapa muatan lokal sekaligus. */
  function formMassalAnggota() {
    if (!state.kelas.length) {
      toast('Belum ada data kelas. Isi dahulu kolom Kelas pada menu Data Siswa.', 'err');
      return;
    }

    openModal('<h3>Daftarkan Massal per Rombel</h3>' +
      '<p class="muted small">Seluruh siswa <b>aktif</b> pada kelas yang dipilih akan didaftarkan ke ' +
      'muatan lokal tercentang. Keanggotaan yang sudah ada tidak diduplikasi.</p>' +
      '<label class="field"><span>Kelas / Rombel</span><select id="mBulkKelas">' +
      state.kelas.map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>Muatan Lokal</span>' +
      state.ekstra.map(function (e) {
        return '<label class="checkline"><input type="checkbox" class="mBulkEkstra" value="' + esc(e.kode) + '" checked> ' +
          esc(e.kode + ' - ' + e.nama) + '</label>';
      }).join('') +
      '</label>' +
      '<label class="field"><span>Tahun Ajaran</span><input type="text" id="mBulkTahun" value="' + esc(state.filter.tahun) + '"></label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Daftarkan</button></div>');

    $('mCancel').addEventListener('click', closeModal);
    $('mSave').addEventListener('click', function () {
      var kodeList = [];
      document.querySelectorAll('.mBulkEkstra:checked').forEach(function (c) { kodeList.push(c.value); });
      if (!kodeList.length) { toast('Pilih minimal satu muatan lokal.', 'err'); return; }

      loading($('mSave'), true, 'Memproses...');
      api('daftarMassal', {
        kelas: $('mBulkKelas').value,
        kode_list: kodeList,
        tahun_ajaran: $('mBulkTahun').value.trim() || CFG.TAHUN_AJARAN
      }).then(function (r) {
        closeModal();
        toast(r.ditambah + ' keanggotaan ditambahkan (' + r.siswa + ' siswa \u00D7 ' + r.ekstra + ' mulok).', 'ok');
        loadAnggota();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  var anggotaData = { siswa: [], terpilih: {} };

  function loadAnggota() {
    readFilter();
    if (!state.filter.kode) return;
    var btn = $('btnMuat');
    loading(btn, true, 'Memuat...');

    Promise.all([
      api('listSiswa'),
      api('listAnggota', { kode_ekstra: state.filter.kode, tahun_ajaran: state.filter.tahun })
    ]).then(function (res) {
      anggotaData.siswa = res[0];
      anggotaData.terpilih = {};
      res[1].forEach(function (a) { anggotaData.terpilih[String(a.nis)] = true; });
      renderAnggota();
    }).catch(function (err) { toast(err.message, 'err'); })
      .then(function () { loading(btn, false); });
  }

  function renderAnggota() {
    var q = ($('qAnggota').value || '').toLowerCase();
    var rows = anggotaData.siswa.filter(function (s) {
      if (state.filter.kelas && s.kelas !== state.filter.kelas) return false;
      return !q || (s.nis + ' ' + s.nama).toLowerCase().indexOf(q) >= 0;
    });

    if (!rows.length) { $('tblWrap').innerHTML = '<div class="empty">Tidak ada siswa.</div>'; return; }

    var html = '<table class="data"><thead><tr><th style="width:56px">Ikut</th><th>NIS</th>' +
      '<th>Nama</th><th>Kelas</th></tr></thead><tbody>';
    rows.forEach(function (s) {
      html += '<tr><td><input type="checkbox" class="chkAnggota" value="' + esc(s.nis) + '"' +
        (anggotaData.terpilih[String(s.nis)] ? ' checked' : '') + '></td>' +
        '<td>' + esc(s.nis) + '</td><td>' + esc(s.nama) + '</td><td>' + esc(s.kelas) + '</td></tr>';
    });
    html += '</tbody></table>';
    $('tblWrap').innerHTML = html;

    $('tblWrap').querySelectorAll('.chkAnggota').forEach(function (c) {
      c.addEventListener('change', function () {
        if (c.checked) anggotaData.terpilih[c.value] = true;
        else delete anggotaData.terpilih[c.value];
      });
    });
  }

  function saveAnggota() {
    readFilter();
    var nis = Object.keys(anggotaData.terpilih);
    var btn = $('btnSaveAnggota');
    loading(btn, true, 'Menyimpan...');
    api('saveAnggota', {
      kode_ekstra: state.filter.kode,
      tahun_ajaran: state.filter.tahun,
      nis_list: nis
    }).then(function (r) {
      toast('Keanggotaan disimpan (' + r.total + ' siswa).', 'ok');
    }).catch(function (err) { toast(err.message, 'err'); })
      .then(function () { loading(btn, false); });
  }

  /* =========================== PAGE: PENGATURAN ======================== */
  var SETTING_FIELDS = [
    { key: 'nama_sekolah', label: 'Nama Sekolah' },
    { key: 'alamat_sekolah', label: 'Alamat Sekolah' },
    { key: 'kota', label: 'Kota (untuk tanda tangan)' },
    { key: 'kepala_sekolah', label: 'Nama Kepala Sekolah' },
    { key: 'nip_kepala_sekolah', label: 'NIP Kepala Sekolah' },
    { key: 'tahun_ajaran', label: 'Tahun Ajaran Aktif', hint: 'cth: 2025/2026' },
    { key: 'semester', label: 'Semester Aktif', hint: 'Ganjil / Genap' },
    { key: 'tanggal_raport', label: 'Tanggal Rapor', hint: 'kosongkan untuk tanggal hari ini' }
  ];

  PAGES.pengaturan = {
    render: function () {
      return '<div class="panel"><div class="panel-head"><h2>Pengaturan Sekolah</h2>' +
        '<button class="btn primary" id="btnSaveSetting">Simpan Pengaturan</button></div>' +
        '<div class="panel-body"><div class="grid2">' +
        SETTING_FIELDS.map(function (f) {
          return '<label class="field"><span>' + esc(f.label) + '</span>' +
            '<input type="text" id="s_' + f.key + '" value="' + esc(state.settings[f.key] || '') + '"' +
            (f.hint ? ' placeholder="' + esc(f.hint) + '"' : '') + '></label>';
        }).join('') +
        '</div><p class="muted small">Data ini digunakan pada header dan tanda tangan raport cetak.</p></div></div>';
    },
    after: function () {
      $('btnSaveSetting').addEventListener('click', function () {
        var data = {};
        SETTING_FIELDS.forEach(function (f) { data[f.key] = $('s_' + f.key).value.trim(); });
        loading($('btnSaveSetting'), true, 'Menyimpan...');
        api('saveSettings', { settings: data }).then(function (r) {
          state.settings = r.settings;
          $('topSchool').textContent = state.settings.nama_sekolah || CFG.APP_TITLE;
          $('topYear').textContent = 'T.A. ' + (state.settings.tahun_ajaran || '-') +
            ' \u2022 Semester ' + (state.settings.semester || '-');
          toast('Pengaturan tersimpan.', 'ok');
        }).catch(function (err) { toast(err.message, 'err'); })
          .then(function () { loading($('btnSaveSetting'), false); });
      });
    }
  };

  /* ------------------------------ Refresh ------------------------------ */
  function refreshEkstra() {
    api('listEkstra').then(function (list) {
      state.ekstra = list;
      if (!state.ekstra.some(function (e) { return e.kode === state.filter.kode; })) {
        state.filter.kode = state.ekstra.length ? state.ekstra[0].kode : '';
      }
      renderPage();
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  function refreshKelas() {
    api('bootstrap').then(function (data) {
      state.kelas = data.kelas || [];
      state.ekstra = data.ekstra || state.ekstra;
    }).catch(function () { });
  }

  /* ------------------------------- Boot -------------------------------- */
  $('loginTitle').textContent = CFG.APP_TITLE;
  document.title = CFG.APP_TITLE;

  if (state.token) {
    api('bootstrap').then(function (data) {
      state.user = data.user;
      state.settings = data.settings || {};
      state.ekstra = data.ekstra || [];
      state.kelas = data.kelas || [];
      state.filter.tahun = state.settings.tahun_ajaran || CFG.TAHUN_AJARAN;
      state.filter.semester = state.settings.semester || CFG.SEMESTER[0];
      state.filter.kode = state.ekstra.length ? state.ekstra[0].kode : '';
      $('view-login').hidden = true;
      $('view-app').hidden = false;
      $('topSchool').textContent = state.settings.nama_sekolah || CFG.APP_TITLE;
      $('topYear').textContent = 'T.A. ' + (state.settings.tahun_ajaran || '-') +
        ' \u2022 Semester ' + (state.settings.semester || '-');
      $('topUser').textContent = state.user.nama + ' \u2022 ' +
        (state.user.role === 'admin' ? 'Administrator' : 'Guru Pembina');
      state.page = 'penilaian';
      renderPage();
    }).catch(function () { logout(); });
  } else {
    logout();
  }

  /* Modal klik di luar kotak = tutup */
  $('modalBack').addEventListener('click', function (e) {
    if (e.target === $('modalBack')) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeModal();
  });

  /* Kelas bantu untuk grid form pengaturan */
  var styleEl = document.createElement('style');
  styleEl.textContent = '.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0 16px}';
  document.head.appendChild(styleEl);

})();
