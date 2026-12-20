# PANDUAN PEMASANGAN DARI NOL (UNTUK PEMULA)

Panduan ini ditulis untuk yang **belum pernah** memakai GitHub maupun Google Apps Script.
Ikuti urutannya, jangan dilompati. Perkiraan waktu ± 30–45 menit.

Hasil akhir: aplikasi raport ekstrakurikuler bisa dibuka lewat internet (link `https://...github.io/...`), datanya tersimpan di Google Spreadsheet.

---

## Gambaran Besar (baca dulu biar tidak bingung)

```
  [1] Anda punya 1 folder proyek di komputer  (J:\APLIKASIKU\06_Raport-SMPID)
                     │
                     │  [2] Isi file config.js dengan 1 link dari Google
                     ▼
  [3] Di-upload ke GitHub  ──►  GitHub Pages membuatkan link website gratis
                     │
                     ▼
  [4] Website (di browser) ──kirim data──► [5] Google Apps Script ──► [6] Google Spreadsheet
```

Yang perlu Anda siapkan:
- Akun **Google** (Gmail).
- Akun **GitHub** (gratis). Belum punya? Nanti dibuat di Langkah 5.
- Folder proyek ini sudah ada di komputer Anda.
- Koneksi internet.

Total ada **7 langkah besar**. Kerjakan berurutan.

---

# BAGIAN A — SIAPKAN DATABASE & "OTAK" APLIKASI (Google)

## Langkah 1 — Membuat Google Spreadsheet (database)

1. Buka browser, ketik di address bar: `sheets.new` lalu tekan Enter. (Pastikan sudah login akun Google.)
2. Spreadsheet baru akan terbuka. Klik tulisan **"Untitled spreadsheet"** di kiri atas.
3. Beri nama: **DB Raport Ekstrakurikuler** lalu Enter.
4. Selesai. **Jangan tutup tab ini.** Kita lanjut ke langkah berikutnya.

> Catatan: Anda **tidak perlu** membuat sheet/kolom manual. Semua dibuat otomatis pada Langkah 3.

---

## Langkah 2 — Memasang kode backend (Google Apps Script)

1. Di Spreadsheet tadi, klik menu **Ekstensi** → **Apps Script**.
2. Akan terbuka tab baru "Apps Script" dengan tulisan `function myFunction() { ... }`.
3. **Blok/hapus semua** tulisan tersebut (Ctrl+A lalu Delete).
4. Buka file `apps-script\Code.gs` dari folder proyek Anda (buka dengan Notepad).
5. **Salin SEMUA isinya** (Ctrl+A, Ctrl+C), lalu **tempel** ke jendela Apps Script (Ctrl+V).
6. Klik ikon **disket (Save)** atau tekan **Ctrl+S**.

> (Opsional, boleh dilewati) Untuk mencocokkan pengaturan zona waktu:
> klik ikon **gerigi ⚙ "Project Settings"** di kiri → centang
> **"Show 'appsscript.json' manifest file in editor"**, lalu buka file `appsscript.json`
> dan tempel isi dari `apps-script\appsscript.json` di folder proyek.

---

## Langkah 3 — Menjalankan `setup()` (sekali saja)

Fungsi `setup` akan membuat semua sheet (Users, Siswa, Ekstrakurikuler, Anggota, Nilai, Settings), akun admin awal, dan 3 contoh ekstrakurikuler.

> Jika Anda **sudah pernah** menjalankan `setup` dan baru memperbarui `Code.gs`,
> jalankan `setup` **sekali lagi**. Aman — fungsi ini menambahkan kolom baru yang
> belum ada (mis. kolom **kelas** pada sheet Users) tanpa menghapus data Anda.

1. Di jendela Apps Script, lihat bagian atas. Di sebelah ikon ▶ ada dropdown kecil bertuliskan `myFunction` (atau nama fungsi lain).
2. Klik dropdown itu, pilih **`setup`**.
3. Klik tombol **▶ Run**.
4. Muncul jendela **"Authorization required"** → klik **Review permissions**.
5. Pilih akun Google Anda.
6. Muncul tulisan **"Google hasn't verified this app"** → klik **Advanced** (kiri bawah) → klik **Go to ... (unsafe)**.
   (Ini normal, karena script milik Anda sendiri, bukan aplikasi pihak ketiga.)
