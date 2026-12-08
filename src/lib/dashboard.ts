import { prisma } from "./db";
import { CONTENT_STATUSES } from "./constants";
import type { Prisma } from "@prisma/client";

export type DashboardFilters = {
  from?: Date;
  to?: Date;
  productId?: string;
  platform?: string;
  status?: string;
  reviewerId?: string;
};

export type MetricTotals = { clicks: number | null; sales: number | null; commissionCents: number | null };

/**
 * Jumlah metrik mengikut jenis data. Nilai null bermaksud "data tidak tersedia".
 * Klik tidak pernah ditukar menjadi jualan.
 */
export function sumMetrics(rows: { clicks: number | null; sales: number | null; commissionCents: number | null }[]): MetricTotals {
  const sum = (k: keyof MetricTotals) => {
    const vals = rows.map((r) => r[k]).filter((v): v is number => typeof v === "number");
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  return { clicks: sum("clicks"), sales: sum("sales"), commissionCents: sum("commissionCents") };
}

function contentWhere(f: DashboardFilters): Prisma.ContentItemWhereInput {
  return {
    ...(f.productId ? { productId: f.productId } : {}),
    ...(f.platform ? { platform: f.platform } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.reviewerId ? { reviews: { some: { reviewerId: f.reviewerId } } } : {}),
    ...(f.from || f.to ? { updatedAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
  };
}

export async function getDashboard(f: DashboardFilters = {}) {
  const where = contentWhere(f);
  const grouped = await prisma.contentItem.groupBy({ by: ["status"], where, _count: true });
  const statusCounts = Object.fromEntries(CONTENT_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  for (const g of grouped) statusCounts[g.status] = g._count;
  const rejectedCount = await prisma.review.count({ where: { decision: "REJECT", content: where } });

  // Isu pematuhan daripada semakan terakhir setiap kandungan
  const contents = await prisma.contentItem.findMany({
    where,
    include: { checkRuns: { orderBy: { createdAt: "desc" }, take: 1, include: { findings: true } }, publishJob: true, product: true, author: true },
    orderBy: { updatedAt: "desc" },
  });
  const issues: Record<string, { open: number; resolved: number }> = { LOW: { open: 0, resolved: 0 }, MEDIUM: { open: 0, resolved: 0 }, HIGH: { open: 0, resolved: 0 } };
  for (const c of contents) {
    for (const fi of c.checkRuns[0]?.findings ?? []) {
      const sev = fi.label === "FAIL" ? "HIGH" : fi.severity;
      issues[sev] = issues[sev] ?? { open: 0, resolved: 0 };
      issues[sev][fi.resolved ? "resolved" : "open"]++;
    }
  }

  // Aktiviti ahli pasukan
  const users = await prisma.user.findMany({ where: { active: true } });
  const since = f.from ?? new Date(Date.now() - 14 * 86400_000);
  const logs = await prisma.auditLog.groupBy({ by: ["actorId"], where: { at: { gte: since } }, _count: true });
  const reviews = await prisma.review.findMany({ where: { createdAt: { gte: since } }, include: { content: true } });
  const activity = users.map((u) => {
    const mine = reviews.filter((r) => r.reviewerId === u.id && r.content.submittedAt);
    const waits = mine.map((r) => (r.createdAt.getTime() - (r.content.submittedAt as Date).getTime()) / 3600_000);
    return {
      id: u.id,
      name: u.name,
      roles: u.roles,
      actions: logs.find((l) => l.actorId === u.id)?._count ?? 0,
      reviews: mine.length,
      avgReviewHours: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null,
    };
  });

  // Masa menunggu semakan bagi item yang masih dalam semakan
  const now = Date.now();
  const waiting = contents
    .filter((c) => ["IN_REVIEW", "AWAITING_OWNER"].includes(c.status) && c.submittedAt)
    .map((c) => ({ id: c.id, title: c.title, status: c.status, hours: (now - (c.submittedAt as Date).getTime()) / 3600_000 }))
    .sort((a, b) => b.hours - a.hours);

  // Metrik: dipisahkan mengikut jenis data
  const metricWhere: Prisma.MetricRecordWhereInput = {
    ...(f.productId ? { productId: f.productId } : {}),
    ...(f.platform ? { platform: f.platform } : {}),
    ...(f.from || f.to ? { date: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
  };
  const metricRows = await prisma.metricRecord.findMany({ where: metricWhere });
  const byKind = {
    ACTUAL: sumMetrics(metricRows.filter((m) => m.dataKind === "ACTUAL")),
    ESTIMATE: sumMetrics(metricRows.filter((m) => m.dataKind === "ESTIMATE")),
    SAMPLE: sumMetrics(metricRows.filter((m) => m.dataKind === "SAMPLE")),
  };

  const products = await prisma.product.findMany();
  const perf = (kind: string, key: "productId" | "platform" | "contentId") => {
    const map = new Map<string, typeof metricRows>();
    for (const m of metricRows.filter((r) => r.dataKind === kind)) {
      const k = m[key];
      if (!k) continue;
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return [...map.entries()].map(([k, rows]) => ({
      key: k,
      label: key === "productId" ? products.find((p) => p.id === k)?.name ?? k : key === "contentId" ? contents.find((c) => c.id === k)?.title ?? k : k,
      ...sumMetrics(rows),
    }));
  };

  const alerts = await prisma.alert.findMany({ where: { resolved: false }, orderBy: { createdAt: "desc" }, take: 50 });
  const settings = await prisma.settings.findUnique({ where: { id: 1 } });

  const calendar = contents
    .filter((c) => c.publishJob)
    .map((c) => ({ id: c.id, title: c.title, platform: c.platform, status: c.status, jobStatus: c.publishJob!.status, at: c.publishJob!.scheduledAt, postUrl: c.publishJob!.postUrl, error: c.publishJob!.error, channel: c.publishJob!.channel }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  return {
    statusCounts,
    rejectedCount,
    issues,
    activity,
    waiting,
    metrics: byKind,
    performance: {
      byProduct: perf("ACTUAL", "productId"),
      byPlatform: perf("ACTUAL", "platform"),
      byContent: perf("ACTUAL", "contentId"),
      sampleByProduct: perf("SAMPLE", "productId"),
    },
    alerts,
    calendar,
    publishingPaused: settings?.publishingPaused ?? false,
    hasSampleData: contents.some((c) => c.isSample) || metricRows.some((m) => m.dataKind === "SAMPLE"),
  };
}
