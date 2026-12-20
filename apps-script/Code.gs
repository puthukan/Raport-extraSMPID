/**
 * =========================================================================
 *  RAPORT EKSTRAKURIKULER - Backend Google Apps Script
 *  Database: Google Spreadsheet (script ini di-ikat / bound ke spreadsheet)
 * =========================================================================
 *
 *  LANGKAH PEMASANGAN
 *  1. Buat Google Spreadsheet baru, beri nama mis. "DB Raport Ekstrakurikuler".
 *  2. Menu: Ekstensi > Apps Script. Hapus isi Code.gs, tempel file ini.
 *  3. Simpan, lalu jalankan fungsi `setup` sekali (pilih di dropdown lalu Run).
 *     Izinkan akses saat diminta. Ini akan membuat sheet + akun admin awal.
 *  4. Deploy > New deployment > Type: Web app
 *       - Execute as : Me
 *       - Who has access : Anyone
 *     Salin "Web app URL" (berakhiran /exec).
 *  5. Tempel URL tersebut ke file config.js pada bagian API_URL.
 *
 *  AKUN AWAL: username `admin` / password `admin123`  -> segera ubah!
 * =========================================================================
 */

/* ------------------------------- Konstanta ------------------------------ */
var SHEET = {
  USERS: 'Users',
  EKSTRA: 'Ekstrakurikuler',
  SISWA: 'Siswa',
  ANGGOTA: 'Anggota',
  NILAI: 'Nilai',
  SETTINGS: 'Settings'
};

var HEADERS = {
  Users: ['username', 'password', 'nama', 'role', 'ekstra', 'aktif', 'kelas', 'pasangan'],
  Ekstrakurikuler: ['kode', 'nama', 'pembina_username', 'deskripsi', 'aktif'],
  Siswa: ['nis', 'nisn', 'nama', 'kelas', 'jenis_kelamin', 'aktif'],
  Anggota: ['id', 'nis', 'kode_ekstra', 'tahun_ajaran'],
  Nilai: ['id', 'nis', 'kode_ekstra', 'tahun_ajaran', 'semester', 'predikat', 'deskripsi', 'updated_at', 'updated_by'],
  Settings: ['key', 'value']
};

var PREDIKAT_VALID = ['A', 'B', 'C', 'D'];
var SESSION_TTL = 21600; // 6 jam (detik)

var SETTING_DEFAULTS = {
  nama_sekolah: 'SMP NEGERI 1 CONTOH',
  alamat_sekolah: 'Jl. Pendidikan No. 1, Kabupaten Contoh, Provinsi Contoh',
  kota: 'Contoh',
  kepala_sekolah: '',
  nip_kepala_sekolah: '',
  tahun_ajaran: '2025/2026',
  semester: 'Ganjil',
  tanggal_raport: ''
};

/* ------------------------------ Entrypoint ------------------------------ */
function doGet(e) {
  return jsonOut_({ ok: true, data: { message: 'Raport Ekstrakurikuler API aktif.' } });
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return jsonOut_(handle_(req));
  } catch (err) {
    return jsonOut_({ ok: false, error: String((err && err.message) || err), code: 'SERVER' });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ok_(data) { return { ok: true, data: data }; }
function fail_(msg, code) { return { ok: false, error: msg, code: code || 'ERROR' }; }

/* --------------------------------- Router ------------------------------- */
function handle_(req) {
  var action = req.action;
  var p = req.payload || {};

  if (action === 'ping') return ok_({ time: new Date().toISOString() });
  if (action === 'login') return login_(p);

  var user = getSession_(req.token);
  if (!user) return fail_('Sesi berakhir. Silakan login ulang.', 'AUTH');

  switch (action) {
    case 'logout':      return logout_(req.token);
    case 'bootstrap':   return ok_(bootstrap_(user));

    /* --- baca data --- */
    case 'listSiswa':   return ok_(listSiswa_(user, p));
    case 'listEkstra':  return ok_(listEkstra_(user, p));
    case 'listAnggota': return ok_(listAnggota_(user, p));
    case 'listNilai':   return ok_(listNilai_(user, p));
    case 'raportSiswa': return raportSiswa_(user, p);

    /* --- tulis data (pembina & admin) --- */
    case 'saveNilai':     return saveNilai_(user, p);
    case 'saveAnggota':   return saveAnggota_(user, p);
    case 'daftarMassal':  return daftarMassal_(user, p);

    /* --- khusus admin --- */
    case 'listUsers':    return admin_(user) || ok_(listUsers_());
    case 'saveUser':     return admin_(user) || saveUser_(user, p);
    case 'deleteUser':   return admin_(user) || deleteUser_(user, p);
    case 'saveSiswa':    return admin_(user) || saveSiswa_(p);
    case 'importSiswa':  return admin_(user) || importSiswa_(p);
    case 'deleteSiswa':  return admin_(user) || deleteSiswa_(p);
    case 'saveEkstra':   return admin_(user) || saveEkstra_(p);
    case 'deleteEkstra': return admin_(user) || deleteEkstra_(p);
    case 'saveSettings': return admin_(user) || saveSettings_(p);

    default:
      return fail_('Aksi tidak dikenal: ' + action, 'UNKNOWN');
  }
}

/* --------------------------------- Auth --------------------------------- */
function login_(p) {
  var username = String(p.username || '').trim().toLowerCase();
  var password = String(p.password || '');

  if (!username || !password) return fail_('Username dan password wajib diisi.', 'VALID');

  var users = readTable_(SHEET.USERS);
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username).trim().toLowerCase() === username) { found = users[i]; break; }
  }
  if (!found) return fail_('Username tidak ditemukan.', 'AUTH');
  if (String(found.password) !== password) return fail_('Password salah.', 'AUTH');
  if (!isTrue_(found.aktif)) return fail_('Akun Anda tidak aktif. Hubungi administrator.', 'AUTH');

  var user = {
    username: String(found.username).trim().toLowerCase(),
    nama: String(found.nama),
    role: String(found.role || 'pembina').trim().toLowerCase(),
    ekstra: normalizeKode_(found.ekstra),
    kelas: normalizeKode_(found.kelas),
    pasangan: normalizePasangan_(found.pasangan).join(',')
  };

  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('sess_' + token, JSON.stringify(user), SESSION_TTL);
  return ok_({ token: token, user: user });
}

