/**
 * Data contoh. Semua produk, kandungan dan metrik contoh ditanda isSample / dataKind=SAMPLE
 * dan nama produk bermula dengan "[CONTOH]". Pautan contoh guna domain example.com.
 */
import { prisma } from "./db";
import { hashPassword } from "./session";
import { audit, SYSTEM_ACTOR } from "./audit";
import { parseRoles, type SessionUser } from "./rbac";
import { starterRules } from "./rules/starter-rules";
import { createContent, submitForReview, reviewContent, ownerApprove, scheduleContent, getSettings } from "./workflow";
import { processDueJobs } from "./publisher";

export const SEED_USERS = [
  { email: "pemilik@example.com", name: "Pemilik (Admin)", roles: "ADMIN", isOwner: true },
  { email: "creator@example.com", name: "Aina (Content Creator)", roles: "CREATOR", isOwner: false },
  { email: "reviewer1@example.com", name: "Badrul (Compliance Reviewer)", roles: "REVIEWER", isOwner: false },
  { email: "reviewer2@example.com", name: "Chong (Compliance Reviewer)", roles: "REVIEWER", isOwner: false },
  { email: "publisher@example.com", name: "Devi (Publisher)", roles: "PUBLISHER", isOwner: false },
];

const toSession = (u: { id: string; name: string; email: string; roles: string; isOwner: boolean }): SessionUser => ({
  id: u.id, name: u.name, email: u.email, roles: parseRoles(u.roles), isOwner: u.isOwner,
});

export async function clearDatabase() {
  // Hanya untuk seed/ujian tempatan. Tiada laluan UI memanggil fungsi ini.
  await prisma.$transaction([
    prisma.checkFinding.deleteMany(), prisma.checkRun.deleteMany(), prisma.review.deleteMany(), prisma.publishJob.deleteMany(),
    prisma.contentVersion.deleteMany(), prisma.contentItem.deleteMany(), prisma.productClaim.deleteMany(), prisma.affiliateLink.deleteMany(),
    prisma.metricRecord.deleteMany(), prisma.product.deleteMany(), prisma.rule.deleteMany(), prisma.affiliateProgram.deleteMany(),
    prisma.alert.deleteMany(), prisma.report.deleteMany(), prisma.integration.deleteMany(), prisma.settings.deleteMany(),
    prisma.auditLog.deleteMany(), prisma.user.deleteMany(),
  ]);
}

export async function seedBase(password: string) {
  const passwordHash = await hashPassword(password);
  const users: Record<string, SessionUser> = {};
  for (const u of SEED_USERS) {
    const created = await prisma.user.create({ data: { ...u, passwordHash } });
    users[u.email.split("@")[0]] = toSession(created);
  }
  await getSettings();
  await prisma.settings.update({ where: { id: 1 }, data: { approvalMode: "OWNER_FINAL", highRiskReviewers: 2, timezone: "Asia/Kuala_Lumpur", maxPostsPerDayPerPlatform: 3, minMinutesBetweenPosts: 120, reportAnchorDate: new Date("2026-12-07T16:00:00Z") } });

  const shopee = await prisma.affiliateProgram.create({
    data: {
      name: "Shopee Affiliate Program (MY)", network: "Shopee",
      terms: "Ringkasan: ikut Garis Panduan Komuniti Media Sosial Shopee Affiliates. Jangan beli melalui pautan sendiri; jangan salin kandungan affiliate lain; kategori tertentu dilarang.",
      promotionRestrictions: "Judi, tembakau, senjata, dadah, kandungan lucah, produk kesihatan seksual, clickbait, kandungan mengelirukan.",
      termsSourceUrl: "https://help.shopee.com.my/portal/10/article/140075-[ENG]-Shopee-Affiliates-Social-Media-Community-Guidelines",
    },
  });
  const tiktok = await prisma.affiliateProgram.create({
    data: { name: "TikTok Shop Affiliate (MY)", network: "TikTok Shop", terms: "Belum dimasukkan. Admin perlu tambah ringkasan terma dan pautan rasmi.", promotionRestrictions: "" },
  });

  for (const r of starterRules({ shopee: shopee.id, tiktok: tiktok.id })) {
    await prisma.rule.create({
      data: {
        key: r.key, name: r.name, description: r.description ?? "", country: r.country ?? "*", platform: r.platform ?? "*",
        programId: r.programId ?? "*", contentType: r.contentType ?? "*", checkType: r.checkType, config: r.config ?? "{}",
        severity: r.severity ?? "MEDIUM", onTrigger: r.onTrigger ?? "NEEDS_REVIEW", sourceUrl: r.sourceUrl ?? null,
        sourceNote: r.sourceNote ?? "", reviewedAt: r.sourceUrl && !r.sourceUrl.startsWith("dalaman:") ? new Date("2026-12-08") : null,
      },
    });
  }
  for (const kind of ["THREADS", "FACEBOOK_PAGE", "EMAIL", "SHOPEE_REPORT", "TIKTOK_REPORT"]) await prisma.integration.create({ data: { kind } });
  await audit(SYSTEM_ACTOR, "seed.base", "System", null, { users: SEED_USERS.length });
  return { users, programs: { shopee, tiktok } };
}

