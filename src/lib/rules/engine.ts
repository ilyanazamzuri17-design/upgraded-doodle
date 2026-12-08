/**
 * Enjin semakan automatik. Fungsi tulen (tiada akses DB) supaya mudah diuji.
 *
 * Penting: keputusan enjin ini hanya alat bantu. Ia berasaskan kata kunci dan
 * corak mudah, jadi boleh terlepas isu atau memberi amaran palsu.
 */
import type { CheckResult, Severity } from "../constants";

export const CHECK_TYPES = {
  DISCLOSURE_REQUIRED: "Pendedahan affiliate wajib dan mudah dilihat",
  FORBIDDEN_PHRASES: "Frasa dilarang (cth janji pendapatan/hasil terjamin)",
  UNSUPPORTED_CLAIMS: "Dakwaan produk mesti ada dalam senarai dakwaan bersumber",
  STATS_TESTIMONIALS: "Statistik, testimoni atau angka hasil perlu sumber",
  PRICE_MATCH: "Harga dalam kandungan mesti sepadan dengan rekod produk",
  MAX_LENGTH: "Had panjang teks platform",
  MAX_LINKS: "Had bilangan pautan platform",
  REQUIRES_LINK: "Pautan affiliate mesti disertakan",
  CONSENT_REQUIRED: "Persetujuan penerima untuk e-mel/mesej pemasaran",
  MANUAL_CHECK: "Semakan manual oleh manusia",
} as const;
export type CheckType = keyof typeof CHECK_TYPES;

export type RuleInput = {
  id: string;
  key: string;
  version: number;
  name: string;
  country: string;
  platform: string;
  programId: string;
  contentType: string;
  checkType: string;
  config: string;
  severity: string;
  onTrigger: string;
  enabled: boolean;
  sourceUrl: string | null;
};

export type ContentInput = {
  body: string;
  platform: string;
  country: string;
  programId: string | null;
  contentType: string;
};

export type CheckContext = {
  approvedClaims: string[];
  priceCents: number | null;
  currency: string;
  affiliateUrls: string[];
};

export type Finding = {
  ruleId: string;
  ruleKey: string;
  ruleVersion: number;
  ruleName: string;
  label: CheckResult;
  severity: Severity;
  reason: string;
  excerpt: string;
};

export type EvaluationResult = {
  result: CheckResult;
  riskLevel: Severity;
  findings: Finding[];
  appliedRules: RuleInput[];
};

function matchScope(ruleVal: string, actual: string | null) {
  return ruleVal === "*" || (actual !== null && ruleVal.toUpperCase() === actual.toUpperCase());
}

export function ruleApplies(rule: RuleInput, c: ContentInput): boolean {
  return (
    rule.enabled &&
    matchScope(rule.country, c.country) &&
    matchScope(rule.platform, c.platform) &&
    (rule.programId === "*" || rule.programId === c.programId) &&
    matchScope(rule.contentType, c.contentType)
  );
}

function parseConfig(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
}