function logout_(token) {
  CacheService.getScriptCache().remove('sess_' + token);
  return ok_(true);
}

function getSession_(token) {
  if (!token) return null;
  var raw = CacheService.getScriptCache().get('sess_' + token);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function admin_(user) {
  return user.role === 'admin' ? null : fail_('Hanya administrator yang dapat melakukan aksi ini.', 'FORBIDDEN');
}

/** null = akses semua ekstra; array = daftar kode yang boleh diakses */
function allowedEkstra_(user) {
  if (user.role === 'admin') return null;
  return normalizeKode_(user.ekstra).split(',').filter(String);
}

function bolehAkses_(user, kode) {
  var allowed = allowedEkstra_(user);
  if (allowed === null) return true;
  return allowed.indexOf(String(kode).trim().toUpperCase()) >= 0;
}

/** null = akses semua kelas (admin); array = daftar kelas/rombel yang diampu */
function allowedKelas_(user) {
  if (user.role === 'admin') return null;
  return normalizeList_(user.kelas);
}

function bolehKelas_(user, kelas) {
  var allowed = allowedKelas_(user);
  if (allowed === null) return true;
  var k = String(kelas == null ? '' : kelas).trim().toUpperCase();
  if (!k) return false;
  return allowed.indexOf(k) >= 0;
}

/** Daftar pasangan "KODE:KELAS" yang diampu guru. null = tidak memakai pemetaan pasangan. */
function allowedPasangan_(user) {
  if (user.role === 'admin') return null;
  var pairs = normalizePasangan_(user.pasangan);
  return pairs.length ? pairs : null;
}

/**
 * Pembatasan TEPAT per pasangan ekstrakurikuler–rombel.
 * Bila guru memiliki pemetaan pasangan (mis. "ASWAJA:7A"), ia hanya boleh mengakses
 * ekstrakurikuler tersebut pada rombel tersebut. Bila tidak ada pemetaan, aturan lama
 * (ekstra & kelas terpisah) tetap berlaku agar data lama tetap kompatibel.
 */
function bolehPasangan_(user, kode, kelas) {
  var pairs = allowedPasangan_(user);
  if (pairs === null) return bolehAkses_(user, kode) && bolehKelas_(user, kelas);

  var k = String(kode == null ? '' : kode).trim().toUpperCase();
  var c = String(kelas == null ? '' : kelas).trim().toUpperCase();
  if (!k || !c) return false;
  return pairs.indexOf(k + ':' + c) >= 0;
}

/** Mengambil kode ekstrakurikuler unik dari daftar pasangan. */
function kodeDariPasangan_(pairs) {
  var out = [];
  pairs.forEach(function (p) {
    var k = p.substring(0, p.indexOf(':'));
    if (k && out.indexOf(k) < 0) out.push(k);
  });
  return out;
}

/** Mengambil rombel unik dari daftar pasangan. */
function kelasDariPasangan_(pairs) {
  var out = [];
  pairs.forEach(function (p) {
    var c = p.substring(p.indexOf(':') + 1);
    if (c && out.indexOf(c) < 0) out.push(c);
  });
  return out;
}

/* ------------------------------ Bootstrap -------------------------------- */
function bootstrap_(user) {
  var settings = getSettings_();
  var ekstra = listEkstra_(user, {}) || [];

  var siswa = readTable_(SHEET.SISWA).filter(function (s) { return isTrue_(s.aktif); });
  var kelas = [];
  siswa.forEach(function (s) {
    var k = String(s.kelas || '').trim();
    if (!k || kelas.indexOf(k) >= 0) return;
    if (!bolehKelas_(user, k)) return;   // guru hanya melihat rombel yang diampu
    kelas.push(k);
  });
  kelas.sort(function (a, b) { return a.localeCompare(b, 'id', { numeric: true }); });

  return { user: user, settings: settings, ekstra: ekstra, kelas: kelas };
}

/* ------------------------------- Pembacaan ------------------------------- */
function listSiswa_(user, p) {
  var onlyActive = !(p && p.semua === true);
  return readTable_(SHEET.SISWA).map(function (s) {
    return {
      nis: String(s.nis),
      nisn: String(s.nisn || ''),
      nama: String(s.nama || ''),
      kelas: String(s.kelas || ''),
      jenis_kelamin: String(s.jenis_kelamin || ''),
      aktif: isTrue_(s.aktif)
    };
  }).filter(function (s) {
    if (onlyActive && !s.aktif) return false;
    return bolehKelas_(user, s.kelas);
  }).sort(function (a, b) { return (a.kelas + a.nama).localeCompare(b.kelas + b.nama, 'id'); });
}

function listEkstra_(user, p) {
  var onlyActive = !(p && p.semua === true);

  // Pembina diambil dari sheet Users (satu guru bisa membina beberapa ekstra & beberapa rombel),
  // sehingga satu ekstrakurikuler dapat memiliki lebih dari satu pembina.
  var pembinaByKode = {};
  readTable_(SHEET.USERS).forEach(function (u) {
    var username = String(u.username).trim().toLowerCase();
    var nama = String(u.nama || '');
    var kelas = normalizeList_(u.kelas).join(', ');
    if (!nama) return;
    normalizeList_(u.ekstra).forEach(function (k) {
      if (!pembinaByKode[k]) pembinaByKode[k] = [];
      pembinaByKode[k].push({ username: username, nama: nama, kelas: kelas });
    });
  });

  var allowed = allowedEkstra_(user);
  return readTable_(SHEET.EKSTRA).map(function (e) {
    var kode = String(e.kode).trim().toUpperCase();
    return {
      kode: kode,
      nama: String(e.nama || ''),
      pembina: pembinaByKode[kode] || [],
      deskripsi: String(e.deskripsi || ''),
      aktif: isTrue_(e.aktif)
    };
  }).filter(function (e) {
    if (onlyActive && !e.aktif) return false;
    if (allowed === null) return true;
    return allowed.indexOf(e.kode) >= 0;
  }).sort(function (a, b) { return a.kode.localeCompare(b.kode); });
}

function listAnggota_(user, p) {
  var kode = String(p.kode_ekstra || '').trim().toUpperCase();
  var tahun = String(p.tahun_ajaran || '').trim();
  if (kode && !bolehAkses_(user, kode)) return [];

  var kelasSiswa = mapKelasSiswa_();

  return readTable_(SHEET.ANGGOTA).filter(function (a) {
    var k = String(a.kode_ekstra).trim().toUpperCase();
    if (kode && k !== kode) return false;
    if (tahun && String(a.tahun_ajaran).trim() !== tahun) return false;
    return bolehPasangan_(user, k, kelasSiswa[String(a.nis).trim()]);
  }).map(function (a) {
    return { nis: String(a.nis), kode_ekstra: String(a.kode_ekstra).trim().toUpperCase(), tahun_ajaran: String(a.tahun_ajaran) };
  });
}

function listNilai_(user, p) {
  var kode = String(p.kode_ekstra || '').trim().toUpperCase();
  var tahun = String(p.tahun_ajaran || '').trim();
  var semester = String(p.semester || '').trim();

  var siswa = {};
  readTable_(SHEET.SISWA).forEach(function (s) { siswa[String(s.nis)] = String(s.nama || ''); });
  var ekstra = {};
  readTable_(SHEET.EKSTRA).forEach(function (e) { ekstra[String(e.kode).trim().toUpperCase()] = String(e.nama || ''); });
  var kelasSiswa = mapKelasSiswa_();

  return readTable_(SHEET.NILAI).filter(function (n) {
    var k = String(n.kode_ekstra).trim().toUpperCase();
    if (kode && k !== kode) return false;
    if (tahun && String(n.tahun_ajaran).trim() !== tahun) return false;
    if (semester && String(n.semester).trim() !== semester) return false;
    return bolehPasangan_(user, k, kelasSiswa[String(n.nis).trim()]);
  }).map(function (n) {
    var k = String(n.kode_ekstra).trim().toUpperCase();
    return {
      nis: String(n.nis),
      nama: siswa[String(n.nis)] || '',
      kode_ekstra: k,
      nama_ekstra: ekstra[k] || k,
      tahun_ajaran: String(n.tahun_ajaran),
      semester: String(n.semester),
      predikat: String(n.predikat || '').toUpperCase(),
      deskripsi: String(n.deskripsi || ''),
      updated_at: String(n.updated_at || '')
    };
  });
}

function raportSiswa_(user, p) {
  var nis = String(p.nis || '').trim();
  var tahun = String(p.tahun_ajaran || '').trim();
  var semester = String(p.semester || '').trim();
  if (!nis) return fail_('NIS wajib diisi.', 'VALID');

  var s = null;
  readTable_(SHEET.SISWA).forEach(function (row) { if (String(row.nis) === nis) s = row; });
  if (!s) return fail_('Siswa dengan NIS ' + nis + ' tidak ditemukan.', 'NOTFOUND');
  if (!bolehKelas_(user, s.kelas)) return fail_('Anda tidak berhak mengakses raport siswa kelas ' + String(s.kelas || '-') + '.', 'FORBIDDEN');

  var ekstraNama = {};
  readTable_(SHEET.EKSTRA).forEach(function (e) { ekstraNama[String(e.kode).trim().toUpperCase()] = String(e.nama || ''); });

  var nilai = listNilai_(user, { tahun_ajaran: tahun, semester: semester }).filter(function (n) {
    return n.nis === nis && n.predikat;
  }).map(function (n) {
    return {
      kode_ekstra: n.kode_ekstra,
      nama_ekstra: ekstraNama[n.kode_ekstra] || n.kode_ekstra,
      predikat: n.predikat,
      deskripsi: n.deskripsi
    };
  });

  return ok_({
    siswa: {
      nis: String(s.nis),
      nisn: String(s.nisn || ''),
      nama: String(s.nama || ''),
      kelas: String(s.kelas || '')
    },
    settings: getSettings_(),
    tahun_ajaran: tahun,
    semester: semester,
    nilai: nilai
  });
}

/* -------------------------------- Penulisan ------------------------------- */
function saveNilai_(user, p) {
  var items = p.items || [];
  if (!items.length) return ok_({ saved: 0 });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    var sheet = getSheet_(SHEET.NILAI);
    var rows = readTable_(SHEET.NILAI);
    var map = {};
    rows.forEach(function (r) { map[String(r.id)] = r.__row; });

    var nisValid = {};
    readTable_(SHEET.SISWA).forEach(function (s) { nisValid[String(s.nis).trim()] = true; });
    var kelasSiswa = mapKelasSiswa_();

    var saved = 0;
    var toDelete = [];

    items.forEach(function (it) {
      var nis = String(it.nis || '').trim();
      var kode = String(it.kode_ekstra || '').trim().toUpperCase();
      var tahun = String(it.tahun_ajaran || '').trim();
      var semester = String(it.semester || '').trim();
      var predikat = String(it.predikat || '').trim().toUpperCase();
      var deskripsi = String(it.deskripsi || '').trim();

      if (!nis || !kode || !tahun || !semester) return;
      if (!nisValid[nis]) throw new Error('NIS ' + nis + ' tidak terdaftar pada data siswa.');
      if (!bolehPasangan_(user, kode, kelasSiswa[nis])) {
        throw new Error('Anda tidak berhak menilai ekstrakurikuler ' + kode + ' pada kelas ' + (kelasSiswa[nis] || '-') + '.');
      }
      if (predikat && PREDIKAT_VALID.indexOf(predikat) < 0) throw new Error('Predikat tidak valid: ' + predikat + '.');

      var id = nis + '|' + kode + '|' + tahun + '|' + semester;

      if (!predikat && !deskripsi) {
        if (map[id]) toDelete.push(map[id]);
        return;
      }

      var payload = {
        id: id, nis: nis, kode_ekstra: kode, tahun_ajaran: tahun, semester: semester,
        predikat: predikat, deskripsi: deskripsi,
        updated_at: new Date().toISOString(),
        updated_by: user.username
      };

      if (map[id]) {
        updateRow_(SHEET.NILAI, map[id], payload);
      } else {
        appendRow_(SHEET.NILAI, payload);
      }
      saved++;
    });

    if (toDelete.length) deleteRows_(SHEET.NILAI, toDelete);
    return ok_({ saved: saved, deleted: toDelete.length });
  } finally {
    lock.releaseLock();
  }
}

