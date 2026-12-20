/* =========================================================================
   Raport Ekstrakurikuler - Frontend (vanilla JS)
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

  function todayID() {
    var d = new Date();
    var bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return d.getDate() + ' ' + bulan[d.getMonth()] + ' ' + d.getFullYear();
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
      { id: 'ekstra', icon: '\u2691', label: 'Ekstrakurikuler' },
      { id: 'pembina', icon: '\u2691', label: 'Guru Pembina' },
      { id: 'anggota', icon: '\u2714', label: 'Anggota Ekstra' },
      { id: 'pengaturan', icon: '\u2699', label: 'Pengaturan' }
    ],
    pembina: [
      { id: 'penilaian', icon: '\u270E', label: 'Input Nilai' },
      { id: 'anggota', icon: '\u2714', label: 'Anggota Ekstra' }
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

  function predikatOptions(selected) {
    return '<option value="">-</option>' + CFG.PREDIKAT.map(function (p) {
      return '<option value="' + esc(p.kode) + '"' + (p.kode === selected ? ' selected' : '') + '>' +
        esc(p.kode + ' (' + p.label + ')') + '</option>';
    }).join('');
  }

  function filterBar() {
    var kode = state.filter.kode;
    return '<div class="toolbar">' +
      '<label class="field"><span>Ekstrakurikuler</span>' +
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
        return '<div class="panel"><div class="empty">Belum ada data ekstrakurikuler.<br>' +
          (state.user.role === 'admin' ? 'Tambahkan pada menu <b>Ekstrakurikuler</b> terlebih dahulu.' : 'Hubungi administrator.') +
          '</div></div>';
      }
      if (state.user.role !== 'admin' && !state.kelas.length) {
        return '<div class="panel"><div class="empty">Akun Anda belum diberi <b>Kelas / Rombel</b>.<br>' +
          'Hubungi administrator untuk mengatur kelas yang Anda ampu pada menu <b>Guru Pembina</b>.</div></div>';
      }
      return '' +
        '<div class="panel">' +
        '<div class="panel-head"><h2>Input Nilai Ekstrakurikuler</h2>' +
        '<div class="toolbar">' +
        '<button class="btn ok" id="btnCetakSemua">Cetak Semua</button>' +
        '<button class="btn ok" id="btnUnduhPdf">Unduh PDF</button>' +
        '<button class="btn" id="btnExportNilai">Export CSV</button>' +
        '<button class="btn primary" id="btnSimpanNilai">Simpan Semua</button>' +
        '</div></div>' +
        '<div class="panel-body">' + filterBar() + '</div>' +
        '</div>' +
        '<div class="panel">' +
        '<div class="panel-head"><h2>Daftar Nilai</h2><span class="muted small" id="infoRows">Tekan "Muat Data"</span></div>' +
        '<div class="panel-body flush"><div class="table-wrap" id="tblWrap">' +
        '<div class="empty">Pilih ekstrakurikuler lalu tekan <b>Muat Data</b>.</div>' +
        '</div></div></div>';
    },
    after: function () {
      var btnMuat = $('btnMuat');
      if (btnMuat) {
        btnMuat.addEventListener('click', loadNilai);
        $('btnSimpanNilai').addEventListener('click', saveNilai);
        $('btnExportNilai').addEventListener('click', exportNilai);
        $('btnCetakSemua').addEventListener('click', cetakSemua);
        $('btnUnduhPdf').addEventListener('click', unduhPdfSemua);
        loadNilai();
      }
    }
  };

  function loadNilai() {
    var btn = $('btnMuat');
    readFilter();
    if (!state.filter.kode) { toast('Pilih ekstrakurikuler terlebih dahulu.', 'err'); return; }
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
      wrap.innerHTML = '<div class="empty">Belum ada siswa yang terdaftar pada ekstrakurikuler ini.<br>' +
        'Tambahkan pada menu <b>Anggota Ekstra</b>.</div>';
      $('infoRows').textContent = '0 siswa';
      return;
    }

    var html = '<table class="data"><thead><tr>' +
      '<th class="num">No</th><th>NIS</th><th>Nama Siswa</th><th>Kelas</th>' +
      '<th style="width:150px">Predikat</th><th>Deskripsi Capaian</th><th class="act">Aksi</th>' +
      '</tr></thead><tbody>';

    nilaiRows.forEach(function (r, i) {
      html += '<tr data-nis="' + esc(r.nis) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td>' + esc(r.nis) + '</td>' +
        '<td><b>' + esc(r.nama) + '</b></td>' +
        '<td>' + esc(r.kelas) + '</td>' +
        '<td><select class="pred">' + predikatOptions(r.predikat) + '</select></td>' +
        '<td><textarea class="desc" placeholder="Deskripsi capaian...">' + esc(r.deskripsi) + '</textarea></td>' +
        '<td class="act"><button class="btn small" data-print="' + esc(r.nis) + '">Cetak</button> ' +
        '<button class="btn small" data-pdf="' + esc(r.nis) + '">PDF</button></td>' +
        '</tr>';
    });
    html += '</tbody></table>';

    wrap.innerHTML = html;
    $('infoRows').textContent = nilaiRows.length + ' siswa';

    wrap.querySelectorAll('[data-print]').forEach(function (b) {
      b.addEventListener('click', function () { cetakRaport(b.dataset.print); });
    });
    wrap.querySelectorAll('[data-pdf]').forEach(function (b) {
      b.addEventListener('click', function () { unduhPdfSiswa(b.dataset.pdf); });
    });
  }

  function collectNilai() {
    var items = [];
    document.querySelectorAll('#tblWrap tbody tr').forEach(function (tr) {
      var pred = tr.querySelector('.pred').value;
      var desc = tr.querySelector('.desc').value.trim();
      items.push({
        nis: tr.dataset.nis,
        kode_ekstra: state.filter.kode,
        tahun_ajaran: state.filter.tahun,
        semester: state.filter.semester,
        predikat: pred,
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
    var rows = [['No', 'NIS', 'Nama', 'Kelas', 'Ekstrakurikuler', 'Tahun Ajaran', 'Semester', 'Predikat', 'Deskripsi']];
    var ekstra = state.ekstra.filter(function (e) { return e.kode === state.filter.kode; })[0];
    var namaEkstra = ekstra ? ekstra.nama : state.filter.kode;

    collectNilai().forEach(function (it, i) {
      var r = nilaiRows[i];
      rows.push([i + 1, it.nis, r.nama, r.kelas, namaEkstra, state.filter.tahun, state.filter.semester,
        it.predikat, it.deskripsi]);
    });

    downloadCSV('nilai_' + state.filter.kode + '_' + state.filter.semester + '_' +
      state.filter.tahun.replace('/', '-') + '.csv', rows);
    toast('File CSV berhasil dibuat.', 'ok');
  }

  /* ============================== CETAK RAPORT ========================= */
  function buildRaportHtml(d) {
    var st = d.settings || {};
    var nilai = d.nilai || [];
    var body = nilai.length ? nilai.map(function (n, i) {
      return '<tr><td style="text-align:center">' + (i + 1) + '</td>' +
        '<td>' + esc(n.nama_ekstra || n.kode_ekstra) + '</td>' +
        '<td style="text-align:center"><b>' + esc(n.predikat || '-') + '</b></td>' +
        '<td>' + esc(n.deskripsi || '-') + '</td></tr>';
    }).join('') : '<tr><td colspan="4" style="text-align:center">Belum ada data nilai</td></tr>';

    return '<div class="raport">' +
      '<div class="rp-head">' +
      '<div class="rp-school">' + esc(st.nama_sekolah || '-') + '</div>' +
      '<div class="rp-addr">' + esc(st.alamat_sekolah || '') + '</div>' +
      '</div>' +
      '<div class="rp-title">LAPORAN HASIL BELAJAR EKSTRAKURIKULER</div>' +
      '<table class="rp-ident">' +
      '<tr><td class="k">Nama Peserta Didik</td><td class="s">:</td><td><b>' + esc(d.siswa.nama) + '</b></td></tr>' +
      '<tr><td class="k">NIS / NISN</td><td class="s">:</td><td>' + esc(d.siswa.nis) + ' / ' + esc(d.siswa.nisn || '-') + '</td></tr>' +
      '<tr><td class="k">Kelas</td><td class="s">:</td><td>' + esc(d.siswa.kelas) + '</td></tr>' +
      '<tr><td class="k">Tahun Ajaran</td><td class="s">:</td><td>' + esc(d.tahun_ajaran) + '</td></tr>' +
      '<tr><td class="k">Semester</td><td class="s">:</td><td>' + esc(d.semester) + '</td></tr>' +
      '</table>' +
      '<table class="rp-table"><thead><tr>' +
      '<th style="width:40px">No</th><th style="width:170px">Ekstrakurikuler</th>' +
      '<th style="width:90px">Predikat</th><th>Deskripsi Capaian</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table>' +
      '<div class="rp-foot">' +
      '<div class="box"><div>Mengetahui,</div><div>Orang Tua/Wali</div>' +
      '<div class="space"></div><div>................................................</div></div>' +
      '<div class="box"><div>' + esc(st.kota || '') + ', ' + esc(st.tanggal_raport || todayID()) + '</div>' +
      '<div>Kepala Sekolah</div><div class="space"></div>' +
      '<div><b><u>' + esc(st.kepala_sekolah || '................................') + '</u></b><br>' +
      'NIP. ' + esc(st.nip_kepala_sekolah || '................................') + '</div></div>' +
      '</div>' +
      '</div>';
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
      doPrint([buildRaportHtml(data)]);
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
          predikat: n.predikat,
          deskripsi: n.deskripsi
        });
      });

      return nilaiRows.map(function (r) {
        var s = siswaMap[String(r.nis)] || {};
        return buildRaportHtml({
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
        });
      });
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

  /** Membuat berkas PDF dari satu atau beberapa HTML raport lalu mengunduhnya.
      Tiap raport digambar sendiri-sendiri ke kanvas (menghindari batas tinggi
      kanvas dan masalah kloning pada pustaka html2pdf) lalu diletakkan sebagai
      halaman pada satu berkas PDF. */
  function generatePdf(htmlList, filename) {
    var h2c = window.html2canvas;
    var JsPDF = window.jspdf && window.jspdf.jsPDF;
    if (typeof h2c !== 'function' || !JsPDF) {
      toast('Pustaka PDF belum termuat. Periksa koneksi internet lalu muat ulang halaman.', 'err');
      return;
    }

    var namaFile = String(filename || 'raport.pdf').replace(/[\\/:*?"<>|]+/g, '-');

    // Area render harus berada di dalam viewport, jika tidak html2canvas
    // menghasilkan kanvas kosong.
    var holder = document.createElement('div');
    holder.id = 'pdfRenderArea';
    holder.style.cssText = 'position:absolute;left:0;top:0;width:794px;' +
      'background:#ffffff;z-index:9998;';
    document.body.appendChild(holder);

    var tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;top:8px;left:8px;z-index:9999;' +
      'background:#111827;color:#fff;padding:6px 10px;border-radius:6px;font-size:12px;';
    tip.textContent = 'Menyiapkan PDF...';
    document.body.appendChild(tip);

    // Geser ke atas dulu: html2canvas memakai koordinat viewport, sehingga bila
    // halaman sedang di-scroll hasil tangkapan bisa berupa halaman kosong.
    var posX = window.scrollX, posY = window.scrollY;
    window.scrollTo(0, 0);

    var pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    var lebarHalaman = pdf.internal.pageSize.getWidth();
    var tinggiHalaman = pdf.internal.pageSize.getHeight();
    var margin = 10;
    var lebarMaks = lebarHalaman - margin * 2;
    var tinggiMaks = tinggiHalaman - margin * 2;

    function bersihkan() {
      if (holder.parentNode) holder.parentNode.removeChild(holder);
      if (tip.parentNode) tip.parentNode.removeChild(tip);
      window.scrollTo(posX, posY);
    }

    function gambarKe(idx) {
      if (idx >= htmlList.length) {
        pdf.save(namaFile);
        bersihkan();
        toast('PDF berhasil diunduh.', 'ok');
        return;
      }

      tip.textContent = 'Menyiapkan PDF ' + (idx + 1) + '/' + htmlList.length + '...';
      holder.innerHTML = htmlList[idx];

      // Beri kesempatan browser menata layout sebelum ditangkap.
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          h2c(holder, {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            scrollX: 0,
            scrollY: 0,
            windowWidth: document.documentElement.clientWidth,
            width: holder.scrollWidth,
            height: holder.scrollHeight
          }).then(function (canvas) {
            var rasio = Math.min(lebarMaks / canvas.width, tinggiMaks / canvas.height);
            var w = canvas.width * rasio;
            var h = canvas.height * rasio;
            if (idx > 0) pdf.addPage();
            pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG',
              (lebarHalaman - w) / 2, margin, w, h);
            gambarKe(idx + 1);
          }).catch(function (err) {
            bersihkan();
            toast('Gagal membuat PDF: ' + ((err && err.message) || err), 'err');
          });
        });
      });
    }

    try {
      gambarKe(0);
    } catch (err) {
      bersihkan();
      toast('Gagal membuat PDF: ' + ((err && err.message) || err), 'err');
    }
  }

  function namaFilePdf(label) {
    return 'raport_' + label + '_' + state.filter.semester + '_' +
      state.filter.tahun.replace('/', '-') + '.pdf';
  }

  function unduhPdfSemua() {
    if (!nilaiRows.length) { toast('Tidak ada data untuk diunduh.', 'err'); return; }
    toast('Menyiapkan ' + nilaiRows.length + ' raport ke PDF...');
    ambilSemuaRaport().then(function (hasil) {
      if (!hasil.length) { toast('Tidak ada raport yang bisa diunduh.', 'err'); return; }
      generatePdf(hasil, namaFilePdf(state.filter.kode));
    }).catch(function (err) { toast(err.message, 'err'); });
  }

  function unduhPdfSiswa(nis) {
    var r = nilaiRows.filter(function (x) { return x.nis === nis; })[0] || {};
    toast('Menyiapkan PDF...');
    api('raportSiswa', {
      nis: nis,
      tahun_ajaran: state.filter.tahun,
      semester: state.filter.semester
    }).then(function (data) {
      generatePdf([buildRaportHtml(data)], namaFilePdf(r.nama || nis));
    }).catch(function (err) { toast(err.message, 'err'); });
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

  /* ========================== PAGE: EKSTRAKURIKULER ==================== */
  PAGES.ekstra = {
    render: function () {
      return '<div class="panel"><div class="panel-head"><h2>Daftar Ekstrakurikuler</h2>' +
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
      if (!data.length) { $('tblWrap').innerHTML = '<div class="empty">Belum ada ekstrakurikuler.</div>'; return; }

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

    openModal('<h3>' + (isNew ? 'Tambah Ekstrakurikuler' : 'Edit Ekstrakurikuler') + '</h3>' +
      '<label class="field"><span>Kode (singkat, tanpa spasi)</span><input type="text" id="mKode" value="' +
      esc(e.kode) + '"' + (isNew ? '' : ' readonly') + ' placeholder="cth: ASWAJA"></label>' +
      '<label class="field"><span>Nama Ekstrakurikuler</span><input type="text" id="mNama" value="' + esc(e.nama) + '" placeholder="cth: Aswaja"></label>' +
      '<label class="field"><span>Keterangan</span><input type="text" id="mKet" value="' + esc(e.deskripsi) + '"></label>' +
      '<p class="muted small">Guru pembina: <b>' + (esc(pembinaTxt) || '-') + '</b><br>' +
      'Pembina diatur pada menu <b>Guru Pembina</b> (kolom Ekstra &amp; Kelas), sehingga satu ekstrakurikuler ' +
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
        closeModal(); toast('Data ekstrakurikuler tersimpan.', 'ok');
        refreshEkstra();
      }).catch(function (err) { toast(err.message, 'err'); loading($('mSave'), false); });
    });
  }

  function hapusEkstra(kode) {
    if (!confirm('Hapus ekstrakurikuler "' + kode + '"? Data anggota dan nilai terkait juga akan dihapus.')) return;
    api('deleteEkstra', { kode: kode }).then(function () {
      toast('Ekstrakurikuler dihapus.', 'ok'); refreshEkstra();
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

  /** Tabel centang pemetaan tugas: baris = ekstrakurikuler, kolom = kelas/rombel. */
  function pairMatrixHtml(pairsSet) {
    if (!state.ekstra.length || !state.kelas.length) {
      return '<p class="muted small">Lengkapi data <b>Ekstrakurikuler</b> dan <b>Kelas</b> ' +
        '(isi kolom Kelas pada menu Data Siswa) terlebih dahulu untuk mengatur pemetaan tugas.</p>';
    }
    var head = '<tr><th>Ekstrakurikuler</th>' + state.kelas.map(function (k) {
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
        '<th>Peran</th><th>Ekstra yang Dibina</th><th>Kelas / Rombel</th><th>Pemetaan Tugas</th><th>Status</th><th class="act">Aksi</th></tr></thead><tbody>';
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
      '<label class="field"><span>Ekstra yang Dibina</span>' +
      (cekEkstra.length
        ? cekEkstra.map(function (k) {
          return '<label class="checkline"><input type="checkbox" class="mEkstra" value="' + esc(k) + '"' +
            (dipilih.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(k) + '</label>';
        }).join('')
        : '<p class="muted small">Belum ada data ekstrakurikuler.</p>') +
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
      '<label class="field"><span>Pemetaan Tugas (Ekstrakurikuler \u00D7 Rombel)</span>' + pairMatrixHtml(pasanganSet) +
      '<p class="muted small">Centang sel untuk menetapkan <b>ekstrakurikuler tertentu pada rombel tertentu</b> saja ' +
      '(contoh: ASWAJA untuk 7A). Bila ada sel dicentang, guru hanya dapat menilai ekstra tersebut pada rombel ' +
      'yang dicentang. Bila tidak ada sel dicentang, guru dapat menilai semua kombinasi Ekstra &amp; Kelas di atas.</p></label>' +
      '<label class="checkline"><input type="checkbox" id="mAktif"' + (u.aktif ? ' checked' : '') + '> Akun aktif</label>' +
      '<div class="modal-actions"><button class="btn" id="mCancel">Batal</button>' +
      '<button class="btn primary" id="mSave">Simpan</button></div>');

    $('mCancel').addEventListener('click', closeModal);

    // Mencentang sel pemetaan otomatis mencentang Ekstra & Kelas terkait.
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
        return '<div class="panel"><div class="empty">Belum ada data ekstrakurikuler.</div></div>';
      }
      return '<div class="panel">' +
        '<div class="panel-head"><h2>Anggota Ekstrakurikuler</h2>' +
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

  /** Mendaftarkan seluruh siswa aktif satu rombel ke beberapa ekstrakurikuler sekaligus. */
  function formMassalAnggota() {
    if (!state.kelas.length) {
      toast('Belum ada data kelas. Isi dahulu kolom Kelas pada menu Data Siswa.', 'err');
      return;
    }

    openModal('<h3>Daftarkan Massal per Rombel</h3>' +
      '<p class="muted small">Seluruh siswa <b>aktif</b> pada kelas yang dipilih akan didaftarkan ke ' +
      'ekstrakurikuler tercentang. Keanggotaan yang sudah ada tidak diduplikasi.</p>' +
      '<label class="field"><span>Kelas / Rombel</span><select id="mBulkKelas">' +
      state.kelas.map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(k) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>Ekstrakurikuler</span>' +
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
      if (!kodeList.length) { toast('Pilih minimal satu ekstrakurikuler.', 'err'); return; }

      loading($('mSave'), true, 'Memproses...');
      api('daftarMassal', {
        kelas: $('mBulkKelas').value,
        kode_list: kodeList,
        tahun_ajaran: $('mBulkTahun').value.trim() || CFG.TAHUN_AJARAN
      }).then(function (r) {
        closeModal();
        toast(r.ditambah + ' keanggotaan ditambahkan (' + r.siswa + ' siswa \u00D7 ' + r.ekstra + ' ekstra).', 'ok');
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
    { key: 'tanggal_raport', label: 'Tanggal Raport', hint: 'kosongkan untuk tanggal hari ini' }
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
