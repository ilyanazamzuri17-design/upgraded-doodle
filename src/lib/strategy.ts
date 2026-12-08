/**
 * Cadangan strategi dan draf kandungan berasaskan TEMPLAT.
 * - Hanya guna maklumat produk dan dakwaan bersumber yang direkod.
 * - Tidak mereka harga, ciri, statistik, testimoni atau hasil.
 * - Semua output dilabel DRAF dan mesti melalui semakan.
 */
export type ProductInfo = {
  name: string;
  description: string;
  targetAudience: string;
  languages: string[];
  priceCents: number | null;
  currency: string;
  claims: { text: string; sourceUrl: string }[];
  affiliateUrl: string | null;
  programName: string | null;
};

export const DISCLOSURES: Record<string, Record<string, string>> = {
  ms: {
    THREADS: "#iklan Saya mungkin menerima komisen jika anda membeli melalui pautan ini.",
    FACEBOOK_PAGE: "Iklan: Saya mungkin menerima komisen jika anda membeli melalui pautan ini.",
    DEFAULT: "Iklan: Saya mungkin menerima komisen jika anda membeli melalui pautan ini.",
  },
  en: {
    THREADS: "#ad I may earn a commission if you buy through this link.",
    FACEBOOK_PAGE: "Ad: I may earn a commission if you buy through this link.",
    DEFAULT: "Ad: I may earn a commission if you buy through this link.",
  },
};

export const DISCLOSURE_NOTE =
  "Cadangan pendedahan ini hanya contoh. Ia tidak semestinya memenuhi semua keperluan undang-undang, terma program atau platform. Pastikan ia diletakkan di awal kandungan, bukan di celah hashtag atau di bawah \"lihat lagi\".";

export function suggestDisclosure(language: string, platform: string): string {
  const lang = DISCLOSURES[language] ?? DISCLOSURES.ms;
  return lang[platform] ?? lang.DEFAULT;
}

function price(p: ProductInfo) {
  return p.priceCents !== null ? `RM${(p.priceCents / 100).toFixed(2)}` : null;
}

export function generateCaptions(p: ProductInfo, platform: string, language: string): { label: string; body: string }[] {
  const d = suggestDisclosure(language, platform);
  const link = p.affiliateUrl ?? "[PAUTAN AFFILIATE]";
  const claim = p.claims[0]?.text;
  const pr = price(p);
  const ms = language !== "en";
  const variants = ms
    ? [
        { label: "A: Fokus masalah", body: `${d}\n\nUntuk ${p.targetAudience}: ${p.name}. ${p.description}${claim ? `\n\n${claim}` : ""}${pr ? `\n\nHarga semasa direkod: ${pr} (semak harga terkini di pautan).` : ""}\n\n${link}` },
        { label: "B: Ringkas", body: `${d}\n\n${p.name} – ${p.description}\n\n${link}` },
        { label: "C: Soalan", body: `${d}\n\nAnda ${p.targetAudience}? Ini ${p.name}.${claim ? ` ${claim}` : ""}\n\nButiran penuh: ${link}` },
      ]
    : [
        { label: "A: Problem-focused", body: `${d}\n\nFor ${p.targetAudience}: ${p.name}. ${p.description}${claim ? `\n\n${claim}` : ""}${pr ? `\n\nRecorded price: ${pr} (check the link for the latest price).` : ""}\n\n${link}` },
        { label: "B: Short", body: `${d}\n\n${p.name} – ${p.description}\n\n${link}` },
        { label: "C: Question", body: `${d}\n\nAre you ${p.targetAudience}? Meet ${p.name}.${claim ? ` ${claim}` : ""}\n\nDetails: ${link}` },
      ];
  return variants;
}

export function generateStrategy(p: ProductInfo, platforms: string[]) {
  const channels = platforms.map((pl) => ({
    platform: pl,
    reason:
      pl === "THREADS"
        ? "Sesuai untuk post teks pendek dan perbualan. Had 500 aksara melalui API, maksimum 5 pautan."
        : pl === "FACEBOOK_PAGE"
          ? "Sesuai untuk penerangan lebih panjang, gambar produk dan komuniti sedia ada di Page."
          : "Saluran lain: pastikan ada integrasi rasmi atau terbitkan secara manual.",
  }));
  const ideas = [
    `Terangkan siapa yang sesuai menggunakan ${p.name} (${p.targetAudience}).`,
    `Kongsi cara guna ${p.name} berdasarkan penerangan produk.`,
    ...(p.claims.length ? [`Post satu dakwaan bersumber sahaja setiap kali: "${p.claims[0].text}" dengan rujukan sumber.`] : []),
    "Jawab soalan lazim pembeli (tanpa menjanjikan hasil).",
  ];
  const calendar = Array.from({ length: 4 }, (_, i) => ({ week: i + 1, platform: platforms[i % platforms.length] ?? "THREADS", idea: ideas[i % ideas.length] }));
  const abTests = [
    { name: "Ayat pembuka", variantA: "Fokus masalah", variantB: "Soalan", metric: "Kadar klik (data sebenar sahaja)" },
    { name: "Masa post", variantA: "Pagi (8-10 pagi)", variantB: "Malam (8-10 malam)", metric: "Klik per post (data sebenar sahaja)" },
  ];
  const metrics = [
    { metric: "Klik pautan", source: "Laporan rasmi Shopee/TikTok Affiliate atau API", followUp: "Jika rendah, uji ayat pembuka berbeza." },
    { metric: "Jualan dan komisen", source: "Laporan rasmi program affiliate sahaja", followUp: "Jangan anggap klik sebagai jualan." },
    { metric: "Masa semakan", source: "Aplikasi ini", followUp: "Jika lama, tambah reviewer atau perjelas peraturan." },
  ];
  return { label: "DRAF – dijana daripada templat", channels, ideas, calendar, abTests, metrics };
}