function saveAnggota_(user, p) {
  var kode = String(p.kode_ekstra || '').trim().toUpperCase();
  var tahun = String(p.tahun_ajaran || '').trim();
  var nisList = (p.nis_list || []).map(function (n) { return String(n).trim(); }).filter(String);

  if (!kode || !tahun) return fail_('Ekstrakurikuler dan tahun ajaran wajib diisi.', 'VALID');
  if (!bolehAkses_(user, kode)) return fail_('Anda tidak berhak mengubah anggota ekstrakurikuler ini.', 'FORBIDDEN');

  var kelasSiswa = mapKelasSiswa_();

  // Guru hanya boleh mengelola siswa pada rombel yang diampu untuk ekstrakurikuler ini.
  for (var j = 0; j < nisList.length; j++) {
    if (!bolehPasangan_(user, kode, kelasSiswa[nisList[j]])) {
      return fail_('Siswa dengan NIS ' + nisList[j] + ' berada di luar rombel yang Anda ampu untuk ekstrakurikuler ' + kode + '.', 'FORBIDDEN');
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rows = readTable_(SHEET.ANGGOTA);
    var hapus = [];
    rows.forEach(function (a) {
      if (String(a.kode_ekstra).trim().toUpperCase() !== kode) return;
      if (String(a.tahun_ajaran).trim() !== tahun) return;
      // Guru hanya mengganti keanggotaan siswa rombelnya; rombel lain dibiarkan utuh.
      if (!bolehPasangan_(user, kode, kelasSiswa[String(a.nis).trim()])) return;
      hapus.push(a.__row);
    });
    if (hapus.length) deleteRows_(SHEET.ANGGOTA, hapus);

    nisList.forEach(function (nis) {
      appendRow_(SHEET.ANGGOTA, {
        id: nis + '|' + kode + '|' + tahun,
        nis: nis,
        kode_ekstra: kode,
        tahun_ajaran: tahun
      });
    });

    return ok_({ total: nisList.length });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Mendaftarkan seluruh siswa aktif pada satu rombel (kelas) ke beberapa
 * ekstrakurikuler sekaligus. Baris yang sudah ada dilewati (tidak diduplikasi).
 */
function daftarMassal_(user, p) {
  var kelas = String(p.kelas || '').trim();
  var tahun = String(p.tahun_ajaran || '').trim();
  var kodeList = (p.kode_list || []).map(function (k) { return String(k).trim().toUpperCase(); }).filter(String);

  if (!kelas || !tahun || !kodeList.length) {
    return fail_('Kelas, tahun ajaran, dan minimal satu ekstrakurikuler wajib dipilih.', 'VALID');
  }
  for (var i = 0; i < kodeList.length; i++) {
    if (!bolehPasangan_(user, kodeList[i], kelas)) {
      return fail_('Anda tidak berhak mendaftarkan ekstrakurikuler ' + kodeList[i] + ' pada kelas ' + kelas + '.', 'FORBIDDEN');
    }
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var kelasKunci = kelas.toUpperCase();
    var nisKelas = [];
    readTable_(SHEET.SISWA).forEach(function (s) {
      if (!isTrue_(s.aktif)) return;
      if (String(s.kelas || '').trim().toUpperCase() !== kelasKunci) return;
      nisKelas.push(String(s.nis).trim());
    });
    if (!nisKelas.length) return fail_('Tidak ada siswa aktif di kelas ' + kelas + '.', 'NOTFOUND');

    var sudahAda = {};
    readTable_(SHEET.ANGGOTA).forEach(function (a) {
      sudahAda[String(a.nis).trim() + '|' + String(a.kode_ekstra).trim().toUpperCase() + '|' + String(a.tahun_ajaran).trim()] = true;
    });

    var ditambah = 0;
    kodeList.forEach(function (kode) {
      nisKelas.forEach(function (nis) {
        var id = nis + '|' + kode + '|' + tahun;
        if (sudahAda[id]) return;
        appendRow_(SHEET.ANGGOTA, { id: id, nis: nis, kode_ekstra: kode, tahun_ajaran: tahun });
        sudahAda[id] = true;
        ditambah++;
      });
    });

    return ok_({ kelas: kelas, siswa: nisKelas.length, ekstra: kodeList.length, ditambah: ditambah });
  } finally {
    lock.releaseLock();
  }
}

function listUsers_() {
  return readTable_(SHEET.USERS).map(function (u) {
    return {
      username: String(u.username).trim().toLowerCase(),
      nama: String(u.nama || ''),
      role: String(u.role || 'pembina').trim().toLowerCase(),
      ekstra: String(u.ekstra || ''),
      kelas: String(u.kelas || ''),
      pasangan: String(u.pasangan || ''),
      aktif: isTrue_(u.aktif)
    };
  });
}

function saveUser_(user, p) {
  var d = p.user || {};
  var username = String(d.username || '').trim().toLowerCase();
  var nama = String(d.nama || '').trim();
  if (!username || !nama) return fail_('Username dan nama wajib diisi.', 'VALID');

  var pasangan = normalizePasangan_(d.pasangan);
  var ekstra = normalizeKode_(d.ekstra);
  var kelas = normalizeKode_(d.kelas);
  // Bila pemetaan pasangan diisi, selaraskan kolom ekstra & kelas agar konsisten.
  if (pasangan.length) {
    ekstra = kodeDariPasangan_(pasangan).join(',');
    kelas = kelasDariPasangan_(pasangan).join(',');
  }

  var rows = readTable_(SHEET.USERS);
  var target = null;
  rows.forEach(function (r) { if (String(r.username).trim().toLowerCase() === username) target = r; });

  if (p.baru && target) return fail_('Username "' + username + '" sudah dipakai.', 'DUPLICATE');
  if (!p.baru && !target) return fail_('Akun tidak ditemukan.', 'NOTFOUND');

  if (target) {
    var payload = {
      nama: nama,
      role: String(d.role || 'pembina').trim().toLowerCase(),
      ekstra: ekstra,
      kelas: kelas,
      pasangan: pasangan.join(','),
      aktif: d.aktif === true
    };
    if (String(d.password || '').length) payload.password = String(d.password);
    updateRow_(SHEET.USERS, target.__row, payload);
  } else {
    appendRow_(SHEET.USERS, {
      username: username,
      password: String(d.password || ''),
      nama: nama,
      role: String(d.role || 'pembina').trim().toLowerCase(),
      ekstra: ekstra,
      aktif: d.aktif === true,
      kelas: kelas,
      pasangan: pasangan.join(',')
    });
  }
  return ok_(true);
}

function deleteUser_(user, p) {
  var username = String(p.username || '').trim().toLowerCase();
  if (username === user.username) return fail_('Anda tidak dapat menghapus akun sendiri.', 'VALID');

  var rows = readTable_(SHEET.USERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].username).trim().toLowerCase() === username) {
      deleteRows_(SHEET.USERS, [rows[i].__row]);
      return ok_(true);
    }
  }
  return fail_('Akun tidak ditemukan.', 'NOTFOUND');
}

