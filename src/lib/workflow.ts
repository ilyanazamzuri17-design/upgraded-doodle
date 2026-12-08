/**
 * Aliran kerja kandungan dan sekatan penerbitan.
 * Semua semakan kebenaran dan syarat dibuat di sini (pelayan), bukan di UI.
 */
import { prisma, type Tx } from "./db";
import { audit, SYSTEM_ACTOR, type Actor } from "./audit";
import { can, requirePermission, PermissionError, WorkflowError, type SessionUser } from "./rbac";
import { evaluate, type RuleInput } from "./rules/engine";
import type { ContentStatus } from "./constants";

const actorOf = (u: SessionUser): Actor => ({ id: u.id, name: u.name });

const EDITABLE: ContentStatus[] = ["DRAFT", "CHANGES_REQUESTED", "IN_REVIEW", "APPROVED", "AWAITING_OWNER"];
const CANCELLABLE: ContentStatus[] = ["DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "AWAITING_OWNER", "SCHEDULED"];

export async function getSettings(tx: Tx = prisma) {
  return (await tx.settings.findUnique({ where: { id: 1 } })) ?? (await tx.settings.create({ data: { id: 1 } }));
}

async function loadContent(id: string, tx: Tx = prisma) {
  const c = await tx.contentItem.findUnique({ where: { id } });
  if (!c) throw new WorkflowError("Kandungan tidak ditemui.");
  return c;
}

export type NewContent = {
  title: string;
  productId: string;
  platform: string;
  country: string;
  language: string;
  contentType: string;
  body: string;
  aiGenerated?: boolean;
};

export async function createContent(user: SessionUser, data: NewContent) {
  requirePermission(user, "createContent");
  if (!data.title?.trim() || !data.body?.trim()) throw new WorkflowError("Tajuk dan kandungan wajib diisi.");
  if (!data.productId) throw new WorkflowError("Pilih produk.");
  if (!["THREADS", "FACEBOOK_PAGE", "EMAIL", "OTHER"].includes(data.platform)) throw new WorkflowError("Platform tidak sah.");
  return prisma.$transaction(async (tx) => {
    const c = await tx.contentItem.create({
      data: { ...data, aiGenerated: data.aiGenerated ?? false, authorId: user.id, status: "DRAFT", version: 1 },
    });
    await tx.contentVersion.create({ data: { contentId: c.id, version: 1, body: data.body, editedBy: user.id } });
    await audit(actorOf(user), "content.create", "ContentItem", c.id, { title: c.title, aiGenerated: c.aiGenerated }, tx);
    return c;
  });
}

/** Suntingan mencipta versi baharu dan memulakan semula semakan (kelulusan lama tidak terpakai). */
export async function editContent(user: SessionUser, id: string, body: string, title?: string) {
  requirePermission(user, "editContent");
  if (!body?.trim()) throw new WorkflowError("Kandungan tidak boleh kosong.");
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    if (!EDITABLE.includes(c.status as ContentStatus)) {
      throw new WorkflowError("Kandungan yang sudah dijadualkan, diterbitkan atau dibatalkan tidak boleh disunting. Batalkan jadual dahulu.");
    }
    const version = c.version + 1;
    const updated = await tx.contentItem.update({
      where: { id },
      data: { body, title: title ?? c.title, version, status: "DRAFT", ownerApprovedById: null, ownerApprovedAt: null, riskLevel: "LOW" },
    });
    await tx.contentVersion.create({ data: { contentId: id, version, body, editedBy: user.id } });
    await audit(actorOf(user), "content.edit", "ContentItem", id, { fromVersion: c.version, toVersion: version, previousStatus: c.status }, tx);
    return updated;
  });
}

async function loadRules(tx: Tx): Promise<RuleInput[]> {
  return tx.rule.findMany({ where: { isCurrent: true } });
}

async function checkContext(productId: string, tx: Tx) {
  const p = await tx.product.findUnique({ where: { id: productId }, include: { claims: true, links: true } });
  if (!p) throw new WorkflowError("Produk tidak ditemui.");
  return {
    product: p,
    ctx: {
      approvedClaims: p.claims.filter((c) => c.sourceUrl.trim().length > 0).map((c) => c.text),
      priceCents: p.priceCents,
      currency: p.currency,
      affiliateUrls: p.links.filter((l) => l.status !== "BROKEN" && l.status !== "EXPIRED").map((l) => l.url),
    },
  };
}

