# Affiliate Review Hub

Aplikasi web untuk mengurus pemasaran affiliate dengan aliran semakan berasaskan peranan, kelulusan kandungan, penerbitan yang dibenarkan sahaja, audit log dan dashboard pemantauan.

Sasaran konfigurasi awal: **Malaysia · Threads + Facebook Page · Shopee Affiliate + TikTok Shop Affiliate · Bahasa Melayu + English**.

> **Penting:** Semakan automatik hanya alat bantu. Sistem ini **tidak menjamin** pematuhan undang-undang, terma program affiliate, peraturan platform, atau jualan. Semakan manusia tetap diperlukan.

## Status MVP

| Bahagian | Status |
|---|---|
| Produk, pautan affiliate (tracking dikekalkan), dakwaan bersumber | Siap |
| Peranan: Admin, Content Creator, Compliance Reviewer, Publisher | Siap |
| Semakan automatik berasaskan peraturan boleh dikonfigurasi (berversi) | Siap |
| Kelulusan 1 atau 2 reviewer, kelulusan akhir pemilik atau mod pasukan automatik | Siap |
| Butang "hentikan semua penerbitan", batal/tarik balik jadual | Siap |
| Audit log tambah-sahaja dengan rantaian hash, carian, eksport CSV | Siap |
| Dashboard, kalendar, amaran, penapis | Siap |
| Laporan 14 hari (dalam aplikasi) | Siap |
| Eksport manual: CSV kandungan diluluskan, kalendar .ics | Siap |
| Penerbitan sebenar ke Threads / Facebook Page | **Belum** (penerbit olok-olok sahaja) |
| Penghantaran e-mel laporan | **Belum** (dimatikan sehingga integrasi disahkan) |
| Data klik/jualan automatik dari Shopee/TikTok | **Belum** (import CSV laporan rasmi tersedia) |

## Mula pantas

```bash
npm install
cp .env.example .env        # isi AUTH_SECRET dan ENCRYPTION_KEY (lihat docs/SETUP.md)
npx prisma db push
npm run db:seed             # akaun + data contoh berlabel
npm run dev                 # http://localhost:3000
npm run worker              # (terminal lain) jadual, semakan pautan, laporan
npm test
```

Dokumentasi:
- [docs/SETUP.md](docs/SETUP.md): setup, tambah ahli, kemas kini peraturan, lulus kandungan, hentikan penerbitan
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md): had sistem
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): integrasi yang perlukan akaun/API key
- [docs/RULE-SOURCES.md](docs/RULE-SOURCES.md): sumber setiap peraturan dan perkara yang belum pasti

## Stack

Next.js 15 (App Router, TypeScript) · Prisma 6 (SQLite untuk pembangunan, PostgreSQL untuk produksi) · sesi cookie bertandatangan (jose) + bcrypt · Vitest.

## Struktur

```
prisma/schema.prisma        Skema data
prisma/seed.ts              Akaun dan data contoh
src/lib/workflow.ts         Aliran status, kelulusan, sekatan penerbitan, suis henti
src/lib/rules/engine.ts     Enjin semakan automatik (fungsi tulen)
src/lib/rules/starter-rules.ts  Peraturan permulaan MY/Threads/Facebook/Shopee/TikTok
src/lib/audit.ts            Audit log tambah-sahaja + pengesahan rantaian hash
src/lib/publisher.ts        Penerbit olok-olok, auto-jadual, eksport .ics
src/lib/dashboard.ts        Data dashboard (data sebenar/anggaran/contoh dipisahkan)
src/lib/report.ts           Laporan 14 hari
src/app/                    Halaman UI dan tindakan pelayan
scripts/worker.ts           Kerja berjadual
tests/                      Ujian
```