function saveSiswa_(p) {
  var d = p.siswa || {};
  var nis = String(d.nis || '').trim();
  if (!nis) return fail_('NIS wajib diisi.', 'VALID');

  var rows = readTable_(SHEET.SISWA);
  var target = null;
  rows.forEach(function (r) { if (String(r.nis).trim() === nis) target = r; });

  var payload = {
    nisn: String(d.nisn || '').trim(),
    nama: String(d.nama || '').trim(),
    kelas: String(d.kelas || '').trim(),
    jenis_kelamin: String(d.jenis_kelamin || 'L').trim().toUpperCase(),
    aktif: d.aktif === true
  };

  if (target) updateRow_(SHEET.SISWA, target.__row, payload);
  else appendRow_(SHEET.SISWA, { nis: nis, nisn: payload.nisn, nama: payload.nama, kelas: payload.kelas, jenis_kelamin: payload.jenis_kelamin, aktif: payload.aktif });

  return ok_(true);
}

function importSiswa_(p) {
  var items = p.items || [];
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = getSheet_(SHEET.SISWA);
    var rows = readTable_(SHEET.SISWA);
    var map = {};
    rows.forEach(function (r) { map[String(r.nis).trim()] = r.__row; });

    var inserted = 0, updated = 0;
    items.forEach(function (it) {
      var nis = String(it.nis || '').trim();
      var nama = String(it.nama || '').trim();
      if (!nis || !nama) return;

      var payload = {
        nis: nis,
        nisn: String(it.nisn || '').trim(),
        nama: nama,
        kelas: String(it.kelas || '').trim(),
        jenis_kelamin: String(it.jenis_kelamin || 'L').trim().toUpperCase(),
        aktif: true
      };
      if (map[nis]) { updateRow_(SHEET.SISWA, map[nis], payload); updated++; }
      else { appendRow_(SHEET.SISWA, payload); map[nis] = sh.getLastRow(); inserted++; }
    });
    return ok_({ inserted: inserted, updated: updated });
  } finally {
    lock.releaseLock();
  }
}

