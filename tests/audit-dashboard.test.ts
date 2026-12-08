import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import * as auditModule from "@/lib/audit";
import { audit, verifyAuditChain, toCsv } from "@/lib/audit";
import { getDashboard, sumMetrics } from "@/lib/dashboard";
import { buildReport, currentPeriod } from "@/lib/report";
import { checkLinks, sameTrackingParams } from "@/lib/links";
import { addLink } from "@/lib/products";
import { encryptSecret, decryptSecret, redact } from "@/lib/crypto";
import { saveIntegrationSecret } from "@/lib/admin";
import { updateRule } from "@/lib/rules/admin";
import { submitForReview } from "@/lib/workflow";
import type { SessionUser } from "@/lib/rbac";
import { freshDb, draft } from "./helpers";

let users: Record<string, SessionUser>;
let productId: string;
beforeEach(async () => {
  const s = await freshDb();
  users = s.users;
  productId = s.product.id;
});

describe("audit log", () => {
  it("merekod tindakan dengan rantaian hash yang utuh", async () => {
    const c = await draft(users.creator, productId);
    await submitForReview(users.creator, c.id);
    const actions = (await prisma.auditLog.findMany({ orderBy: { id: "asc" } })).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(["content.create", "check.run", "content.submit"]));
    expect((await verifyAuditChain()).ok).toBe(true);
  });

  it("mengesan pengubahan terus ke pangkalan data", async () => {
    await audit({ id: null, name: "x" }, "a", "E", null, { v: 1 });
    const row = await audit({ id: null, name: "x" }, "b", "E", null, { v: 2 });
    await prisma.auditLog.update({ where: { id: row.id }, data: { details: '{"v":999}' } });
    const r = await verifyAuditChain();
    expect(r.ok).toBe(false);
    expect(r.brokenAt).toBe(row.id);
  });

  it("modul audit tidak menyediakan fungsi sunting atau padam", () => {
    expect(Object.keys(auditModule).sort()).toEqual(["SYSTEM_ACTOR", "audit", "toCsv", "verifyAuditChain"]);
  });

  it("rahsia disembunyikan dalam butiran audit", async () => {
    const row = await audit({ id: null, name: "x" }, "t", "E", null, { apiToken: "abc123", ok: 1 });
    expect(row.details).not.toContain("abc123");
  });

  it("eksport CSV melindungi daripada suntikan formula", () => {
    expect(toCsv([{ a: "=HYPERLINK(1)", b: 'x,"y"' }])).toBe(`a,b\n'=HYPERLINK(1),"x,""y"""`);
  });
});

