# Had sistem

1. **Tiada jaminan pematuhan.** Semakan automatik berasaskan kata kunci dan corak. Ia boleh terlepas isu (cth dakwaan yang ditulis secara kreatif, imej, video) dan boleh memberi amaran palsu. Ia tidak menggantikan nasihat undang-undang.
2. **Peraturan permulaan bukan nasihat undang-undang.** Sumber disemak 8 Dis 2026 (lihat RULE-SOURCES.md); beberapa perkara masih tidak pasti dan senarai frasa ialah tafsiran dalaman.
3. **Hanya teks disemak.** Gambar, video dan teks dalam imej tidak disemak.
4. **Tiada penerbitan sebenar.** MVP hanya ada penerbit olok-olok (`mock://`). Integrasi Threads/Facebook belum dibina; gunakan eksport CSV/.ics untuk penerbitan manual.
5. **Tiada e-mel dihantar.** Laporan 14 hari disimpan dalam aplikasi sahaja.
6. **Data prestasi bergantung pada import.** Tiada sambungan automatik ke Shopee atau TikTok. Sistem tidak mengesahkan bahawa komisen dijejak dengan betul.
7. **Semakan pautan terhad.** Hanya mengesan HTTP 4xx/5xx, tarikh luput dan program/produk tidak aktif. Sesetengah laman menyekat permintaan automatik, jadi "rosak" boleh jadi positif palsu.
8. **Audit log** dilindungi daripada perubahan melalui UI dan pengubahan terus ke DB dapat *dikesan* (rantaian hash), tetapi tidak dapat *dihalang* oleh sesiapa yang mempunyai akses penuh ke pangkalan data. Untuk produksi, sandarkan log ke storan berasingan.
9. **Satu organisasi.** Tiada sokongan berbilang organisasi/pelanggan.
10. **Log masuk asas.** E-mel + kata laluan. Tiada 2FA, set semula kata laluan melalui e-mel, atau had cubaan log masuk lagi.
11. **SQLite** untuk pembangunan sahaja; guna PostgreSQL untuk produksi.
12. **Strategi dan caption** dijana daripada templat, bukan AI, dan hanya guna maklumat produk yang direkod. Semua dilabel draf.
13. Sistem **tidak menjamin jualan** atau prestasi.
