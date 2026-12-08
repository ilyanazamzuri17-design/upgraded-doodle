# Integrasi: apa yang diperlukan daripada anda

Tiada integrasi disambung semasa pembangunan. Ia hanya akan dibina selepas anda memberi konfigurasi dan mengesahkannya.

| Integrasi | Keperluan | Nota |
|---|---|---|
| Threads API | Akaun Meta Developer, app dengan kebenaran `threads_basic` dan `threads_content_publish`, token akaun Threads | Had API: 250 post / 24 jam, teks 500 aksara, maksimum 5 pautan. Sumber: https://developers.facebook.com/documentation/threads/posts |
| Facebook Page | App Meta, semakan app oleh Meta, kebenaran `pages_manage_posts`, token Page | Semak juga Dasar Kandungan Berjenama Meta |
| Shopee Affiliate (data) | Akses API rasmi jika ditawarkan kepada akaun anda; jika tidak, eksport laporan CSV dari portal affiliate | Import di halaman Laporan |
| TikTok Shop Affiliate (data) | Akses API rasmi jika ada; jika tidak, eksport laporan CSV | Import di halaman Laporan |
| E-mel laporan | SMTP atau penyedia e-mel | Penghantaran kekal dimatikan sehingga disahkan |
| Hosting produksi | Pelayan Node.js + PostgreSQL | |

Kelayakan dimasukkan di **Tetapan → Integrasi**, disulitkan (AES-256-GCM) dengan `ENCRYPTION_KEY`, dan tidak pernah dipaparkan semula atau direkod dalam log.
