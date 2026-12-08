/**
 * Cadangan strategi dan draf kandungan berasaskan TEMPLAT.
 * Setiap caption fokus kepada masalah harian pelanggan dan cara produk menyelesaikannya.
 * - Hanya guna maklumat produk dan dakwaan bersumber yang direkod.
 * - Tidak mereka harga, ciri, statistik, testimoni atau hasil.
 * - Semua output dilabel DRAF dan mesti melalui semakan.
 */
export type ProductInfo = {
  name: string;
  description: string;
  targetAudience: string;
  customerProblem: string;
  languages: string[];
  priceCents: number | null;
  currency: string;
  claims: { text: string; sourceUrl: string }[];
  affiliateUrl: string | null;
  programName: string | null;
};

/**
 * Label pendedahan ringkas di awal post. Garis panduan CMCF (1 Dis 2026, para 4.2.3)
 * meminta label jelas seperti "Iklan"/"Ad"; "Affiliate" boleh digunakan sebagai label
 * kedua di sebelah pautan (para 4.2.4, 4.9.1). Dikekalkan sependek mungkin supaya
 * post tetap fokus kepada masalah dan penyelesaian.
 */
export const DISCLOSURES: Record<string, { tag: string; linkLabel: string }> = {
  ms: { tag: "#iklan", linkLabel: "Pautan affiliate" },
  en: { tag: "#ad", linkLabel: "Affiliate link" },
};

export const DISCLOSURE_NOTE =
  "Label ringkas #iklan di awal dan \"Pautan affiliate\" di sebelah pautan ialah cara paling ringkas untuk memenuhi garis panduan CMCF. Ia contoh sahaja, bukan jaminan pematuhan undang-undang.";

export function suggestDisclosure(language: string, _platform?: string): string {
  return (DISCLOSURES[language] ?? DISCLOSURES.ms).tag;
}

function trimEnd(s: string) {
  return s.trim().replace(/[.!?]+$/, "");
}

/**
 * Caption berstruktur MASALAH HARIAN → PENYELESAIAN → PAUTAN.
 * Hanya guna maklumat dan dakwaan bersumber dalam rekod produk; tiada harga, ciri atau hasil rekaan.
 */
export function generateCaptions(p: ProductInfo, _platform: string, language: string): { label: string; body: string }[] {
  const d = DISCLOSURES[language] ?? DISCLOSURES.ms;
  const link = p.affiliateUrl ?? "[PAUTAN AFFILIATE]";
  const problem = trimEnd(p.customerProblem || (language === "en" ? "[daily problem not set]" : "[masalah harian belum diisi]"));
  const how = trimEnd(p.description);
  const claim = p.claims[0]?.text ? trimEnd(p.claims[0].text) : null;
  const linkLine = `${d.linkLabel}: ${link}`;
  if (language === "en") {
    return [
      { label: "A: Problem → solution", body: `${d.tag} ${problem}?\n\n${p.name} helps: ${how}.${claim ? ` ${claim}.` : ""}\n\n${linkLine}` },
      { label: "B: Everyday moment", body: `${d.tag} For ${p.targetAudience}, this happens every day: ${problem.charAt(0).toLowerCase() + problem.slice(1)}.\n\nWhat helped: ${p.name}. ${how}.\n\n${linkLine}` },
      { label: "C: Question", body: `${d.tag} Still dealing with this: ${problem.charAt(0).toLowerCase() + problem.slice(1)}?\n\n${how}.${claim ? ` ${claim}.` : ""}\n\n${linkLine}` },
    ];
  }
  return [
    { label: "A: Masalah → penyelesaian", body: `${d.tag} ${problem}?\n\n${p.name} bantu: ${how}.${claim ? ` ${claim}.` : ""}\n\n${linkLine}` },
    { label: "B: Situasi harian", body: `${d.tag} Untuk ${p.targetAudience}, ini berlaku hampir setiap hari: ${problem.charAt(0).toLowerCase() + problem.slice(1)}.\n\nYang membantu: ${p.name}. ${how}.\n\n${linkLine}` },
    { label: "C: Soalan", body: `${d.tag} Masih hadapi masalah ini: ${problem.charAt(0).toLowerCase() + problem.slice(1)}?\n\n${how}.${claim ? ` ${claim}.` : ""}\n\n${linkLine}` },
  ];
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
    `Tunjuk masalah harian sebenar (${p.customerProblem || "isi masalah harian dalam rekod produk"}) dan bagaimana ${p.name} menyelesaikannya.`,
    `Gambar atau video ${p.name} sebenar sedang digunakan dalam situasi harian itu. Jangan guna gambar yang tidak berkaitan.`,
    ...(p.claims.length ? [`Post satu dakwaan bersumber sahaja setiap kali: "${p.claims[0].text}" dengan rujukan sumber.`] : []),
    "Jawab soalan lazim pembeli (tanpa menjanjikan hasil).",
  ];
  const calendar = Array.from({ length: 4 }, (_, i) => ({ week: i + 1, platform: platforms[i % platforms.length] ?? "THREADS", idea: ideas[i % ideas.length] }));
  const abTests = [
    { name: "Ayat pembuka", variantA: "Masalah → penyelesaian", variantB: "Soalan tentang masalah", metric: "Kadar klik (data sebenar sahaja)" },
    { name: "Masa post", variantA: "Pagi (8-10 pagi)", variantB: "Malam (8-10 malam)", metric: "Klik per post (data sebenar sahaja)" },
  ];
  const metrics = [
    { metric: "Klik pautan", source: "Laporan rasmi Shopee/TikTok Affiliate atau API", followUp: "Jika rendah, uji ayat pembuka berbeza." },
    { metric: "Jualan dan komisen", source: "Laporan rasmi program affiliate sahaja", followUp: "Jangan anggap klik sebagai jualan." },
    { metric: "Masa semakan", source: "Aplikasi ini", followUp: "Jika lama, tambah reviewer atau perjelas peraturan." },
  ];
  return { label: "DRAF – dijana daripada templat", channels, ideas, calendar, abTests, metrics };
}
