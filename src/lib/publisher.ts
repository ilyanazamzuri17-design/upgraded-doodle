/**
 * Penerbitan. MVP hanya ada penerbit OLOK-OLOK (MOCK) yang merekod ke DB/audit log
 * dan tidak menghubungi mana-mana platform. Penerbit sebenar (Threads API,
 * Facebook Graph API) hanya ditambah selepas pemilik memberi konfigurasi dan mengesahkannya.
 */
import { prisma } from "./db";
import { audit, SYSTEM_ACTOR } from "./audit";
import { publishBlockers, frequencyBlockers, getSettings } from "./workflow";

export type PublishOutcome = { jobId: string; contentId: string; status: "PUBLISHED" | "FAILED" | "SKIPPED"; message: string };

/** Proses job yang sudah tiba masanya. Sekatan disemak semula sebelum setiap penerbitan. */
export async function processDueJobs(now = new Date()): Promise<PublishOutcome[]> {
  const settings = await getSettings();
  if (settings.publishingPaused) return [];
  const due = await prisma.publishJob.findMany({ where: { status: "SCHEDULED", scheduledAt: { lte: now } }, include: { content: true } });
  const out: PublishOutcome[] = [];

  for (const job of due) {
    const blockers = await publishBlockers(job.contentId, prisma, { allowScheduled: true });
    if (blockers.length) {
      await prisma.publishJob.update({ where: { id: job.id }, data: { status: "FAILED", error: blockers.join(" ") } });
      await prisma.alert.create({ data: { kind: "INTEGRATION_FAILED", message: `Penerbitan "${job.content.title}" disekat: ${blockers.join(" ")}`, refType: "ContentItem", refId: job.contentId } });
      await audit(SYSTEM_ACTOR, "publish.blocked", "ContentItem", job.contentId, { jobId: job.id, blockers });
      out.push({ jobId: job.id, contentId: job.contentId, status: "FAILED", message: blockers.join(" ") });
      continue;
    }

    if (job.channel !== "MOCK") {
      // Penerbit sebenar belum dilaksanakan dalam MVP. Jangan cuba sambung.
      const msg = `Saluran ${job.channel} belum dilaksanakan. Gunakan eksport manual.`;
      await prisma.publishJob.update({ where: { id: job.id }, data: { status: "FAILED", error: msg } });
      await audit(SYSTEM_ACTOR, "publish.failed", "ContentItem", job.contentId, { jobId: job.id, error: msg });
      out.push({ jobId: job.id, contentId: job.contentId, status: "FAILED", message: msg });
      continue;
    }

    const postUrl = `mock://${job.content.platform.toLowerCase()}/${job.contentId}`;
    await prisma.$transaction(async (tx) => {
      await tx.publishJob.update({ where: { id: job.id }, data: { status: "PUBLISHED", publishedAt: now, postUrl } });
      await tx.contentItem.update({ where: { id: job.contentId }, data: { status: "PUBLISHED" } });
      await audit(SYSTEM_ACTOR, "publish.mock", "ContentItem", job.contentId, { jobId: job.id, postUrl, note: "Penerbitan olok-olok. Tiada apa-apa dihantar ke platform." }, tx);
    });
    out.push({ jobId: job.id, contentId: job.contentId, status: "PUBLISHED", message: postUrl });
  }
  return out;
}

/** Cari slot seterusnya yang mematuhi had kekerapan (untuk mod TEAM_AUTO). */
export async function nextAvailableSlot(platform: string, from = new Date()): Promise<Date> {
  const s = await getSettings();
  const step = Math.max(15, s.minMinutesBetweenPosts) * 60_000;
  let t = new Date(Math.ceil((from.getTime() + 30 * 60_000) / (15 * 60_000)) * 15 * 60_000);
  for (let i = 0; i < 24 * 4 * 30; i++) {
    if ((await frequencyBlockers(platform, t, null)).length === 0) return t;
    t = new Date(t.getTime() + Math.min(step, 15 * 60_000));
  }
  throw new Error("Tiada slot tersedia dalam 30 hari.");
}

export function toIcs(events: { uid: string; title: string; start: Date; description: string }[]): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => "\\" + m);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//affiliate-review-hub//MS", "CALSCALE:GREGORIAN"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@affiliate-review-hub`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(e.start)}`, `DTEND:${fmt(new Date(e.start.getTime() + 15 * 60_000))}`, `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/**
 * Mod TEAM_AUTO: kandungan yang sudah DILULUSKAN dan lulus semua sekatan dijadualkan
 * secara automatik ke slot seterusnya. Dalam mod OWNER_FINAL fungsi ini tidak berbuat apa-apa.
 */
export async function autoScheduleApproved(now = new Date()) {
  const s = await getSettings();
  if (s.approvalMode !== "TEAM_AUTO" || s.publishingPaused) return 0;
  const approved = await prisma.contentItem.findMany({ where: { status: "APPROVED", publishJob: null } });
  let n = 0;
  for (const c of approved) {
    if ((await publishBlockers(c.id)).length) continue;
    const at = await nextAvailableSlot(c.platform, now);
    await prisma.$transaction(async (tx) => {
      await tx.publishJob.create({ data: { contentId: c.id, scheduledAt: at, timezone: s.timezone, channel: "MOCK", createdBy: "system" } });
      await tx.contentItem.update({ where: { id: c.id }, data: { status: "SCHEDULED" } });
      await audit(SYSTEM_ACTOR, "content.auto_schedule", "ContentItem", c.id, { at: at.toISOString() }, tx);
    });
    n++;
  }
  return n;
}