function deleteSiswa_(p) {
  var nis = String(p.nis || '').trim();
  var rows = readTable_(SHEET.SISWA);
  var target = null;
  rows.forEach(function (r) { if (String(r.nis).trim() === nis) target = r; });
  if (!target) return fail_('Siswa tidak ditemukan.', 'NOTFOUND');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    deleteRows_(SHEET.SISWA, [target.__row]);

    var hapusAnggota = [], hapusNilai = [];
    readTable_(SHEET.ANGGOTA).forEach(function (a) { if (String(a.nis).trim() === nis) hapusAnggota.push(a.__row); });
    readTable_(SHEET.NILAI).forEach(function (n) { if (String(n.nis).trim() === nis) hapusNilai.push(n.__row); });
    if (hapusAnggota.length) deleteRows_(SHEET.ANGGOTA, hapusAnggota);
    if (hapusNilai.length) deleteRows_(SHEET.NILAI, hapusNilai);
    return ok_(true);
  } finally {
    lock.releaseLock();
  }
}

function saveEkstra_(p) {
  var d = p.ekstra || {};
  var kode = String(d.kode || '').trim().toUpperCase();
  if (!kode) return fail_('Kode ekstrakurikuler wajib diisi.', 'VALID');

  var rows = readTable_(SHEET.EKSTRA);
  var target = null;
  rows.forEach(function (r) { if (String(r.kode).trim().toUpperCase() === kode) target = r; });

  if (p.baru && target) return fail_('Kode "' + kode + '" sudah dipakai.', 'DUPLICATE');
  if (!p.baru && !target) return fail_('Ekstrakurikuler tidak ditemukan.', 'NOTFOUND');

  var payload = {
    nama: String(d.nama || '').trim(),
    deskripsi: String(d.deskripsi || '').trim(),
    aktif: d.aktif === true
  };

  if (target) updateRow_(SHEET.EKSTRA, target.__row, payload);
  else appendRow_(SHEET.EKSTRA, { kode: kode, nama: payload.nama, deskripsi: payload.deskripsi, aktif: payload.aktif });

  return ok_(true);
}

