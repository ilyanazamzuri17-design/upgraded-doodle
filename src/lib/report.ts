/**
 * Laporan dua mingguan (setiap 14 hari). Dijana dan disimpan dalam aplikasi.
 * Penghantaran e-mel TIDAK dibuat sehingga integrasi e-mel dikonfigurasi dan disahkan.
 */
import { prisma } from "./db";
import { audit, SYSTEM_ACTOR } from "./audit";
import { sumMetrics } from "./dashboard";
import { getSettings } from "./workflow";

export const REPORT_PERIOD_DAYS = 14;

export function currentPeriod(anchor: Date, now = new Date()) {
  const ms = REPORT_PERIOD_DAYS * 86400_000;
  const n = Math.floor((now.getTime() - anchor.getTime()) / ms);
  const end = new Date(anchor.getTime() + n * ms);
  return { start: new Date(end.getTime() - ms), end };
}

export async function buildReport(periodStart: Date, periodEnd: Date) {
  const inPeriod = { gte: periodStart, lt: periodEnd };
  const published = await prisma.publishJob.findMany({ where: { status: "PUBLISHED", publishedAt: inPeriod }, include: { content: { include: { product: true } } } });
  const statusGroups = await prisma.contentItem.groupBy({ by: ["status"], _count: true });
  const reviews = await prisma.review.findMany({ where: { createdAt: inPeriod } });

  const metricRows = await prisma.metricRecord.findMany({ where: { date: inPeriod, dataKind: "ACTUAL" } });
  const totals = sumMetrics(metricRows);
  // Kandungan paling berkesan: hanya berdasarkan metrik SEBENAR, disusun ikut jualan kemudian klik
  const byContent = new Map<string, typeof metricRows>();
  for (const m of metricRows) if (m.contentId) byContent.set(m.contentId, [...(byContent.get(m.contentId) ?? []), m]);
  const titles = new Map((await prisma.contentItem.findMany({ select: { id: true, title: true } })).map((c) => [c.id, c.title]));
  const top = [...byContent.entries()]
    .map(([id, rows]) => ({ contentId: id, title: titles.get(id) ?? id, ...sumMetrics(rows) }))
    .sort((a, b) => (b.sales ?? -1) - (a.sales ?? -1) || (b.clicks ?? -1) - (a.clicks ?? -1))
    .slice(0, 5);

  const openFindings = await prisma.checkFinding.findMany({
    where: { resolved: false, label: { in: ["FAIL", "NEEDS_REVIEW"] }, checkRun: { content: { status: { notIn: ["PUBLISHED", "CANCELLED"] } } } },
    include: { checkRun: { include: { content: true } } },
  });
  const openAlerts = await prisma.alert.findMany({ where: { resolved: false } });
  const settings = await getSettings();
  const awaitingOwner = await prisma.contentItem.count({ where: { status: "AWAITING_OWNER" } });
  const unsourcedRules = await prisma.rule.count({ where: { isCurrent: true, enabled: true, sourceUrl: null, checkType: { not: "MANUAL_CHECK" } } });

  const actionsForOwner: string[] = [];
  if (awaitingOwner) actionsForOwner.push(`${awaitingOwner} kandungan menunggu kelulusan akhir anda.`);
  if (unsourcedRules) actionsForOwner.push(`${unsourcedRules} peraturan aktif belum ada sumber rasmi. Sila semak dan isi sumber.`);
  if (openAlerts.length) actionsForOwner.push(`${openAlerts.length} amaran belum diselesaikan (pautan, integrasi atau kandungan tertangguh).`);
  if (settings.publishingPaused) actionsForOwner.push("Penerbitan sedang dihentikan. Sambung semula jika sudah selamat.");
  if (totals.clicks === null && totals.sales === null) actionsForOwner.push("Tiada data prestasi sebenar. Muat naik laporan rasmi Shopee/TikTok atau sambungkan integrasi laporan untuk melihat prestasi.");

  const suggestions: string[] = [];
  if (top.length === 0) suggestions.push("Kumpul data sebenar dahulu sebelum membuat kesimpulan tentang kandungan terbaik.");
  else suggestions.push("Uji satu perubahan pada satu masa (cth ayat pembuka atau masa post) pada kandungan teratas, dan bandingkan dengan data sebenar dalam tempoh 14 hari seterusnya.");
  if (openFindings.length) suggestions.push("Selesaikan isu pematuhan yang terbuka sebelum menambah kandungan baharu.");

  return {
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    published: published.map((p) => ({ title: p.content.title, platform: p.content.platform, product: p.content.product.name, at: p.publishedAt?.toISOString(), postUrl: p.postUrl, channel: p.channel })),
    statusCounts: Object.fromEntries(statusGroups.map((g) => [g.status, g._count])),
    reviewsInPeriod: { approve: reviews.filter((r) => r.decision === "APPROVE").length, reject: reviews.filter((r) => r.decision === "REJECT").length },
    performance: { dataKind: "ACTUAL", totals, top, note: totals.clicks === null && totals.sales === null ? "data tidak tersedia" : "Hanya data sebenar daripada API/laporan yang dibenarkan. Klik tidak dikira sebagai jualan." },
    openIssues: openFindings.map((f) => ({ content: f.checkRun.content.title, rule: f.ruleName, label: f.label, reason: f.reason })),
    openAlerts: openAlerts.map((a) => a.message),
    suggestions,
    actionsForOwner,
    delivery: settings.reportMethod === "EMAIL" ? "E-mel belum dihantar: integrasi e-mel perlu disahkan dahulu." : "Dalam aplikasi sahaja.",
  };
}

export async function generateReport(now = new Date()) {
  const settings = await getSettings();
  const { start, end } = currentPeriod(settings.reportAnchorDate, now);
  const existing = await prisma.report.findFirst({ where: { periodStart: start, periodEnd: end } });
  if (existing) return existing;
  const data = await buildReport(start, end);
  const r = await prisma.report.create({ data: { periodStart: start, periodEnd: end, data: JSON.stringify(data) } });
  await audit(SYSTEM_ACTOR, "report.generate", "Report", r.id, { periodStart: start.toISOString(), periodEnd: end.toISOString() });
  return r;
}
