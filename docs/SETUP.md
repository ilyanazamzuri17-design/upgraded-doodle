# Panduan setup dan operasi

## 1. Keperluan
- Node.js 20 atau lebih baharu
- Tiada akaun luar diperlukan untuk MVP

## 2. Setup tempatan

```bash
npm install
cp .env.example .env
```

Isi `.env` (JANGAN commit fail ini):

```bash
openssl rand -base64 32   # tampal sebagai AUTH_SECRET
openssl rand -base64 32   # tampal sebagai ENCRYPTION_KEY
```

`SEED_PASSWORD` boleh dibiarkan kosong. Seed akan menjana kata laluan rawak dan memaparkannya **sekali** di terminal.

```bash
npx prisma db push      # cipta pangkalan data SQLite (prisma/dev.db)
npm run db:seed         # akaun contoh + data contoh berlabel "[CONTOH]"
npm run dev             # buka http://localhost:3000
npm run worker          # terminal lain: proses jadual, semak pautan, jana laporan
```

`npm run db:seed -- --force --no-samples` mencipta akaun dan peraturan sahaja, tanpa data contoh (memadam data tempatan sedia ada).

Akaun contoh: `pemilik@example.com` (Admin + pemilik), `creator@example.com`, `reviewer1@example.com`, `reviewer2@example.com`, `publisher@example.com`. Tukar kata laluan di **Tetapan → Kata laluan saya**.

### Produksi
1. Tukar `provider = "sqlite"` kepada `"postgresql"` dalam `prisma/schema.prisma` dan tetapkan `DATABASE_URL` PostgreSQL.
2. `npx prisma db push` (atau migrasi), `npm run build`, `npm start`, dan jalankan `npm run worker` sebagai proses berasingan.
3. Simpan `AUTH_SECRET` dan `ENCRYPTION_KEY` dalam pengurus rahsia hosting. Jika `ENCRYPTION_KEY` hilang, kelayakan integrasi yang disimpan tidak boleh dibaca semula.
4. Guna HTTPS (cookie sesi ditanda `secure` dalam produksi).

## 3. Menambah ahli pasukan
1. Log masuk sebagai Admin → **Pasukan**.
2. Isi nama, e-mel, pilih peranan dan kata laluan sementara (min 10 aksara).
3. Berikan kata laluan sementara secara peribadi. Aplikasi tidak menghantar jemputan e-mel.
4. Untuk menukar peranan atau menyahaktifkan ahli, tandakan kotak dan klik **Simpan** pada baris ahli. Peranan Admin pemilik tidak boleh dibuang.

| Peranan | Boleh |
|---|---|
| Content Creator | Tambah/urus produk, cipta dan sunting draf, jalankan semakan, hantar untuk semakan |
| Compliance Reviewer | Lulus/tolak dengan komen wajib, sahkan sumber dakwaan, lihat audit log. Tidak boleh menyemak kandungan sendiri |
| Publisher | Jadualkan kandungan yang diluluskan, tarik balik jadual, hentikan semua penerbitan |
| Admin | Semua tetapan, peraturan, program, integrasi, pasukan; sambung semula penerbitan |

## 4. Mengemas kini peraturan
1. **Peraturan** → klik nama peraturan.
2. Ubah medan dan klik **Simpan sebagai versi baharu**. Versi lama disimpan; keputusan semakan lama kekal merujuk versi yang digunakan.
3. Isi **URL sumber rasmi**, **nota sumber** dan **tarikh sumber disemak**. Peraturan tanpa sumber akan menanda setiap kandungan berkaitan sebagai "perlu semakan".
4. Untuk peraturan baharu, guna borang **Tambah peraturan** (contoh konfigurasi JSON disediakan di bawah borang).
5. Setiap perubahan mencipta amaran "peraturan berubah" di dashboard.

Sumber peraturan permulaan (disemak 8 Dis 2026) ada dalam [RULE-SOURCES.md](RULE-SOURCES.md). Perkara yang masih tidak pasti disenaraikan di sana.

## 5. Gaya caption: masalah harian pelanggan
Setiap produk ada medan **Masalah harian pelanggan**. Variasi caption dibina sebagai: `#iklan` + masalah harian → bagaimana produk membantu → `Pautan affiliate: ...`. Label `#iklan` dikekalkan pendek kerana garis panduan CMCF (berkuat kuasa 1 Dis 2026) memerlukannya; semakan automatik akan menyekat post tanpa label. Peraturan `daily-problem-relevance` meminta reviewer mengesahkan post benar-benar menyelesaikan masalah harian dan gambar yang digunakan berkaitan.

## 5b. Meluluskan kandungan
1. Creator mencipta draf (atau dari **Produk → Variasi caption**), kemudian **Hantar untuk semakan**. Semakan automatik dijalankan:
   - **Gagal** → kandungan disekat dan dikembalikan sebagai "Perlu pembetulan".
   - **Perlu semakan / Lulus** → masuk "Menunggu semakan".
2. Reviewer membuka kandungan, membaca setiap dapatan (sebab, peraturan + versi, petikan), menulis komen dan klik **Lulus** atau **Tolak**.
3. Risiko tinggi memerlukan 2 reviewer berbeza (boleh ditukar kepada 1 di **Tetapan**).
4. Mod **kelulusan akhir pemilik** (lalai): pemilik klik **Beri kelulusan akhir pemilik**.
   Mod **pasukan automatik**: kandungan dijadualkan automatik oleh worker ke slot seterusnya yang mematuhi had kekerapan.
5. Publisher memilih masa dan klik **Jadualkan**. Sekatan disemak sekali lagi sejurus sebelum terbit.
6. Sebarang suntingan selepas itu mencipta versi baharu dan memulakan semula semakan.

## 6. Menghentikan semua penerbitan
- Klik butang merah **Hentikan semua penerbitan** di Dashboard atau Tetapan (Admin atau Publisher).
- Semua jadual bertukar kepada "Ditahan" dan tiada post akan diterbitkan. Sepanduk merah dipaparkan di setiap halaman.
- Hanya Admin boleh **Sambung semula penerbitan** di Tetapan.
- Untuk membatalkan satu post sahaja: buka kandungan → **Tarik balik jadual**.

## 7. Data prestasi
Klik, jualan dan komisen hanya dipaparkan daripada data yang anda import (Laporan → Import) atau integrasi yang disahkan. Tiada data → "data tidak tersedia". Data contoh dilabel "DATA CONTOH" dan tidak pernah dicampur dengan data sebenar.
