/**
 * Konfigurasi aplikasi frontend.
 * PENTING: ganti API_URL dengan URL Web App Google Apps Script hasil deploy Anda.
 * Contoh: https://script.google.com/macros/s/AKfycb..../exec
 */
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxAydCgKADazwzu72uQY4WufhCyVjhGAdh5qxD3SMr2hy6BhrCWQkiigl7H9GnWbm4j/exec',

  APP_TITLE: 'Rapor Muatan Lokal Sekolah',
  TAHUN_AJARAN: '2025/2026',
  SEMESTER: ['Ganjil', 'Genap'],

  /* Rentang bawaan nilai angka -> predikat (dapat diubah admin pada menu "Aturan Nilai").
     Diperiksa berurutan dari nilai minimal terbesar. */
  PREDIKAT_RANGE: [
    { min: 90, kode: 'A', label: 'Sangat Baik' },
    { min: 80, kode: 'B', label: 'Baik' },
    { min: 70, kode: 'C', label: 'Cukup' },
    { min: 0, kode: 'D', label: 'Perlu Bimbingan' }
  ]
};
