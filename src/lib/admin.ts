import { z } from "zod";
import { prisma } from "./db";
import { audit } from "./audit";
import { encryptSecret } from "./crypto";
import { hashPassword } from "./session";
import { ROLES } from "./constants";
import { requirePermission, WorkflowError, type SessionUser } from "./rbac";
import { getSettings } from "./workflow";

const actor = (u: SessionUser) => ({ id: u.id, name: u.name });

export const memberSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mel tidak sah"),
  name: z.string().trim().min(2).max(100),
  roles: z.array(z.enum(ROLES)).min(1, "Pilih sekurang-kurangnya satu peranan"),
  password: z.string().min(10, "Kata laluan sekurang-kurangnya 10 aksara"),
});

export async function addMember(user: SessionUser, input: unknown) {
  requirePermission(user, "manageTeam");
  const d = memberSchema.parse(input);
  if (await prisma.user.findUnique({ where: { email: d.email } })) throw new WorkflowError("E-mel sudah didaftarkan.");
  const u = await prisma.user.create({ data: { email: d.email, name: d.name, roles: d.roles.join(","), passwordHash: await hashPassword(d.password) } });
  await audit(actor(user), "team.add", "User", u.id, { email: u.email, roles: u.roles });
  return u;
}

export async function updateMember(user: SessionUser, id: string, roles: string[], active: boolean) {
  requirePermission(user, "manageTeam");
  const parsed = z.array(z.enum(ROLES)).min(1, "Pilih sekurang-kurangnya satu peranan").parse(roles);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new WorkflowError("Ahli tidak ditemui.");
  if (target.isOwner && (!active || !parsed.includes("ADMIN"))) throw new WorkflowError("Peranan Admin pemilik tidak boleh dibuang atau dinyahaktifkan.");
  const u = await prisma.user.update({ where: { id }, data: { roles: parsed.join(","), active } });
  await audit(actor(user), "team.update", "User", id, { from: { roles: target.roles, active: target.active }, to: { roles: u.roles, active: u.active } });
}

export async function changePassword(user: SessionUser, newPassword: string) {
  if (newPassword.length < 10) throw new WorkflowError("Kata laluan sekurang-kurangnya 10 aksara.");
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await audit(actor(user), "user.password_change", "User", user.id, {});
}

export const settingsSchema = z.object({
  approvalMode: z.enum(["OWNER_FINAL", "TEAM_AUTO"]),
  highRiskReviewers: z.coerce.number().int().min(1).max(2),
  timezone: z.string().min(3).refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Zon waktu tidak sah"),
  maxPostsPerDayPerPlatform: z.coerce.number().int().min(1).max(50),
  minMinutesBetweenPosts: z.coerce.number().int().min(0).max(1440),
  reportRecipients: z.string().trim().max(1000).refine((s) => s === "" || s.split(",").every((e) => z.string().email().safeParse(e.trim()).success), "Senarai e-mel penerima tidak sah"),
  reportMethod: z.enum(["IN_APP", "EMAIL"]),
});

export async function updateSettings(user: SessionUser, input: unknown) {
  requirePermission(user, "manageSettings");
  const d = settingsSchema.parse(input);
  if (d.approvalMode !== "OWNER_FINAL" && !user.isOwner) throw new WorkflowError("Hanya pemilik boleh membuang keperluan kelulusan akhir pemilik.");
  const before = await getSettings();
  await prisma.settings.update({ where: { id: 1 }, data: d });
  await audit(actor(user), "settings.update", "Settings", "1", {
    from: { approvalMode: before.approvalMode, highRiskReviewers: before.highRiskReviewers, timezone: before.timezone, maxPostsPerDayPerPlatform: before.maxPostsPerDayPerPlatform, minMinutesBetweenPosts: before.minMinutesBetweenPosts, reportMethod: before.reportMethod },
    to: d,
  });
}

/**
 * Simpan kelayakan integrasi (disulitkan). Status menjadi CONFIGURED sahaja.
 * Status VERIFIED hanya boleh diset selepas ujian sambungan sebenar dilaksanakan
 * dan pemilik mengesahkan (belum tersedia dalam MVP).
 */
export async function saveIntegrationSecret(user: SessionUser, kind: string, secret: string) {
  requirePermission(user, "manageIntegrations");
  if (!secret || secret.length < 8) throw new WorkflowError("Nilai kelayakan terlalu pendek.");
  await prisma.integration.upsert({
    where: { kind },
    create: { kind, encryptedSecret: encryptSecret(secret), status: "CONFIGURED" },
    update: { encryptedSecret: encryptSecret(secret), status: "CONFIGURED", lastError: null, verifiedAt: null },
  });
  await audit(actor(user), "integration.configure", "Integration", kind, { kind });
}

export async function clearIntegration(user: SessionUser, kind: string) {
  requirePermission(user, "manageIntegrations");
  await prisma.integration.update({ where: { kind }, data: { encryptedSecret: null, status: "NOT_CONFIGURED", verifiedAt: null } });
  await audit(actor(user), "integration.clear", "Integration", kind, { kind });
}

export const metricImportSchema = z.object({
  rows: z.array(
    z.object({
      date: z.coerce.date(),
      productId: z.string().optional().nullable(),
      contentId: z.string().optional().nullable(),
      platform: z.string().optional().nullable(),
      clicks: z.coerce.number().int().nonnegative().nullable().optional(),
      sales: z.coerce.number().int().nonnegative().nullable().optional(),
      commission: z.coerce.number().nonnegative().nullable().optional(),
    }),
  ),
  dataKind: z.enum(["ACTUAL", "ESTIMATE"]),
  source: z.string().trim().min(3, "Nyatakan sumber data (cth: Laporan Shopee Affiliate Nov 2026)"),
});

/** Import metrik daripada laporan CSV rasmi. Medan kosong kekal null (bukan 0). */
export async function importMetrics(user: SessionUser, input: unknown) {
  requirePermission(user, "manageSettings");
  const d = metricImportSchema.parse(input);
  await prisma.metricRecord.createMany({
    data: d.rows.map((r) => ({
      date: r.date, productId: r.productId || null, contentId: r.contentId || null, platform: r.platform || null,
      clicks: r.clicks ?? null, sales: r.sales ?? null, commissionCents: r.commission === null || r.commission === undefined ? null : Math.round(r.commission * 100),
      dataKind: d.dataKind, source: d.source,
    })),
  });
  await audit(actor(user), "metrics.import", "MetricRecord", null, { rows: d.rows.length, dataKind: d.dataKind, source: d.source });
  return d.rows.length;
}

export function parseMetricCsv(csv: string) {
  const lines = csv.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const obj: Record<string, string | null> = {};
    headers.forEach((h, i) => (obj[h] = cells[i] === undefined || cells[i] === "" ? null : cells[i]));
    return obj;
  });
}