function deleteEkstra_(p) {
  var kode = String(p.kode || '').trim().toUpperCase();
  var rows = readTable_(SHEET.EKSTRA);
  var target = null;
  rows.forEach(function (r) { if (String(r.kode).trim().toUpperCase() === kode) target = r; });
  if (!target) return fail_('Ekstrakurikuler tidak ditemukan.', 'NOTFOUND');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    deleteRows_(SHEET.EKSTRA, [target.__row]);

    var hapusAnggota = [], hapusNilai = [];
    readTable_(SHEET.ANGGOTA).forEach(function (a) { if (String(a.kode_ekstra).trim().toUpperCase() === kode) hapusAnggota.push(a.__row); });
    readTable_(SHEET.NILAI).forEach(function (n) { if (String(n.kode_ekstra).trim().toUpperCase() === kode) hapusNilai.push(n.__row); });
    if (hapusAnggota.length) deleteRows_(SHEET.ANGGOTA, hapusAnggota);
    if (hapusNilai.length) deleteRows_(SHEET.NILAI, hapusNilai);
    return ok_(true);
  } finally {
    lock.releaseLock();
  }
}

function saveSettings_(p) {
  var data = p.settings || {};
  var sheet = getSheet_(SHEET.SETTINGS);
  var rows = readTable_(SHEET.SETTINGS);
  var map = {};
  rows.forEach(function (r) { map[String(r.key)] = r.__row; });

  Object.keys(data).forEach(function (k) {
    var v = String(data[k] == null ? '' : data[k]);
    if (map[k]) updateRow_(SHEET.SETTINGS, map[k], { value: v });
    else appendRow_(SHEET.SETTINGS, { key: k, value: v });
  });

  return ok_({ settings: getSettings_() });
}

