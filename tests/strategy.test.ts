import { describe, it, expect } from "vitest";
import { generateCaptions } from "@/lib/strategy";
import { evaluate, type RuleInput } from "@/lib/rules/engine";
import { starterRules } from "@/lib/rules/starter-rules";

const info = {
  name: "Botol Air Keluli", description: "Botol keluli dengan penutup kedap", targetAudience: "pekerja pejabat",
  customerProblem: "Air jadi suam selepas beberapa jam di pejabat", languages: ["ms", "en"], priceCents: 3990, currency: "MYR",
  claims: [{ text: "Kapasiti 750ml", sourceUrl: "https://example.com/spec" }], affiliateUrl: "https://example.com/p?aff_id=ABC", programName: "Shopee",
};
const rules: RuleInput[] = starterRules({ shopee: "shopee", tiktok: "tiktok" }).map((r, i) => ({
  id: `r${i}`, key: r.key, version: 1, name: r.name, country: r.country ?? "*", platform: r.platform ?? "*", programId: r.programId ?? "*",
  contentType: r.contentType ?? "*", checkType: r.checkType, config: r.config ?? "{}", severity: r.severity ?? "MEDIUM",
  onTrigger: r.onTrigger ?? "NEEDS_REVIEW", enabled: true, sourceUrl: r.sourceUrl ?? null,
}));

describe("caption masalah harian", () => {
  for (const lang of ["ms", "en"]) {
    it(`setiap variasi (${lang}) menyebut masalah, pautan penuh dan lulus semakan pendedahan`, () => {
      for (const v of generateCaptions(info, "THREADS", lang)) {
        expect(v.body.toLowerCase()).toContain("air jadi suam");
        expect(v.body).toContain("https://example.com/p?aff_id=ABC");
        expect(v.body).not.toMatch(/RM\d/); // tiada harga ditambah
        const r = evaluate({ body: v.body, platform: "THREADS", country: "MY", programId: "shopee", contentType: "POST" }, rules, {
          approvedClaims: ["Kapasiti 750ml"], priceCents: 3990, currency: "MYR", affiliateUrls: ["https://example.com/p?aff_id=ABC"],
        });
        expect(r.result).not.toBe("FAIL");
        expect(r.findings.map((f) => f.ruleKey)).toContain("daily-problem-relevance");
      }
    });
  }
});