7. Klik **Allow / Izinkan**.
8. Tunggu beberapa detik. Kalau berhasil, cek kembali tab Spreadsheet: akan ada beberapa sheet baru (Users, Siswa, dst.) dan muncul tulisan kecil "Setup selesai".

> Jika muncul error, biasanya karena kode belum tersalin lengkap. Ulangi Langkah 2.

---

## Langkah 4 — Deploy sebagai Web App & SALIN LINK

1. Di jendela Apps Script, klik tombol biru **Deploy** (kanan atas) → **New deployment**.
2. Klik ikon **gerigi ⚙** di sebelah tulisan "Select type" → pilih **Web app**.
3. Isi kolom:
   - **Description**: `Raport Ekstra v1` (bebas)
   - **Execute as**: **Me (email Anda)**
   - **Who has access**: **Anyone**
4. Klik **Deploy**.
5. Akan muncul **Web app URL**, bentuknya:
   `https://script.google.com/macros/s/AKfycb..../exec`
6. Klik **Copy** pada URL tersebut. **LINK INI PENTING** — simpan dulu di Notepad.

> Kalau nanti Anda mengubah `Code.gs`, jangan lupa: **Deploy → Manage deployments → ikon pensil → Version: New version → Deploy**, supaya perubahannya aktif.

---

## Langkah 5 — Memasukkan LINK ke file `config.js`

1. Buka folder proyek `J:\APLIKASIKU\06_Raport-SMPID`.
2. Klik file **`config.js`** dengan klik kanan → **Open with → Notepad**.
3. Cari baris:
   ```
   API_URL: 'https://script.google.com/macros/s/GANTI_DENGAN_DEPLOYMENT_ID/exec',
   ```
4. Ganti bagian di dalam tanda kutip dengan LINK dari Langkah 4. Contoh hasil akhirnya:
   ```
   API_URL: 'https://script.google.com/macros/s/AKfycbXXXXXXXXXXXX/exec',
   ```
5. Simpan (**Ctrl+S**), lalu tutup Notepad.

> Pastikan link berakhir dengan **`/exec`** (bukan `/dev`).

Sampai di sini database & otak aplikasi sudah siap. Lanjut ke GitHub.

---

# BAGIAN B — MEMASANG KE GITHUB & MEMBUAT WEBSITE

## Langkah 6 — Buat akun GitHub & upload proyek

Bagian ini ada 2 pilihan. Pilih **Cara A** kalau Anda tidak suka mengetik perintah.

### Cara A — Pakai GitHub Desktop (paling mudah, direkomendasikan)

1. Buka `https://desktop.github.com` → klik **Download for Windows** → install.
2. Buka aplikasi **GitHub Desktop**.
3. Klik **Sign in to GitHub.com** → login (atau klik **Create your free account** kalau belum punya, ikuti saja langkahnya).
4. Setelah masuk, klik menu **File → Add local repository...**.
5. Klik **Choose...**, arahkan ke folder `J:\APLIKASIKU\06_Raport-SMPID`, lalu klik **Add repository**.
   (Akan muncul catatan proyek sudah berupa repository git — itu normal.)
6. Klik tombol **Publish repository** di bagian atas (kalau tidak terlihat, klik **Repository → Publish repository**).
7. Isi:
   - **Name**: `raport-ekstrakurikuler`
   - **Description**: bebas
   - **Hilangkan centang "Keep this code private"** → supaya repository jadi **Public** (penting, karena GitHub Pages gratis hanya untuk repo publik).
8. Klik **Publish repository**. Tunggu sampai selesai.
9. Selesai — proyek sudah ada di GitHub.

### Cara B — Lewat website GitHub (tanpa install aplikasi)

