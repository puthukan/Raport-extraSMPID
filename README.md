# Raport Ekstrakurikuler

Aplikasi web untuk mengelola **nilai raport ekstrakurikuler** di sekolah.

- **Tampilan web (frontend):** HTML + CSS + JavaScript murni, tanpa build tool. Dihosting gratis lewat **GitHub Pages**.
- **Database:** **Google Spreadsheet** (tanpa server database sendiri).
- **Penghubung:** **Google Apps Script** yang di-deploy sebagai Web App (REST API sederhana).

```
Browser (GitHub Pages)
        │  POST JSON (action + token)
        ▼
Google Apps Script Web App  ──►  Google Spreadsheet (sheet: Users, Siswa, Ekstrakurikuler, Anggota, Nilai, Settings)
```

---

## Fitur

- Login multi-user dengan peran **Administrator** dan **Guru Pembina**.
- **Input Nilai**: pilih ekstrakurikuler, kelas, semester, tahun ajaran → isi predikat (A/B/C/D) + deskripsi capaian.
- **Data Siswa**: tambah/edit/hapus + **import massal** dari Excel (copy-paste).
- **Ekstrakurikuler**: kelola daftar ekstra + guru pembina.
- **Anggota Ekstra**: daftarkan siswa ke ekstrakurikuler per tahun ajaran.
- **Akun Guru & Administrator**: kelola user dan hak akses ekstra yang dibina.
- **Pengaturan Sekolah**: nama sekolah, alamat, kepala sekolah, tahun ajaran, semester, dsb.
- **Cetak Raport**: cetak per siswa atau sekaligus semua siswa (layout raport, siap print A4).
- **Export CSV** daftar nilai.

---

## Struktur Proyek

```
06_Raport-SMPID/
├─ index.html              # Halaman utama (login + shell aplikasi)
├─ app.js                  # Logika frontend & pemanggilan API
├─ style.css               # Tampilan aplikasi & gaya cetak raport
├─ config.js               # KONFIGURASI: URL Web App Apps Script  ← WAJIB DIISI
├─ .nojekyll               # Agar GitHub Pages tidak memproses dengan Jekyll
├─ .github/
│  └─ workflows/
│     └─ deploy-pages.yml  # Workflow auto-deploy ke GitHub Pages
└─ apps-script/
   ├─ Code.gs              # Backend (tempel ke Apps Script)
   └─ appsscript.json      # Manifest Apps Script
```

---

## Langkah Pemasangan

### 1. Siapkan Database (Google Spreadsheet)

1. Buat Google Spreadsheet baru, beri nama mis. `DB Raport Ekstrakurikuler`.
2. Sheet dan header akan dibuat **otomatis** pada langkah berikutnya (fungsi `setup`).

### 2. Pasang Backend (Google Apps Script)

1. Di Spreadsheet: menu **Ekstensi → Apps Script**.
2. Hapus isi `Code.gs` bawaan, lalu **tempel seluruh isi** [apps-script/Code.gs](apps-script/Code.gs).
3. Ganti isi `appsscript.json` bila perlu (aktifkan **Project Settings → tampilkan manifes**), sesuaikan dengan [apps-script/appsscript.json](apps-script/appsscript.json).
4. Simpan, lalu pilih fungsi **`setup`** di dropdown dan klik **Run** (izinkan akses saat diminta).
   Sheet + akun admin awal + data contoh ekstrakurikuler akan dibuat.
5. **Deploy → New deployment → Type: Web app**
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
6. Salin **Web app URL** (berakhiran `/exec`).

> **Akun awal:** username `admin` / password `admin123` — **segera ubah setelah login.**

### 3. Hubungkan Frontend ke Backend

Buka [config.js](config.js) dan tempel URL Web App tadi:

```js
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycb.../exec',
  ...
};
```

### 4. Publikasikan Tampilan Web (GitHub Pages)

Proyek ini sudah dilengkapi workflow **GitHub Actions** ([deploy-pages.yml](.github/workflows/deploy-pages.yml)) yang akan **deploy otomatis setiap push ke branch `main`**. Pilih salah satu cara berikut:

**Cara A — Otomatis lewat GitHub Actions (disarankan):**

1. Buat repository baru di GitHub dan push proyek ini (lihat bagian **Git & GitHub** di bawah).
2. Di repository: **Settings → Pages**.
3. Bagian **Build and deployment** → *Source*: pilih **GitHub Actions**.
4. Setiap `git push` ke `main` akan menjalankan workflow dan mempublikasikan situs otomatis. Pantau prosesnya di tab **Actions**.

**Cara B — Langsung dari branch:**

1. Buat repository baru di GitHub dan push proyek ini.
2. Di repository: **Settings → Pages** → *Source*: **Deploy from a branch**.
3. Pilih *Branch* **main** dan folder **/ (root)**, lalu **Save**.

Setelah aktif (cara A atau B), aplikasi dapat diakses di
`https://<username>.github.io/<nama-repo>/`.

---

## Git & GitHub

Proyek ini menggunakan branch utama `main`.

### Membuat repository baru & push pertama kali

```bash
git init
git add .
git commit -m "Initial commit: Raport Ekstrakurikuler"

# Buat repo baru di github.com, lalu:
git branch -M main
git remote add origin https://github.com/<username>/<nama-repo>.git
git push -u origin main
```

### Alur kerja selanjutnya

```bash
git add .
git commit -m "deskripsi perubahan"
git push
```

> File `.gitignore` sudah disiapkan untuk mengecualikan file OS/editor dan `.clasp.json`.

---

## Catatan Keamanan

- Web App di-deploy sebagai **Anyone** agar dapat diakses dari browser. Perlindungan akses dilakukan oleh **login + token sesi** di dalam aplikasi (token disimpan di `CacheService`, berlaku 6 jam).
- Password pengguna untuk saat ini disimpan sebagai teks biasa di sheet `Users`. Untuk keamanan lebih kuat, disarankan:
  - Batasi akses Spreadsheet hanya untuk akun sekolah yang berwenang.
  - Gunakan password yang kuat dan berbeda untuk tiap guru pembina.
  - (Opsional pengembangan lanjutan) ganti penyimpanan password menjadi hash (mis. `SHA-256 + salt`).
- URL Web App pada `config.js` bersifat publik dan memang harus begitu (tidak berisi rahasia), namun jangan membagikannya ke pihak yang tidak berkepentingan.

---

## Troubleshooting

| Masalah | Kemungkinan penyebab / solusi |
|---|---|
| "Tidak dapat menghubungi server" | `API_URL` di `config.js` belum diisi / salah. Pastikan berakhiran `/exec`. |
| "Sesi berakhir. Silakan login ulang." | Token kedaluwarsa (6 jam) — login kembali. |
| Perubahan `Code.gs` tidak berlaku | Harus **Deploy → Manage deployments → Edit → Version: New version**. |
| Data tidak muncul | Pastikan fungsi `setup` sudah dijalankan dan sheet terisi. |
| Halaman GitHub Pages 404 | Pastikan *Source* Pages sudah benar: **GitHub Actions**, atau branch `main` folder `/ (root)`. |
| Workflow Actions gagal: "Pages not enabled" | Aktifkan dulu Pages di **Settings → Pages** dengan *Source*: **GitHub Actions**. |