/** Jalankan semakan automatik dan simpan keputusan beserta salinan versi peraturan. */
export async function runChecks(contentId: string, actor: Actor, tx: Tx = prisma) {
  const c = await loadContent(contentId, tx);
  const rules = await loadRules(tx);
  const { product, ctx } = await checkContext(c.productId, tx);
  const res = evaluate(
    { body: c.body, platform: c.platform, country: c.country, programId: product.programId, contentType: c.contentType },
    rules,
    ctx,
  );
  const run = await tx.checkRun.create({
    data: {
      contentId,
      contentVersion: c.version,
      result: res.result,
      riskLevel: res.riskLevel,
      rulesSnapshot: JSON.stringify(
        res.appliedRules.map((r) => ({ id: r.id, key: r.key, version: r.version, name: r.name, checkType: r.checkType, config: r.config, onTrigger: r.onTrigger, severity: r.severity, sourceUrl: r.sourceUrl })),
      ),
      findings: { create: res.findings },
    },
    include: { findings: true },
  });
  await tx.contentItem.update({ where: { id: contentId }, data: { riskLevel: res.riskLevel } });
  await audit(actor, "check.run", "ContentItem", contentId, { version: c.version, result: res.result, risk: res.riskLevel, findings: res.findings.length, checkRunId: run.id }, tx);
  return run;
}

async function latestCheck(contentId: string, version: number, tx: Tx) {
  return tx.checkRun.findFirst({ where: { contentId, contentVersion: version }, orderBy: { createdAt: "desc" }, include: { findings: true } });
}

export async function submitForReview(user: SessionUser, id: string) {
  requirePermission(user, "editContent");
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    if (!["DRAFT", "CHANGES_REQUESTED"].includes(c.status)) throw new WorkflowError("Hanya draf boleh dihantar untuk semakan.");
    const run = await runChecks(id, actorOf(user), tx);
    if (run.result === "FAIL") {
      await tx.contentItem.update({ where: { id }, data: { status: "CHANGES_REQUESTED" } });
      await audit(actorOf(user), "content.blocked", "ContentItem", id, { reason: "Semakan automatik gagal", checkRunId: run.id }, tx);
      return { status: "CHANGES_REQUESTED" as const, run };
    }
    await tx.contentItem.update({ where: { id }, data: { status: "IN_REVIEW", submittedAt: new Date() } });
    await audit(actorOf(user), "content.submit", "ContentItem", id, { version: c.version, autoResult: run.result }, tx);
    return { status: "IN_REVIEW" as const, run };
  });
}

/** Bilangan reviewer berbeza yang diperlukan untuk versi semasa. */
export async function requiredApprovals(riskLevel: string, tx: Tx = prisma) {
  const s = await getSettings(tx);
  return riskLevel === "HIGH" ? Math.max(1, s.highRiskReviewers) : 1;
}

async function approvalsFor(contentId: string, version: number, tx: Tx) {
  const reviews = await tx.review.findMany({ where: { contentId, contentVersion: version } });
  const rejected = reviews.some((r) => r.decision === "REJECT");
  const approvers = new Set(reviews.filter((r) => r.decision === "APPROVE").map((r) => r.reviewerId));
  return { rejected, approvers };
}