const norm = (s: string) => s.toLowerCase().normalize("NFKC");

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Cari frasa sebagai perkataan penuh (bukan sebahagian perkataan lain). */
function findPhrase(text: string, phrase: string): number {
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(norm(phrase))}($|[^\\p{L}\\p{N}])`, "u");
  const m = re.exec(norm(text));
  return m ? m.index + m[1].length : -1;
}

function excerptAt(text: string, idx: number, len = 60): string {
  const start = Math.max(0, idx - 20);
  const s = text.slice(start, start + len + 20).replace(/\s+/g, " ").trim();
  return (start > 0 ? "…" : "") + s + (start + len + 20 < text.length ? "…" : "");
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?\n])\s+/).map((s) => s.trim()).filter(Boolean);
}

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

/** Panjang teks untuk Threads dikira dalam bait UTF-8 bagi emoji; kita guna bait UTF-8 secara konservatif jika diminta. */
function textLength(text: string, mode: string) {
  return mode === "utf8_bytes" ? Buffer.byteLength(text, "utf8") : [...text].length;
}

type Trigger = { reason: string; excerpt?: string; label?: CheckResult };

function evaluateRule(rule: RuleInput, c: ContentInput, ctx: CheckContext): Trigger[] {
  const cfg = parseConfig(rule.config);
  const body = c.body;
  const type = rule.checkType as CheckType;

  switch (type) {
    case "DISCLOSURE_REQUIRED": {
      const phrases = (cfg.phrases as string[]) ?? [];
      const vague = (cfg.vagueTerms as string[]) ?? [];
      const within = (cfg.withinFirstChars as number) ?? 150;
      let firstIdx = -1;
      for (const p of phrases) {
        const i = findPhrase(body, p);
        if (i >= 0 && (firstIdx < 0 || i < firstIdx)) firstIdx = i;
      }
      if (firstIdx < 0) {
        const v = vague.find((t) => findPhrase(body, t) >= 0);
        return [
          {
            reason: v
              ? `Hanya istilah samar "${v}" ditemui. Gunakan pendedahan yang jelas.`
              : "Tiada pendedahan hubungan affiliate yang jelas ditemui.",
            excerpt: v ? excerptAt(body, findPhrase(body, v)) : excerptAt(body, 0),
          },
        ];
      }
      if (firstIdx > within) {
        return [
          {
            reason: `Pendedahan ditemui pada aksara ke-${firstIdx}, selepas had ${within} aksara pertama. Ia mungkin tersorok di bawah "lihat lagi" atau di celah hashtag.`,
            excerpt: excerptAt(body, firstIdx),
            label: "NEEDS_REVIEW",
          },
        ];
      }
      return [];
    }

    case "FORBIDDEN_PHRASES": {
      const phrases = (cfg.phrases as string[]) ?? [];
      const out: Trigger[] = [];
      for (const p of phrases) {
        const i = findPhrase(body, p);
        if (i >= 0) out.push({ reason: `Frasa "${p}" ditemui.`, excerpt: excerptAt(body, i) });
      }
      return out;
    }

    case "UNSUPPORTED_CLAIMS": {
      const keywords = (cfg.claimKeywords as string[]) ?? [];
      const approved = ctx.approvedClaims.map(norm);
      const out: Trigger[] = [];
      for (const s of sentences(body)) {
        const kw = keywords.find((k) => findPhrase(s, k) >= 0);
        if (!kw) continue;
        const ns = norm(s);
        const supported = approved.some((a) => a.length > 0 && (ns.includes(a) || overlap(ns, a) >= 0.6));
        if (!supported) {
          out.push({
            reason: `Ayat mengandungi dakwaan ("${kw}") yang tidak sepadan dengan mana-mana dakwaan bersumber untuk produk ini.`,
            excerpt: s.slice(0, 160),
          });
        }
      }
      return out;
    }

    case "STATS_TESTIMONIALS": {
      const patterns = [
        /\b\d+(?:[.,]\d+)?\s?%/u,
        /\b\d+\s?(?:x|kali)\s?(?:ganda|lebih)/iu,
        /\b(?:testimoni|testimonial|kata pelanggan|customer says|review pelanggan|ulasan pelanggan)\b/iu,
        /\b\d{2,}[,.]?\d*\s?(?:orang|pelanggan|customers|users|pengguna)\b/iu,
      ];
      const approved = ctx.approvedClaims.map(norm);
      const out: Trigger[] = [];
      for (const s of sentences(body)) {
        const p = patterns.find((re) => re.test(s));
        if (!p) continue;
        const ns = norm(s);
        if (approved.some((a) => ns.includes(a) || overlap(ns, a) >= 0.6)) continue;
        out.push({ reason: "Statistik, testimoni atau angka hasil tanpa sumber yang direkod.", excerpt: s.slice(0, 160) });
      }
      return out;
    }

    case "PRICE_MATCH": {
      const re = /\bRM\s?(\d+(?:[.,]\d{1,2})?)/giu;
      const out: Trigger[] = [];
      let m: RegExpExecArray | null;
      while ((m = re.exec(body))) {
        const cents = Math.round(parseFloat(m[1].replace(",", ".")) * 100);
        if (ctx.priceCents === null) {
          out.push({ reason: "Kandungan menyebut harga tetapi rekod produk tiada harga.", excerpt: excerptAt(body, m.index) });
        } else if (cents !== ctx.priceCents) {
          out.push({
            reason: `Harga RM${(cents / 100).toFixed(2)} tidak sepadan dengan rekod produk RM${(ctx.priceCents / 100).toFixed(2)}.`,
            excerpt: excerptAt(body, m.index),
          });
        }
      }
      return out;
    }

    case "MAX_LENGTH": {
      const max = (cfg.max as number) ?? 500;
      const len = textLength(body, (cfg.mode as string) ?? "chars");
      return len > max ? [{ reason: `Panjang ${len} melebihi had ${max}.`, excerpt: excerptAt(body, max) }] : [];
    }

    case "MAX_LINKS": {
      const max = (cfg.max as number) ?? 5;
      const links = new Set(body.match(URL_RE) ?? []);
      return links.size > max ? [{ reason: `${links.size} pautan unik melebihi had ${max}.` }] : [];
    }

    case "REQUIRES_LINK": {
      const links = body.match(URL_RE) ?? [];
      if (ctx.affiliateUrls.length === 0) return [{ reason: "Produk ini tiada pautan affiliate yang aktif." }];
      const has = links.some((l) => ctx.affiliateUrls.includes(l));
      return has ? [] : [{ reason: "Pautan affiliate produk (dengan parameter tracking penuh) tidak ditemui dalam kandungan." }];
    }

    case "CONSENT_REQUIRED":
      return [
        {
          reason:
            (cfg.message as string) ??
            "Sahkan setiap penerima telah memberi persetujuan untuk menerima mesej pemasaran, dan ada cara mudah untuk berhenti melanggan.",
        },
      ];

    case "MANUAL_CHECK":
      return [{ reason: (cfg.message as string) ?? "Peraturan ini memerlukan semakan manusia." }];

    default:
      return [{ reason: `Jenis semakan tidak dikenali: ${rule.checkType}. Semak secara manual.`, label: "NEEDS_REVIEW" }];
  }
}

function overlap(a: string, b: string): number {
  const wa = new Set(a.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const wb = b.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  if (wb.length === 0) return 0;
  return wb.filter((w) => wa.has(w)).length / wb.length;
}

const rank: Record<CheckResult, number> = { PASS: 0, NEEDS_REVIEW: 1, FAIL: 2 };
const sevRank: Record<Severity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

export function evaluate(content: ContentInput, rules: RuleInput[], ctx: CheckContext): EvaluationResult {
  const applied = rules.filter((r) => ruleApplies(r, content));
  const findings: Finding[] = [];

  for (const rule of applied) {
    const severity = (rule.severity as Severity) ?? "MEDIUM";
    const base = { ruleId: rule.id, ruleKey: rule.key, ruleVersion: rule.version, ruleName: rule.name, severity };
    const triggers = evaluateRule(rule, content, ctx);
    for (const t of triggers) {
      const label: CheckResult = t.label ?? (rule.onTrigger === "FAIL" ? "FAIL" : "NEEDS_REVIEW");
      findings.push({ ...base, label, reason: t.reason, excerpt: t.excerpt ?? "" });
    }
    if (!rule.sourceUrl && rule.checkType !== "MANUAL_CHECK") {
      findings.push({
        ...base,
        label: "NEEDS_REVIEW",
        reason: "Peraturan ini belum ada sumber rasmi yang disahkan. Penyemak manusia perlu menilai.",
        excerpt: "",
      });
    }
  }

  let result: CheckResult = "PASS";
  let risk: Severity = "LOW";
  for (const f of findings) {
    if (rank[f.label] > rank[result]) result = f.label;
    const fRisk: Severity = f.label === "FAIL" ? "HIGH" : f.label === "NEEDS_REVIEW" ? (f.severity === "HIGH" ? "HIGH" : "MEDIUM") : "LOW";
    if (sevRank[fRisk] > sevRank[risk]) risk = fRisk;
  }

  return { result, riskLevel: risk, findings, appliedRules: applied };
}