function getSettings_() {
  var out = {};
  Object.keys(SETTING_DEFAULTS).forEach(function (k) { out[k] = SETTING_DEFAULTS[k]; });
  readTable_(SHEET.SETTINGS).forEach(function (r) {
    var k = String(r.key || '').trim();
    if (k) out[k] = String(r.value == null ? '' : r.value);
  });
  return out;
}

/* ---------------------------- Helper spreadsheet ------------------------- */
function getSS_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Script ini harus di-ikat (bound) ke sebuah Google Spreadsheet.');
  return ss;
}

function getSheet_(name) {
  var ss = getSS_();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Menyesuaikan baris judul (header) dengan daftar kolom terbaru, termasuk
 *  penambahan kolom baru pada spreadsheet yang sudah pernah dibuat. */
function ensureHeaders_(name) {
  var sh = getSheet_(name);
  var headers = HEADERS[name];
  var current = sh.getLastRow() === 0 ? [] : sh.getRange(1, 1, 1, headers.length).getValues()[0];

  var sama = current.length === headers.length;
  if (sama) {
    for (var i = 0; i < headers.length; i++) {
      if (String(current[i]) !== headers[i]) { sama = false; break; }
    }
  }
  if (!sama) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
}

function readTable_(name) {
  var sh = getSheet_(name);
  var headers = HEADERS[name];
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];

  var values = sh.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var kosong = true;
    for (var c = 0; c < row.length; c++) { if (String(row[c]).trim() !== '') { kosong = false; break; } }
    if (kosong) continue;

    var obj = { __row: i + 2 };
    for (var h = 0; h < headers.length; h++) obj[headers[h]] = row[h];
    out.push(obj);
  }
  return out;
}