export async function seedSamples(users: Record<string, SessionUser>, programs: { shopee: { id: string }; tiktok: { id: string } }) {
  const botol = await prisma.product.create({
    data: {
      name: "[CONTOH] Botol Air Keluli 750ml", description: "Botol air keluli tahan karat dengan penutup kedap.",
      targetAudience: "pekerja pejabat dan pelajar", customerProblem: "Air jadi suam selepas beberapa jam di pejabat, jadi terpaksa beli air sejuk setiap petang", countries: "MY", languages: "ms,en", priceCents: 3990, commissionRate: 5,
      isSample: true, programId: programs.shopee.id,
      links: { create: [{ url: "https://example.com/contoh-shopee/botol?aff_id=CONTOH123&sub_id=threads&utm_source=affiliate", programId: programs.shopee.id }] },
      claims: { create: [{ text: "Kapasiti 750ml", sourceUrl: "https://example.com/contoh-spesifikasi-botol", sourceNote: "Halaman spesifikasi penjual (contoh)", verifiedAt: new Date() }] },
    },
    include: { links: true },
  });
  const lampu = await prisma.product.create({
    data: {
      name: "[CONTOH] Lampu Meja LED Boleh Lipat", description: "Lampu meja LED dengan tiga tahap kecerahan dan port USB-C.",
      targetAudience: "pelajar dan pekerja dari rumah", customerProblem: "Mata cepat penat bila belajar atau kerja waktu malam kerana lampu bilik terlalu malap atau silau", countries: "MY", languages: "ms,en", priceCents: null, commissionRate: null,
      isSample: true, programId: programs.tiktok.id,
      links: { create: [{ url: "https://example.com/contoh-tiktok/lampu?aff=CONTOH456&src=fb", programId: programs.tiktok.id, expiresAt: new Date("2026-12-01") }] },
      claims: { create: [{ text: "Tiga tahap kecerahan", sourceUrl: "https://example.com/contoh-spesifikasi-lampu", sourceNote: "Halaman produk (contoh)" }] },
    },
    include: { links: true },
  });

  const link = botol.links[0].url;
  const { creator, reviewer1, reviewer2, pemilik, publisher } = users;

  // 1. Draf
  const draft = await createContent(creator, { title: "[CONTOH] Botol – draf Threads", productId: botol.id, platform: "THREADS", country: "MY", language: "ms", contentType: "POST", body: `#iklan Air dah suam sebelum lunch?\n\nBotol air keluli tahan karat dengan penutup kedap. Kapasiti 750ml, cukup untuk separuh hari bekerja.\n\nPautan affiliate: ${link}`, aiGenerated: true });
  await prisma.contentItem.update({ where: { id: draft.id }, data: { isSample: true } });

  // 2. Gagal semakan automatik (tiada pendedahan + janji hasil)
  const bad = await createContent(creator, { title: "[CONTOH] Botol – contoh gagal", productId: botol.id, platform: "THREADS", country: "MY", language: "ms", contentType: "POST", body: `Botol terbaik di Malaysia! 100% berkesan, stok terhad, hari ini sahaja RM29.90!\n\n${link}` });
  await prisma.contentItem.update({ where: { id: bad.id }, data: { isSample: true } });
  await submitForReview(creator, bad.id);

  // 3. Menunggu semakan
  const pending = await createContent(creator, { title: "[CONTOH] Lampu – Facebook Page", productId: lampu.id, platform: "FACEBOOK_PAGE", country: "MY", language: "en", contentType: "POST", body: `#ad Eyes tired after studying late because the room light is too dim?\n\nA foldable LED desk lamp with three brightness levels, so you can set the light you need.\n\nAffiliate link: ${lampu.links[0].url}` });
  await prisma.contentItem.update({ where: { id: pending.id }, data: { isSample: true } });
  await submitForReview(creator, pending.id);

  // 4. Diluluskan reviewer (dua jika risiko tinggi) + pemilik, dijadual dan diterbitkan secara OLOK-OLOK
  const ok = await createContent(creator, { title: "[CONTOH] Botol – Threads diterbitkan (olok-olok)", productId: botol.id, platform: "THREADS", country: "MY", language: "ms", contentType: "POST", body: `#iklan Penat beli air sejuk setiap petang?\n\nBotol air keluli tahan karat dengan penutup kedap. Kapasiti 750ml.\n\nPautan affiliate: ${link}` });
  await prisma.contentItem.update({ where: { id: ok.id }, data: { isSample: true } });
  await submitForReview(creator, ok.id);
  const first = await reviewContent(reviewer1, ok.id, "APPROVE", "Pendedahan jelas di awal. Dakwaan kapasiti ada sumber.");
  // Reviewer kedua hanya diperlukan jika kandungan berisiko tinggi
  if (first.status === "IN_REVIEW") await reviewContent(reviewer2, ok.id, "APPROVE", "Setuju. Tiada janji hasil.");
  await ownerApprove(pemilik, ok.id);
  const at = new Date(Date.now() + 5 * 60_000);
  await scheduleContent(publisher, ok.id, at);
  await processDueJobs(new Date(at.getTime() + 1000));

  // Metrik CONTOH (bukan data sebenar)
  const days = [1, 3, 5, 8, 10];
  for (const d of days) {
    await prisma.metricRecord.create({ data: { productId: botol.id, contentId: ok.id, platform: "THREADS", date: new Date(Date.now() - d * 86400_000), clicks: 10 + d, sales: null, commissionCents: null, dataKind: "SAMPLE", source: "Data contoh untuk demo. Bukan data sebenar." } });
  }
  await audit(SYSTEM_ACTOR, "seed.samples", "System", null, { note: "Data contoh berlabel dicipta" });
}