describe("dashboard dan laporan", () => {
  it("tanpa data sebenar, metrik = null (data tidak tersedia)", async () => {
    await prisma.metricRecord.create({ data: { productId, date: new Date(), clicks: 50, dataKind: "SAMPLE", source: "contoh" } });
    const d = await getDashboard();
    expect(d.metrics.ACTUAL).toEqual({ clicks: null, sales: null, commissionCents: null });
    expect(d.metrics.SAMPLE.clicks).toBe(50);
    expect(d.performance.byProduct).toHaveLength(0);
  });

  it("klik tidak dikira sebagai jualan", () => {
    expect(sumMetrics([{ clicks: 100, sales: null, commissionCents: null }])).toEqual({ clicks: 100, sales: null, commissionCents: null });
  });

  it("mengira status kandungan dan isu pematuhan", async () => {
    const c = await draft(users.creator, productId, { body: "Tiada pendedahan. https://example.com/p?aff_id=ABC&sub_id=x" });
    await submitForReview(users.creator, c.id);
    await draft(users.creator, productId);
    const d = await getDashboard();
    expect(d.statusCounts.DRAFT).toBe(1);
    expect(d.statusCounts.CHANGES_REQUESTED).toBe(1);
    expect(d.issues.HIGH.open).toBeGreaterThan(0);
    expect((await getDashboard({ status: "DRAFT" })).statusCounts.CHANGES_REQUESTED).toBe(0);
  });

  it("laporan 14 hari hanya guna data sebenar dan menyenaraikan tindakan pemilik", async () => {
    const r = await buildReport(new Date(Date.now() - 14 * 86400_000), new Date(Date.now() + 1000));
    expect(r.performance.note).toBe("data tidak tersedia");
    expect(r.actionsForOwner.join(" ")).toMatch(/data prestasi sebenar/);
    const p = currentPeriod(new Date("2026-01-01T00:00:00Z"), new Date("2026-01-20T00:00:00Z"));
    expect(p.end.toISOString()).toBe("2026-01-15T00:00:00.000Z");
    expect(p.start.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("pautan, rahsia dan peraturan", () => {
  it("URL affiliate disimpan tepat dengan parameter tracking", async () => {
    const url = "https://example.com/x?aff_id=Z9&sub_id=threads&utm_source=a%20b";
    const l = await addLink(users.creator, productId, { url, programId: "", expiresAt: "" });
    expect(l.url).toBe(url);
    expect(sameTrackingParams(l.url, url)).toBe(true);
  });

  it("amaran untuk pautan rosak dan luput", async () => {
    await prisma.affiliateLink.create({ data: { productId, url: "https://example.com/old", expiresAt: new Date("2020-01-01") } });
    const res = await checkLinks({ fetcher: async (u) => ({ status: u.includes("aff_id=ABC") ? 404 : 200 }) });
    expect(res.map((r) => r.status).sort()).toEqual(["BROKEN", "EXPIRED"]);
    const kinds = (await prisma.alert.findMany()).map((a) => a.kind).sort();
    expect(kinds).toEqual(["LINK_BROKEN", "LINK_EXPIRED"]);
    await checkLinks({ fetcher: async () => ({ status: 404 }) });
    expect(await prisma.alert.count()).toBe(2); // tiada amaran berganda
  });

  it("kelayakan integrasi disulitkan dan tidak menjadi 'disahkan' secara automatik", async () => {
    await saveIntegrationSecret(users.pemilik, "THREADS", "token-rahsia-xyz");
    const i = await prisma.integration.findUnique({ where: { kind: "THREADS" } });
    expect(i!.status).toBe("CONFIGURED");
    expect(i!.encryptedSecret).not.toContain("token-rahsia-xyz");
    expect(decryptSecret(i!.encryptedSecret!)).toBe("token-rahsia-xyz");
    expect(decryptSecret(encryptSecret("a"))).toBe("a");
    expect(redact({ password: "p", name: "n" })).toEqual({ password: "[DISEMBUNYIKAN]", name: "n" });
  });

  it("kemas kini peraturan mencipta versi baharu dan semakan lama kekal merujuk versi lama", async () => {
    const c = await draft(users.creator, productId);
    const r1 = await submitForReview(users.creator, c.id);
    const v2 = await updateRule(users.pemilik, "my-income-guarantee", { sourceUrl: "https://example.com/akta" });
    expect(v2.version).toBe(2);
    expect(await prisma.rule.count({ where: { key: "my-income-guarantee" } })).toBe(2);
    const snap = JSON.parse(r1.run.rulesSnapshot) as { key: string; version: number }[];
    expect(snap.find((s) => s.key === "my-income-guarantee")!.version).toBe(1);
    await expect(updateRule(users.creator, "my-income-guarantee", {})).rejects.toThrow();
  });
});

describe("pengesahan pengguna", async () => {
  const { verifyCredentials, createSessionToken, userFromToken } = await import("@/lib/session");
  it("log masuk dengan kata laluan betul sahaja, dan token memuat peranan terkini", async () => {
    expect(await verifyCredentials("creator@example.com", "salah-kata-laluan")).toBeNull();
    const u = await verifyCredentials("creator@example.com", "kata-laluan-ujian-123");
    expect(u?.roles).toEqual(["CREATOR"]);
    const t = await createSessionToken(u!.id);
    await prisma.user.update({ where: { id: u!.id }, data: { active: false } });
    expect(await userFromToken(t)).toBeNull();
    expect(await userFromToken("token-palsu")).toBeNull();
  });
});