function appendRow_(name, obj) {
  var sh = getSheet_(name);
  sh.appendRow(HEADERS[name].map(function (h) {
    return obj[h] === undefined || obj[h] === null ? '' : obj[h];
  }));
}

function updateRow_(name, rowIndex, obj) {
  var sh = getSheet_(name);
  var headers = HEADERS[name];
  var current = sh.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    if (obj[h] !== undefined) current[i] = obj[h];
  });
  sh.getRange(rowIndex, 1, 1, headers.length).setValues([current]);
}

function deleteRows_(name, rowIndexes) {
  if (!rowIndexes || !rowIndexes.length) return;
  var sh = getSheet_(name);
  rowIndexes.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
}

/* --------------------------------- Utils -------------------------------- */
function isTrue_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  return ['true', '1', 'ya', 'yes', 'y', 'aktif'].indexOf(s) >= 0;
}

function normalizeList_(v) {
  return String(v == null ? '' : v)
    .split(',')
    .map(function (x) { return x.trim().toUpperCase(); })
    .filter(String);
}

function normalizeKode_(v) {
  return normalizeList_(v).join(',');
}

/** Menormalkan daftar pasangan "KODE:KELAS" (dipisah koma) menjadi array huruf besar. */
function normalizePasangan_(v) {
  return String(v == null ? '' : v)
    .split(',')
    .map(function (x) { return x.trim().toUpperCase(); })
    .filter(function (x) { return x.indexOf(':') > 0; });
}

/** Peta NIS -> kelas, dipakai untuk membatasi akses guru per rombel. */
function mapKelasSiswa_() {
  var out = {};
  readTable_(SHEET.SISWA).forEach(function (s) {
    out[String(s.nis).trim()] = String(s.kelas || '');
  });
  return out;
}

/* --------------------------------- Setup -------------------------------- */
/**
 * Jalankan fungsi ini SATU KALI untuk menyiapkan sheet, data contoh,
 * dan akun administrator awal.
 */
function setup() {
  var ss = getSS_();

  Object.keys(HEADERS).forEach(function (name) { ensureHeaders_(name); });

  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);

  /* Akun admin awal */
  if (readTable_(SHEET.USERS).length === 0) {
    appendRow_(SHEET.USERS, {
      username: 'admin', password: 'admin123', nama: 'Administrator',
      role: 'admin', ekstra: '', aktif: true
    });
  }

  /* Pengaturan awal */
  if (readTable_(SHEET.SETTINGS).length === 0) {
    Object.keys(SETTING_DEFAULTS).forEach(function (k) {
      appendRow_(SHEET.SETTINGS, { key: k, value: SETTING_DEFAULTS[k] });
    });
  }

  /* Contoh ekstrakurikuler */
  if (readTable_(SHEET.EKSTRA).length === 0) {
    [
      { kode: 'PRAMUKA', nama: 'Pramuka' },
      { kode: 'PMR', nama: 'Palang Merah Remaja' },
      { kode: 'ROHIS', nama: 'Rohis / Keagamaan' }
    ].forEach(function (e) {
      appendRow_(SHEET.EKSTRA, { kode: e.kode, nama: e.nama, pembina_username: '', deskripsi: '', aktif: true });
    });
  }

  SpreadsheetApp.getActive().toast('Setup selesai. Akun awal: admin / admin123', 'Raport Ekstrakurikuler', 8);
}