1. Buka `https://github.com` → klik **Sign up** kalau belum punya akun, atau **Sign in**.
2. Setelah login, klik tombol **+** (kanan atas) → **New repository**.
3. **Repository name**: `raport-ekstrakurikuler`. Pilih **Public**. Klik **Create repository**.
4. Di halaman berikutnya, klik tulisan **"uploading an existing file"**.
5. Buka folder proyek di komputer. **Blok semua isi folder** `J:\APLIKASIKU\06_Raport-SMPID` (file + folder `apps-script` dan `.github`), lalu **tarik (drag) ke area upload di browser**.
6. Pastikan file berikut ikut ter-upload (karena tersembunyi, aktifkan dulu tampilan file tersembunyi di Windows Explorer lewat menu **View → centang "Hidden items"**):
   - `.gitignore`
   - `.nojekyll`
   - folder `.github` (berisi workflow auto-deploy)
7. Di bagian bawah, tulis **Commit changes** dengan pesan bebas (mis. `Upload project`), lalu klik **Commit changes**.

> ⚠️ Jika file tersembunyi (poin 6) tidak ikut ter-upload, website tetap bisa jalan *tetapi* auto-deploy otomatis tidak aktif. Cara A lebih aman untuk pemula.

---

## Langkah 7 — Aktifkan GitHub Pages (membuat link website)

1. Di halaman repository di GitHub, klik menu **Settings** (bagian atas).
2. Di sidebar kiri, klik **Pages**.
3. Pada **Build and deployment → Source**, pilih **GitHub Actions** (disarankan) atau **Deploy from a branch**.
   - Jika memilih **GitHub Actions**: tidak perlu setting lain, langsung selesai. Website otomatis ter-deploy setiap kali Anda push.
   - Jika memilih **Deploy from a branch**: pilih Branch **main**, folder **/ (root)**, lalu klik **Save**.
4. Bila memakai GitHub Actions, klik tab **Actions** di repository untuk melihat proses deploy berjalan (tanda ✓ hijau = berhasil).
5. Setelah selesai (1–3 menit), buka link:
   ```
   https://<username-GitHub-anda>.github.io/raport-ekstrakurikuler/
   ```
   Ganti `<username-GitHub-anda>` dengan username Anda.

Jika muncul halaman **login "Raport Ekstrakurikuler"** berarti website sudah jadi. 🎉

---

# BAGIAN C — CARA PAKAI APLIKASI

## Sesuaikan dengan struktur sekolah Anda

Contoh di sekolah: SMP dengan setiap kelas punya **3 rombel** (mis. `7A`, `7B`, `7C`),
setiap rombel diampu **1 guru**, dan setiap rombel mengikuti **4 ekstrakurikuler**:
**Aswaja, Fiqih, Tajwid, BTQ**.

| Kebutuhan | Dilakukan di menu |
|---|---|
| Menandai rombel siswa | **Data Siswa** → kolom **Kelas** diisi `7A`/`7B`/`7C` (bisa lewat **Import Massal**) |
| Membuat 4 ekstrakurikuler | **Ekstrakurikuler** → **+ Tambah Ekstra** (kode: `ASWAJA`, `FIQIH`, `TAJWID`, `BTQ`) |
| Mengikat guru ke 1 rombel | **Guru Pembina** → centang **Kelas / Rombel yang Diampu** + ekstra yang dibina |
| Mendaftarkan seisi rombel ke 4 ekstra sekaligus | **Anggota Ekstra** → **Daftarkan Massal per Rombel** |

> Guru hanya bisa melihat & menilai siswa pada rombel yang diampu. Admin bisa semua.
> Bila akun guru menampilkan "Akun Anda belum diberi Kelas / Rombel", atur di menu **Guru Pembina**.

## Login pertama kali

- **Username:** `admin`
- **Password:** `admin123`

## Langkah awal setelah login

