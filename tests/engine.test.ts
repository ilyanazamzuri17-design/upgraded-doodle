import { describe, it, expect } from "vitest";
import { evaluate, type RuleInput } from "@/lib/rules/engine";
import { starterRules } from "@/lib/rules/starter-rules";

const rules: RuleInput[] = starterRules({ shopee: "shopee", tiktok: "tiktok" }).map((r, i) => ({
  id: `r${i}`, key: r.key, version: 1, name: r.name, country: r.country ?? "*", platform: r.platform ?? "*", programId: r.programId ?? "*",
  contentType: r.contentType ?? "*", checkType: r.checkType, config: r.config ?? "{}", severity: r.severity ?? "MEDIUM",
  onTrigger: r.onTrigger ?? "NEEDS_REVIEW", enabled: true, sourceUrl: r.sourceUrl ?? null,
}));
const ctx = { approvedClaims: ["Kapasiti 750ml"], priceCents: 3990, currency: "MYR", affiliateUrls: ["https://example.com/p?aff_id=ABC"] };
const base = { platform: "THREADS", country: "MY", programId: "shopee", contentType: "POST" };
const keys = (r: ReturnType<typeof evaluate>, label?: string) => r.findings.filter((f) => !label || f.label === label).map((f) => f.ruleKey);

describe("enjin peraturan", () => {
  it("gagal jika tiada pendedahan affiliate", () => {
    const r = evaluate({ ...base, body: "Botol bagus. https://example.com/p?aff_id=ABC" }, rules, ctx);
    expect(r.result).toBe("FAIL");
    expect(keys(r, "FAIL")).toContain("my-disclosure");
    expect(r.findings.find((x) => x.ruleKey === "my-disclosure")!.reason).toMatch(/pendedahan/i);
  });

  it("istilah samar 'spon' tidak dikira pendedahan", () => {
    const r = evaluate({ ...base, body: "spon Botol. https://example.com/p?aff_id=ABC" }, rules, ctx);
    expect(r.findings.find((f) => f.ruleKey === "my-disclosure")?.reason).toMatch(/samar/);
  });

  it("pendedahan yang tersorok di hujung ditanda perlu semakan beserta petikan", () => {
    const body = "Botol keluli. ".repeat(15) + " #iklan https://example.com/p?aff_id=ABC";
    const f = evaluate({ ...base, body }, rules, ctx).findings.find((x) => x.ruleKey === "my-disclosure")!;
    expect(f.label).toBe("NEEDS_REVIEW");
    expect(f.excerpt).toContain("#iklan");
  });

  it("janji pendapatan gagal dengan petikan", () => {
    const r = evaluate({ ...base, body: "#iklan Join sekarang, pendapatan terjamin! https://example.com/p?aff_id=ABC" }, rules, ctx);
    const f = r.findings.find((x) => x.ruleKey === "my-income-guarantee" && x.label === "FAIL")!;
    expect(f.excerpt).toContain("pendapatan terjamin");
    expect(r.result).toBe("FAIL");
    expect(r.riskLevel).toBe("HIGH");
  });

  it("dakwaan tanpa sumber ditanda, dakwaan bersumber tidak", () => {
    expect(keys(evaluate({ ...base, body: "#iklan Botol terbaik dan terbukti. https://example.com/p?aff_id=ABC" }, rules, ctx))).toContain("unsupported-claims");
    expect(keys(evaluate({ ...base, body: "#iklan Kapasiti 750ml. https://example.com/p?aff_id=ABC" }, rules, ctx))).not.toContain("unsupported-claims");
  });

  it("statistik dan testimoni tanpa sumber ditanda", () => {
    expect(keys(evaluate({ ...base, body: "#iklan 95% pengguna puas hati! https://example.com/p?aff_id=ABC" }, rules, ctx))).toContain("stats-testimonials");
  });

  it("harga berbeza daripada rekod ditanda", () => {
    const r = evaluate({ ...base, body: "#iklan Hanya RM19.90 https://example.com/p?aff_id=ABC" }, rules, ctx);
    expect(r.findings.find((f) => f.ruleKey === "price-match")?.reason).toMatch(/tidak sepadan/);
    expect(keys(evaluate({ ...base, body: "#iklan Harga RM39.90 https://example.com/p?aff_id=ABC" }, rules, ctx))).not.toContain("price-match");
  });

  it("had Threads 500 aksara dan 5 pautan hanya untuk Threads", () => {
    const long = "#iklan " + "a".repeat(600) + " https://example.com/p?aff_id=ABC";
    expect(keys(evaluate({ ...base, body: long }, rules, ctx), "FAIL")).toContain("threads-max-length");
    expect(keys(evaluate({ ...base, platform: "FACEBOOK_PAGE", body: long }, rules, ctx))).not.toContain("threads-max-length");
    const links = "#iklan " + [1, 2, 3, 4, 5, 6].map((i) => `https://e.com/${i}`).join(" ") + " https://example.com/p?aff_id=ABC";
    expect(keys(evaluate({ ...base, body: links }, rules, ctx), "FAIL")).toContain("threads-max-links");
  });

  it("peraturan tanpa sumber sentiasa menanda untuk semakan manusia", () => {
    const unsourced = rules.map((x) => (x.key === "my-income-guarantee" ? { ...x, sourceUrl: null } : x));
    const r = evaluate({ ...base, body: "#iklan Kapasiti 750ml. https://example.com/p?aff_id=ABC" }, unsourced, ctx);
    expect(r.findings.filter((f) => /belum ada sumber/.test(f.reason)).map((f) => f.ruleKey)).toContain("my-income-guarantee");
    expect(r.result).toBe("NEEDS_REVIEW");
  });

  it("kandungan bersih dengan semua peraturan bersumber = lulus", () => {
    const sourced = rules.map((r) => ({ ...r, sourceUrl: r.sourceUrl ?? "https://example.com/src" })).filter((r) => r.checkType !== "MANUAL_CHECK");
    const r = evaluate({ ...base, body: "#iklan Kapasiti 750ml. https://example.com/p?aff_id=ABC" }, sourced, ctx);
    expect(r.result).toBe("PASS");
    expect(r.findings).toHaveLength(0);
  });

  it("peraturan program Shopee tidak terpakai pada program TikTok", () => {
    const r = evaluate({ ...base, programId: "tiktok", body: "#iklan rokok https://example.com/p?aff_id=ABC" }, rules, ctx);
    expect(keys(r)).not.toContain("shopee-prohibited-content");
    expect(keys(r)).toContain("tiktok-affiliate-terms");
  });

  it("e-mel memerlukan pengesahan persetujuan", () => {
    expect(keys(evaluate({ ...base, platform: "EMAIL", body: "#iklan Kapasiti 750ml https://example.com/p?aff_id=ABC" }, rules, ctx))).toContain("email-consent");
  });
});
