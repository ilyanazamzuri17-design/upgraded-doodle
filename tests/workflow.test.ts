import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import {
  submitForReview, reviewContent, ownerApprove, scheduleContent, cancelContent, setPublishingPaused, editContent, publishBlockers,
} from "@/lib/workflow";
import { processDueJobs, autoScheduleApproved } from "@/lib/publisher";
import { PermissionError, WorkflowError, type SessionUser } from "@/lib/rbac";
import { freshDb, draft, GOOD_BODY } from "./helpers";

let users: Record<string, SessionUser>;
let productId: string;

beforeEach(async () => {
  const s = await freshDb();
  users = s.users;
  productId = s.product.id;
});

async function approvedByReviewers() {
  const c = await draft(users.creator, productId);
  const r = await submitForReview(users.creator, c.id);
  expect(r.status).toBe("IN_REVIEW");
  const r1 = await reviewContent(users.reviewer1, c.id, "APPROVE", "OK 1");
  if (r1.status === "IN_REVIEW") await reviewContent(users.reviewer2, c.id, "APPROVE", "OK 2");
  return c;
}
const future = (min = 60) => new Date(Date.now() + min * 60_000);

describe("peranan", () => {
  it("reviewer tidak boleh mencipta kandungan; creator tidak boleh menyemak atau menjadual", async () => {
    await expect(draft(users.reviewer1, productId)).rejects.toBeInstanceOf(PermissionError);
    const c = await draft(users.creator, productId);
    await submitForReview(users.creator, c.id);
    await expect(reviewContent(users.creator, c.id, "APPROVE", "saya lulus")).rejects.toBeInstanceOf(PermissionError);
    await expect(scheduleContent(users.creator, c.id, future())).rejects.toBeInstanceOf(PermissionError);
  });

  it("penyemak tidak boleh menyemak kandungan sendiri", async () => {
    await prisma.user.update({ where: { id: users.reviewer1.id }, data: { roles: "REVIEWER,CREATOR" } });
    const me = { ...users.reviewer1, roles: ["REVIEWER", "CREATOR"] as SessionUser["roles"] };
    const c = await draft(me, productId);
    await submitForReview(me, c.id);
    await expect(reviewContent(me, c.id, "APPROVE", "lulus sendiri")).rejects.toThrow(/sendiri/);
  });

  it("hanya pemilik boleh memberi kelulusan akhir", async () => {
    const c = await approvedByReviewers();
    await expect(ownerApprove(users.publisher, c.id)).rejects.toBeInstanceOf(PermissionError);
    await ownerApprove(users.pemilik, c.id);
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.status).toBe("APPROVED");
  });
});

describe("aliran semakan", () => {
  it("kandungan bermula sebagai draf", async () => {
    const c = await draft(users.creator, productId);
    expect(c.status).toBe("DRAFT");
    expect(await prisma.contentVersion.count({ where: { contentId: c.id } })).toBe(1);
  });

  it("kandungan yang gagal semakan automatik disekat dan dikembalikan", async () => {
    const c = await draft(users.creator, productId, { body: "Botol ini dijamin berkesan! https://example.com/p?aff_id=ABC&sub_id=x" });
    const r = await submitForReview(users.creator, c.id);
    expect(r.status).toBe("CHANGES_REQUESTED");
    expect(r.run.result).toBe("FAIL");
    expect((await publishBlockers(c.id)).join(" ")).toMatch(/gagal/i);
  });

  it("komen penyemak wajib dan keputusan direkod dengan identiti dan masa", async () => {
    const c = await draft(users.creator, productId);
    await submitForReview(users.creator, c.id);
    await expect(reviewContent(users.reviewer1, c.id, "APPROVE", "")).rejects.toBeInstanceOf(WorkflowError);
    await reviewContent(users.reviewer1, c.id, "REJECT", "Pendedahan perlu lebih jelas");
    const rev = await prisma.review.findFirst({ where: { contentId: c.id } });
    expect(rev).toMatchObject({ reviewerId: users.reviewer1.id, decision: "REJECT", comment: "Pendedahan perlu lebih jelas" });
    expect(rev!.createdAt).toBeInstanceOf(Date);
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.status).toBe("CHANGES_REQUESTED");
  });

  it("risiko tinggi memerlukan dua reviewer berbeza apabila ditetapkan", async () => {
    // "terbaik" mencetuskan dakwaan tanpa sumber (risiko tinggi, perlu semakan)
    const c = await draft(users.creator, productId, { body: GOOD_BODY.replace("Botol keluli.", "Botol keluli terbaik.") });
    await submitForReview(users.creator, c.id);
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.riskLevel).toBe("HIGH");
    const r1 = await reviewContent(users.reviewer1, c.id, "APPROVE", "Disemak OK");
    expect(r1.status).toBe("IN_REVIEW");
    await expect(reviewContent(users.reviewer1, c.id, "APPROVE", "lagi")).rejects.toThrow(/sudah merekod/);
    const r2 = await reviewContent(users.reviewer2, c.id, "APPROVE", "Disemak OK");
    expect(r2.status).toBe("AWAITING_OWNER");
  });

  it("satu reviewer mencukupi jika tetapan = 1", async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { highRiskReviewers: 1 } });
    const c = await draft(users.creator, productId, { body: GOOD_BODY.replace("Botol keluli.", "Botol keluli terbaik.") });
    await submitForReview(users.creator, c.id);
    expect((await reviewContent(users.reviewer1, c.id, "APPROVE", "Disemak OK")).status).toBe("AWAITING_OWNER");
  });

  it("suntingan selepas kelulusan membatalkan kelulusan dan mencipta versi baharu", async () => {
    const c = await approvedByReviewers();
    await ownerApprove(users.pemilik, c.id);
    const e = await editContent(users.creator, c.id, c.body + " Tambahan.");
    expect(e.status).toBe("DRAFT");
    expect(e.version).toBe(2);
    expect(e.ownerApprovedAt).toBeNull();
    expect(await prisma.contentVersion.count({ where: { contentId: c.id } })).toBe(2);
  });
});