1. **Ganti password admin**: menu **Guru Pembina** → pada baris `admin` klik **Edit** → isi password baru → **Simpan**.
2. **Isi data sekolah**: menu **Pengaturan** → isi nama sekolah, alamat, kepala sekolah, NIP, tahun ajaran, semester → **Simpan Pengaturan**.
3. **Tambahkan Siswa**: menu **Data Siswa** → **+ Tambah Siswa** (satu per satu) **atau** **Import Massal** (tempel dari Excel dengan urutan: `NIS, NISN, Nama, Kelas, L/P`). Isi kolom **Kelas** dengan **rombel**, mis. `7A`, `7B`, `7C`.
4. **Buat ekstrakurikuler**: menu **Ekstrakurikuler** → **+ Tambah Ekstra** — mis. `ASWAJA`, `FIQIH`, `TAJWID`, `BTQ`.
5. **Buat akun guru pembina**: menu **Guru Pembina** → **+ Tambah Akun** → isi username, password, nama, centang **Kelas / Rombel yang Diampu** (mis. `7A`) dan centang ekstra yang dibina.
6. **Daftarkan anggota**: menu **Anggota Ekstra** → klik **Daftarkan Massal per Rombel** → pilih rombel (mis. `7A`) → centang 4 ekstra → **Daftarkan** (seluruh siswa rombel langsung terdaftar). Untuk penyesuaian satu-satu, pakai centang manual lalu **Simpan Keanggotaan**.
7. **Input nilai**: menu **Input Nilai** → pilih ekstrakurikuler, kelas, semester, tahun ajaran → **Muat Data** → isi Predikat & Deskripsi → **Simpan Semua**.
8. **Cetak raport**: pada daftar nilai klik **Cetak** (per siswa) atau **Cetak Semua** → akan terbuka jendela print (pilih printer atau "Save as PDF").

> Saran: saat pertama kali, pakai 1 siswa uji coba dulu sampai Anda paham alurnya.

---

## Kalau Nanti Mau Mengubah Tampilan/Aplikasi

- Ubah file (`index.html`, `app.js`, `style.css`, `config.js`) di komputer.
- **Cara A (GitHub Desktop):** buka aplikasi → tulis ringkasan di kotak kiri bawah → klik **Commit to main** → klik **Push origin**. Website otomatis ter-update.
- **Cara B (website GitHub):** buka file di repo → ikon pensil → edit → **Commit changes**.
- **Khusus backend `apps-script/Code.gs`:** perubahan di GitHub **tidak** otomatis aktif. Caranya: buka Apps Script → blok & hapus isi `Code.gs` lama → tempel `Code.gs` terbaru → **Ctrl+S** → jalankan `setup` sekali → **Deploy → Manage deployments → ikon pensil → Version: New version → Deploy**.

---

# KALAU ADA MASALAH

| Gejala | Penyebab & Solusi |
|---|---|
| Halaman putih/kosong, tombol login tidak jalan | `API_URL` di `config.js` tidak cocok. Ulangi Langkah 5, lalu push ulang ke GitHub. |
| "Tidak dapat menghubungi server" | Link di `config.js` salah / bukan berakhiran `/exec`. Perbaiki lalu push ulang. |
| "Sesi berakhir. Silakan login ulang." | Anda lama tidak aktif (batas 6 jam). Login lagi — ini normal. |
| Link GitHub Pages muncul 404 | Tunggu 2–3 menit setelah deploy. Cek **Settings → Pages** sudah diset dengan benar. |
| Tab **Actions** merah / gagal | Pastikan **Settings → Pages → Source** sudah diset **GitHub Actions**. |
| Perubahan `Code.gs` tidak berefek | **Deploy → Manage deployments → pensil → Version: New version → Deploy**. |
| Lupa password admin | Buka Spreadsheet → sheet **Users**, lihat/cari kolom `password`. |
| Data nilai raport tidak muncul saat cetak | Pastikan siswa sudah didaftarkan di menu **Anggota Ekstra** dan sudah ada **Predikat**-nya. |
| Guru menilai tapi muncul "belum diberi Kelas / Rombel" | Buka **Guru Pembina** → Edit akun guru → centang **Kelas / Rombel yang Diampu** → Simpan. |
| Kolom **kelas** belum muncul di sheet Users | Jalankan fungsi `setup` sekali lagi di Apps Script (aman, tidak menghapus data). |
| Guru melihat siswa di luar rombelnya | Pastikan kolom **Kelas** tiap siswa sudah sesuai rombel, dan **Kelas / Rombel** guru sudah benar. |

---

## Catatan Keamanan

- Repository dibuat **Public** agar GitHub Pages gratis. Di dalamnya **tidak ada** password atau data siswa — semua data ada di Google Spreadsheet Anda (privat).
- Link Web App di `config.js` memang publik dan wajib begitu; akses tetap dibatasi oleh layar login aplikasi.
- Jangan bagikan akun Google Anda. Bagikan akun aplikasi (username/password guru) saja ke guru pembina.