export async function reviewContent(user: SessionUser, id: string, decision: "APPROVE" | "REJECT", comment: string) {
  requirePermission(user, "reviewContent");
  if (!comment || comment.trim().length < 3) throw new WorkflowError("Komen penyemak wajib diisi.");
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    if (c.status !== "IN_REVIEW") throw new WorkflowError("Kandungan ini tidak menunggu semakan.");
    if (c.authorId === user.id) throw new PermissionError("Penyemak tidak boleh menyemak kandungan sendiri.");
    const existing = await tx.review.findFirst({ where: { contentId: id, contentVersion: c.version, reviewerId: user.id } });
    if (existing) throw new WorkflowError("Anda sudah merekod keputusan untuk versi ini.");

    const run = await latestCheck(id, c.version, tx);
    if (!run) throw new WorkflowError("Semakan automatik belum dijalankan untuk versi ini.");
    if (decision === "APPROVE" && run.result === "FAIL") throw new WorkflowError("Kandungan yang gagal semakan automatik tidak boleh diluluskan.");

    await tx.review.create({ data: { contentId: id, contentVersion: c.version, reviewerId: user.id, decision, comment: comment.trim() } });
    await audit(actorOf(user), `review.${decision.toLowerCase()}`, "ContentItem", id, { version: c.version, comment: comment.trim() }, tx);

    if (decision === "REJECT") {
      await tx.contentItem.update({ where: { id }, data: { status: "CHANGES_REQUESTED" } });
      return { status: "CHANGES_REQUESTED" as const };
    }

    const needed = await requiredApprovals(c.riskLevel, tx);
    const { approvers } = await approvalsFor(id, c.version, tx);
    if (approvers.size < needed) return { status: "IN_REVIEW" as const, approvals: approvers.size, needed };

    // Penyemak manusia telah menilai semua dapatan "perlu semakan"
    await tx.checkFinding.updateMany({ where: { checkRunId: run.id, label: "NEEDS_REVIEW" }, data: { resolved: true, resolvedBy: [...approvers].join(","), resolvedAt: new Date() } });

    const settings = await getSettings(tx);
    const next: ContentStatus = settings.approvalMode === "OWNER_FINAL" ? "AWAITING_OWNER" : "APPROVED";
    await tx.contentItem.update({ where: { id }, data: { status: next } });
    await audit(SYSTEM_ACTOR, "content.approved_by_reviewers", "ContentItem", id, { version: c.version, approvers: [...approvers], next }, tx);
    return { status: next };
  });
}

export async function ownerApprove(user: SessionUser, id: string) {
  if (!user.isOwner) throw new PermissionError("Hanya pemilik boleh memberi kelulusan akhir.");
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    if (c.status !== "AWAITING_OWNER") throw new WorkflowError("Kandungan ini tidak menunggu kelulusan pemilik.");
    await tx.contentItem.update({ where: { id }, data: { status: "APPROVED", ownerApprovedById: user.id, ownerApprovedAt: new Date() } });
    await audit(actorOf(user), "content.owner_approve", "ContentItem", id, { version: c.version }, tx);
  });
}

/**
 * Sekatan penerbitan. Dipanggil semasa menjadual DAN sekali lagi sejurus sebelum terbit.
 * Pulangkan senarai sebab kandungan disekat (kosong = dibenarkan).
 */
export async function publishBlockers(contentId: string, tx: Tx = prisma, opts: { allowScheduled?: boolean } = {}): Promise<string[]> {
  const reasons: string[] = [];
  const c = await loadContent(contentId, tx);
  const settings = await getSettings(tx);
  if (settings.publishingPaused) reasons.push("Semua penerbitan sedang dihentikan oleh Admin.");
  const okStatus = opts.allowScheduled ? ["APPROVED", "SCHEDULED"] : ["APPROVED"];
  if (!okStatus.includes(c.status)) reasons.push(`Status kandungan ialah ${c.status}, bukan Diluluskan.`);

  const run = await latestCheck(contentId, c.version, tx);
  if (!run) reasons.push("Tiada semakan automatik untuk versi semasa.");
  else {
    if (run.result === "FAIL") reasons.push("Semakan automatik gagal.");
    const openHigh = run.findings.filter((f) => !f.resolved && (f.label === "FAIL" || f.severity === "HIGH"));
    if (openHigh.length) reasons.push(`${openHigh.length} isu berisiko tinggi belum diselesaikan.`);
  }

  const needed = await requiredApprovals(c.riskLevel, tx);
  const { approvers, rejected } = await approvalsFor(contentId, c.version, tx);
  if (rejected) reasons.push("Versi ini telah ditolak oleh penyemak.");
  if (approvers.size < needed) reasons.push(`Perlu ${needed} kelulusan penyemak, ada ${approvers.size}.`);
  if (approvers.has(c.authorId)) reasons.push("Pengarang tidak boleh meluluskan kandungan sendiri.");

  if (settings.approvalMode === "OWNER_FINAL" && !c.ownerApprovedAt) reasons.push("Kelulusan akhir pemilik diperlukan.");
  return reasons;
}

