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

  PREDIKAT: [
    { kode: 'A', label: 'Sangat Baik' },
    { kode: 'B', label: 'Baik' },
    { kode: 'C', label: 'Cukup' },
    { kode: 'D', label: 'Perlu Bimbingan' }
  ]
};