describe("sekatan penerbitan", () => {
  it("mod OWNER_FINAL: tidak boleh dijadual tanpa kelulusan pemilik", async () => {
    const c = await approvedByReviewers();
    await expect(scheduleContent(users.publisher, c.id, future())).rejects.toThrow(/Diluluskan|pemilik/);
    await ownerApprove(users.pemilik, c.id);
    await scheduleContent(users.publisher, c.id, future());
    expect((await prisma.publishJob.findUnique({ where: { contentId: c.id } }))!.channel).toBe("MOCK");
  });

  it("mod TEAM_AUTO: dijadual automatik selepas semua semakan wajib lulus", async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { approvalMode: "TEAM_AUTO" } });
    const c = await approvedByReviewers();
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.status).toBe("APPROVED");
    expect(await autoScheduleApproved()).toBe(1);
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.status).toBe("SCHEDULED");
  });

  it("penerbit olok-olok menerbitkan dan merekod pautan post", async () => {
    const c = await approvedByReviewers();
    await ownerApprove(users.pemilik, c.id);
    const at = future(5);
    await scheduleContent(users.publisher, c.id, at);
    const out = await processDueJobs(new Date(at.getTime() + 1000));
    expect(out[0].status).toBe("PUBLISHED");
    const job = await prisma.publishJob.findUnique({ where: { contentId: c.id } });
    expect(job!.postUrl).toMatch(/^mock:\/\//);
  });

  it("sekatan disemak semula sebelum terbit (cth kelulusan pemilik ditarik)", async () => {
    const c = await approvedByReviewers();
    await ownerApprove(users.pemilik, c.id);
    const at = future(5);
    await scheduleContent(users.publisher, c.id, at);
    await prisma.contentItem.update({ where: { id: c.id }, data: { ownerApprovedAt: null } });
    const out = await processDueJobs(new Date(at.getTime() + 1000));
    expect(out[0].status).toBe("FAILED");
    expect((await prisma.contentItem.findUnique({ where: { id: c.id } }))!.status).not.toBe("PUBLISHED");
  });

  it("butang hentikan semua penerbitan menahan jadual dan menyekat penerbitan", async () => {
    const c = await approvedByReviewers();
    await ownerApprove(users.pemilik, c.id);
    const at = future(5);
    await scheduleContent(users.publisher, c.id, at);
    expect(await setPublishingPaused(users.publisher, true)).toBe(1);
    expect(await processDueJobs(new Date(at.getTime() + 1000))).toHaveLength(0);
    expect((await prisma.publishJob.findUnique({ where: { contentId: c.id } }))!.status).toBe("HELD");
    await expect(setPublishingPaused(users.publisher, false)).rejects.toBeInstanceOf(PermissionError);
    await setPublishingPaused(users.pemilik, false);
    expect((await processDueJobs(new Date(at.getTime() + 1000)))[0].status).toBe("PUBLISHED");
  });

  it("post yang belum diterbitkan boleh ditarik balik", async () => {
    const c = await approvedByReviewers();
    await ownerApprove(users.pemilik, c.id);
    const at = future(5);
    await scheduleContent(users.publisher, c.id, at);
    await expect(cancelContent(users.creator, c.id, "x")).rejects.toBeInstanceOf(PermissionError);
    await cancelContent(users.publisher, c.id, "Tarik balik");
    expect((await prisma.publishJob.findUnique({ where: { contentId: c.id } }))!.status).toBe("CANCELLED");
    expect(await processDueJobs(new Date(at.getTime() + 1000))).toHaveLength(0);
  });

  it("had kekerapan post dikuatkuasakan", async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { maxPostsPerDayPerPlatform: 1, highRiskReviewers: 1, approvalMode: "TEAM_AUTO" } });
    const mk = async () => {
      const c = await draft(users.creator, productId);
      await submitForReview(users.creator, c.id);
      await reviewContent(users.reviewer1, c.id, "APPROVE", "Disemak OK");
      return c;
    };
    const a = await mk();
    const b = await mk();
    const base = new Date(Date.now() + 24 * 3600_000);
    await scheduleContent(users.publisher, a.id, base);
    await expect(scheduleContent(users.publisher, b.id, new Date(base.getTime() + 5 * 60_000))).rejects.toThrow(/Had 1 post sehari|Jarak/);
  });
});