export function dayKey(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Kawalan kekerapan: had post sehari bagi setiap platform dan jarak minimum antara post. */
export async function frequencyBlockers(platform: string, at: Date, excludeContentId: string | null, tx: Tx = prisma): Promise<string[]> {
  const s = await getSettings(tx);
  const jobs = await tx.publishJob.findMany({
    where: { status: { in: ["SCHEDULED", "PUBLISHED", "HELD"] }, content: { platform }, NOT: excludeContentId ? { contentId: excludeContentId } : undefined },
  });
  const reasons: string[] = [];
  const day = dayKey(at, s.timezone);
  const sameDay = jobs.filter((j) => dayKey(j.scheduledAt, s.timezone) === day);
  if (sameDay.length >= s.maxPostsPerDayPerPlatform) reasons.push(`Had ${s.maxPostsPerDayPerPlatform} post sehari untuk platform ini sudah dicapai pada ${day}.`);
  const gapMs = s.minMinutesBetweenPosts * 60_000;
  if (jobs.some((j) => Math.abs(j.scheduledAt.getTime() - at.getTime()) < gapMs)) reasons.push(`Jarak antara post mesti sekurang-kurangnya ${s.minMinutesBetweenPosts} minit.`);
  return reasons;
}

async function channelFor(platform: string, tx: Tx) {
  const integ = await tx.integration.findUnique({ where: { kind: platform } });
  // MVP: walaupun integrasi disahkan, penerbit sebenar belum dilaksanakan. Lihat src/lib/publisher.ts.
  return integ?.status === "VERIFIED" ? platform : "MOCK";
}

export async function scheduleContent(user: SessionUser, id: string, at: Date) {
  requirePermission(user, "scheduleContent");
  if (Number.isNaN(at.getTime())) throw new WorkflowError("Masa jadual tidak sah.");
  if (at.getTime() < Date.now() - 60_000) throw new WorkflowError("Masa jadual mesti pada masa hadapan.");
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    const blockers = [...(await publishBlockers(id, tx)), ...(await frequencyBlockers(c.platform, at, id, tx))];
    if (blockers.length) throw new WorkflowError("Tidak boleh dijadualkan: " + blockers.join(" "));
    const s = await getSettings(tx);
    const channel = await channelFor(c.platform, tx);
    await tx.publishJob.upsert({
      where: { contentId: id },
      create: { contentId: id, scheduledAt: at, timezone: s.timezone, channel, createdBy: user.id },
      update: { scheduledAt: at, timezone: s.timezone, channel, status: "SCHEDULED", error: null, postUrl: null, publishedAt: null, createdBy: user.id },
    });
    await tx.contentItem.update({ where: { id }, data: { status: "SCHEDULED" } });
    await audit(actorOf(user), "content.schedule", "ContentItem", id, { at: at.toISOString(), channel, version: c.version }, tx);
  });
}

/** Batal atau tarik balik kandungan yang belum diterbitkan. */
export async function cancelContent(user: SessionUser, id: string, reason: string) {
  if (!can(user, "cancelContent") && !can(user, "editContent")) throw new PermissionError();
  return prisma.$transaction(async (tx) => {
    const c = await loadContent(id, tx);
    if (!CANCELLABLE.includes(c.status as ContentStatus)) throw new WorkflowError("Kandungan yang sudah diterbitkan tidak boleh dibatalkan di sini.");
    if (c.status === "SCHEDULED" && !can(user, "cancelContent")) throw new PermissionError("Hanya Publisher atau Admin boleh membatalkan jadual.");
    await tx.contentItem.update({ where: { id }, data: { status: "CANCELLED" } });
    await tx.publishJob.updateMany({ where: { contentId: id, status: { in: ["SCHEDULED", "HELD"] } }, data: { status: "CANCELLED" } });
    await audit(actorOf(user), "content.cancel", "ContentItem", id, { previousStatus: c.status, reason }, tx);
  });
}

/** Butang "hentikan semua penerbitan". */
export async function setPublishingPaused(user: SessionUser, paused: boolean) {
  requirePermission(user, "pausePublishing");
  if (!paused && !can(user, "manageSettings")) throw new PermissionError("Hanya Admin boleh menyambung semula penerbitan.");
  return prisma.$transaction(async (tx) => {
    await getSettings(tx);
    await tx.settings.update({ where: { id: 1 }, data: { publishingPaused: paused } });
    const r = paused
      ? await tx.publishJob.updateMany({ where: { status: "SCHEDULED" }, data: { status: "HELD" } })
      : await tx.publishJob.updateMany({ where: { status: "HELD" }, data: { status: "SCHEDULED" } });
    await audit(actorOf(user), paused ? "publishing.pause_all" : "publishing.resume", "Settings", "1", { jobsAffected: r.count }, tx);
    return r.count;
  });
}
