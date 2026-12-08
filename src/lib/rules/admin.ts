/**
 * Pengurusan peraturan. Setiap kemas kini mencipta VERSI BAHARU; versi lama
 * disimpan supaya keputusan semakan lama boleh diaudit.
 */
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit";
import { requirePermission, WorkflowError, type SessionUser } from "../rbac";
import { CHECK_TYPES } from "./engine";

export const ruleSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{3,60}$/, "Kunci: huruf kecil, nombor dan sengkang sahaja"),
  name: z.string().min(3).max(120),
  description: z.string().max(1000).default(""),
  country: z.string().min(1).max(10).default("*"),
  platform: z.string().min(1).max(30).default("*"),
  programId: z.string().min(1).default("*"),
  contentType: z.string().min(1).max(30).default("*"),
  checkType: z.enum(Object.keys(CHECK_TYPES) as [keyof typeof CHECK_TYPES, ...(keyof typeof CHECK_TYPES)[]]),
  config: z.string().refine((s) => {
    try {
      JSON.parse(s || "{}");
      return true;
    } catch {
      return false;
    }
  }, "Konfigurasi mesti JSON yang sah").default("{}"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  onTrigger: z.enum(["NEEDS_REVIEW", "FAIL"]).default("NEEDS_REVIEW"),
  enabled: z.boolean().default(true),
  sourceUrl: z.string().trim().max(500).nullable().optional().transform((v) => (v ? v : null)),
  sourceNote: z.string().max(1000).default(""),
  reviewedAt: z.coerce.date().nullable().optional(),
});
export type RuleData = z.input<typeof ruleSchema>;

export async function createRule(user: SessionUser, input: RuleData) {
  requirePermission(user, "manageRules");
  const data = ruleSchema.parse(input);
  const exists = await prisma.rule.findFirst({ where: { key: data.key } });
  if (exists) throw new WorkflowError("Kunci peraturan sudah wujud. Kemas kini peraturan itu untuk mencipta versi baharu.");
  const r = await prisma.rule.create({ data: { ...data, version: 1, isCurrent: true, updatedBy: user.id } });
  await audit({ id: user.id, name: user.name }, "rule.create", "Rule", r.id, { key: r.key, version: 1, sourceUrl: r.sourceUrl });
  return r;
}

export async function updateRule(user: SessionUser, key: string, input: Partial<RuleData>) {
  requirePermission(user, "manageRules");
  return prisma.$transaction(async (tx) => {
    const cur = await tx.rule.findFirst({ where: { key, isCurrent: true } });
    if (!cur) throw new WorkflowError("Peraturan tidak ditemui.");
    const merged = ruleSchema.parse({
      name: cur.name, description: cur.description, country: cur.country, platform: cur.platform,
      programId: cur.programId, contentType: cur.contentType, checkType: cur.checkType, config: cur.config,
      severity: cur.severity, onTrigger: cur.onTrigger, enabled: cur.enabled, sourceUrl: cur.sourceUrl,
      sourceNote: cur.sourceNote, reviewedAt: cur.reviewedAt, ...input, key: cur.key,
    });
    await tx.rule.update({ where: { id: cur.id }, data: { isCurrent: false } });
    const next = await tx.rule.create({ data: { ...merged, version: cur.version + 1, isCurrent: true, updatedBy: user.id } });
    await tx.alert.create({ data: { kind: "RULE_CHANGED", message: `Peraturan "${next.name}" dikemas kini ke versi ${next.version}. Kandungan dalam semakan mungkin perlu disemak semula.`, refType: "Rule", refId: next.id } });
    await audit({ id: user.id, name: user.name }, "rule.update", "Rule", next.id, { key, fromVersion: cur.version, toVersion: next.version, sourceUrl: next.sourceUrl }, tx);
    return next;
  });
}
