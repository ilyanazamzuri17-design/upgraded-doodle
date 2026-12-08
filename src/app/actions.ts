"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireUser } from "@/lib/auth-server";
import { createSessionToken, sessionCookieOptions, SESSION_COOKIE, verifyCredentials } from "@/lib/session";
import { audit } from "@/lib/audit";
import { PermissionError, WorkflowError, type SessionUser } from "@/lib/rbac";
import * as wf from "@/lib/workflow";
import * as products from "@/lib/products";
import * as admin from "@/lib/admin";
import { createRule, updateRule } from "@/lib/rules/admin";
import { generateReport } from "@/lib/report";
import { checkLinks } from "@/lib/links";
import { prisma } from "@/lib/db";

function message(e: unknown): string {
  if (e instanceof ZodError) return e.issues.map((i) => i.message).join("; ");
  if (e instanceof WorkflowError || e instanceof PermissionError) return e.message;
  console.error(e);
  return "Ralat tidak dijangka. Sila cuba lagi.";
}

/** Jalankan tindakan, kemudian redirect dengan mesej kejayaan atau ralat. */
async function run(back: string, fn: (u: SessionUser) => Promise<string | void>) {
  const u = await requireUser();
  let target: string;
  try {
    const okMsg = (await fn(u)) || "Berjaya disimpan.";
    target = `${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(okMsg)}`;
  } catch (e) {
    target = `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent(message(e))}`;
  }
  revalidatePath("/", "layout");
  redirect(target);
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";

// ---------- Sesi ----------
export async function loginAction(form: FormData) {
  const user = await verifyCredentials(s(form, "email"), s(form, "password"));
  if (!user) redirect("/login?error=" + encodeURIComponent("E-mel atau kata laluan salah."));
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
  await audit({ id: user.id, name: user.name }, "auth.login", "User", user.id, {});
  redirect("/");
}

export async function logoutAction() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

export async function changePasswordAction(form: FormData) {
  await run("/settings", async (u) => {
    await admin.changePassword(u, s(form, "password"));
    return "Kata laluan ditukar.";
  });
}

// ---------- Produk ----------
function productInput(f: FormData) {
  return {
    name: s(f, "name"), description: s(f, "description"), targetAudience: s(f, "targetAudience"), customerProblem: s(f, "customerProblem"), countries: s(f, "countries") || "MY",
    languages: s(f, "languages") || "ms,en", price: s(f, "price"), currency: s(f, "currency") || "MYR", commissionRate: s(f, "commissionRate"),
    programId: s(f, "programId"), active: f.has("active") ? bool(f, "active") : true,
  };
}

export async function createProductAction(form: FormData) {
  const u = await requireUser();
  let id = "";
  let err = "";
  try {
    const p = await products.saveProduct(u, productInput(form));
    id = p.id;
    const url = s(form, "url");
    if (url) await products.addLink(u, p.id, { url, programId: s(form, "programId"), expiresAt: s(form, "expiresAt") });
  } catch (e) {
    err = message(e);
  }
  if (err) redirect("/products?error=" + encodeURIComponent(err));
  redirect(`/products/${id}?ok=` + encodeURIComponent("Produk disimpan."));
}

export async function updateProductAction(id: string, form: FormData) {
  await run(`/products/${id}`, async (u) => void (await products.saveProduct(u, { ...productInput(form), active: bool(form, "active") }, id)));
}

export async function addLinkAction(productId: string, form: FormData) {
  await run(`/products/${productId}`, async (u) => void (await products.addLink(u, productId, { url: s(form, "url"), programId: s(form, "programId"), expiresAt: s(form, "expiresAt") })));
}

export async function removeLinkAction(productId: string, linkId: string) {
  await run(`/products/${productId}`, async (u) => void (await products.removeLink(u, linkId)));
}

export async function addClaimAction(productId: string, form: FormData) {
  await run(`/products/${productId}`, async (u) => void (await products.addClaim(u, productId, { text: s(form, "text"), sourceUrl: s(form, "sourceUrl"), sourceNote: s(form, "sourceNote") })));
}

export async function verifyClaimAction(productId: string, claimId: string) {
  await run(`/products/${productId}`, async (u) => void (await products.verifyClaim(u, claimId)));
}

export async function removeClaimAction(productId: string, claimId: string) {
  await run(`/products/${productId}`, async (u) => void (await products.removeClaim(u, claimId)));
}

export async function saveProgramAction(id: string | null, form: FormData) {
  await run("/rules", async (u) =>
    void (await products.saveProgram(u, { name: s(form, "name"), network: s(form, "network"), terms: s(form, "terms"), promotionRestrictions: s(form, "promotionRestrictions"), termsSourceUrl: s(form, "termsSourceUrl"), active: id ? bool(form, "active") : true }, id ?? undefined)),
  );
}

export async function checkLinksAction() {
  await run("/products", async () => {
    const r = await checkLinks();
    return `${r.length} pautan disemak, ${r.filter((x) => x.status !== "OK").length} bermasalah.`;
  });
}

// ---------- Kandungan ----------
export async function createContentAction(form: FormData) {
  const u = await requireUser();
  let id = "";
  let err = "";
  try {
    const c = await wf.createContent(u, {
      title: s(form, "title"), productId: s(form, "productId"), platform: s(form, "platform"), country: s(form, "country") || "MY",
      language: s(form, "language") || "ms", contentType: s(form, "contentType") || "POST", body: s(form, "body"), aiGenerated: bool(form, "aiGenerated"),
    });
    id = c.id;
  } catch (e) {
    err = message(e);
  }
  if (err) redirect("/content/new?error=" + encodeURIComponent(err));
  redirect(`/content/${id}?ok=` + encodeURIComponent("Draf dicipta."));
}

export async function editContentAction(id: string, form: FormData) {
  await run(`/content/${id}`, async (u) => {
    await wf.editContent(u, id, s(form, "body"), s(form, "title") || undefined);
    return "Versi baharu disimpan sebagai draf. Semakan perlu dijalankan semula.";
  });
}

export async function runChecksAction(id: string) {
  await run(`/content/${id}`, async (u) => {
    const r = await wf.runChecks(id, { id: u.id, name: u.name });
    return `Semakan automatik: ${r.result}.`;
  });
}

export async function submitAction(id: string) {
  await run(`/content/${id}`, async (u) => {
    const r = await wf.submitForReview(u, id);
    if (r.status === "CHANGES_REQUESTED") throw new WorkflowError("Semakan automatik GAGAL. Kandungan disekat dan dikembalikan untuk pembetulan.");
    return "Dihantar untuk semakan.";
  });
}

export async function reviewAction(id: string, form: FormData) {
  await run(`/content/${id}`, async (u) => {
    const decision = s(form, "decision") === "REJECT" ? "REJECT" : "APPROVE";
    const r = await wf.reviewContent(u, id, decision, s(form, "comment"));
    return r.status === "IN_REVIEW" && "needed" in r ? `Keputusan direkod. Kelulusan ${r.approvals}/${r.needed}.` : "Keputusan direkod.";
  });
}

export async function ownerApproveAction(id: string) {
  await run(`/content/${id}`, async (u) => void (await wf.ownerApprove(u, id)));
}

export async function scheduleAction(id: string, form: FormData) {
  await run(`/content/${id}`, async (u) => {
    const local = s(form, "scheduledAt"); // YYYY-MM-DDTHH:mm dalam zon waktu tetapan
    const settings = await wf.getSettings();
    const at = zonedToUtc(local, settings.timezone);
    await wf.scheduleContent(u, id, at);
    return "Dijadualkan (penerbitan olok-olok dalam MVP).";
  });
}

export async function cancelAction(id: string, form: FormData) {
  await run(`/content/${id}`, async (u) => void (await wf.cancelContent(u, id, s(form, "reason") || "Tiada sebab diberi")));
}

export async function pauseAllAction() {
  await run("/", async (u) => {
    const n = await wf.setPublishingPaused(u, true);
    return `Semua penerbitan dihentikan. ${n} jadual ditahan.`;
  });
}

export async function resumeAllAction() {
  await run("/settings", async (u) => {
    const n = await wf.setPublishingPaused(u, false);
    return `Penerbitan disambung semula. ${n} jadual diaktifkan semula.`;
  });
}

// ---------- Peraturan ----------
function ruleInput(f: FormData) {
  return {
    name: s(f, "name"), description: s(f, "description"), country: s(f, "country") || "*", platform: s(f, "platform") || "*",
    programId: s(f, "programId") || "*", contentType: s(f, "contentType") || "*", checkType: s(f, "checkType") as never,
    config: s(f, "config") || "{}", severity: s(f, "severity") as never, onTrigger: s(f, "onTrigger") as never,
    enabled: bool(f, "enabled"), sourceUrl: s(f, "sourceUrl") || null, sourceNote: s(f, "sourceNote"), reviewedAt: s(f, "reviewedAt") || null,
  };
}

export async function createRuleAction(form: FormData) {
  await run("/rules", async (u) => void (await createRule(u, { key: s(form, "key"), ...ruleInput(form) })));
}

export async function updateRuleAction(key: string, form: FormData) {
  await run(`/rules/${key}`, async (u) => {
    const r = await updateRule(u, key, ruleInput(form));
    return `Versi ${r.version} disimpan.`;
  });
}

// ---------- Pasukan & tetapan ----------
export async function addMemberAction(form: FormData) {
  await run("/team", async (u) => void (await admin.addMember(u, { email: s(form, "email"), name: s(form, "name"), roles: form.getAll("roles").map(String), password: s(form, "password") })));
}

export async function updateMemberAction(id: string, form: FormData) {
  await run("/team", async (u) => void (await admin.updateMember(u, id, form.getAll("roles").map(String), bool(form, "active"))));
}

export async function updateSettingsAction(form: FormData) {
  await run("/settings", async (u) =>
    void (await admin.updateSettings(u, {
      approvalMode: s(form, "approvalMode"), highRiskReviewers: s(form, "highRiskReviewers"), timezone: s(form, "timezone"),
      maxPostsPerDayPerPlatform: s(form, "maxPostsPerDayPerPlatform"), minMinutesBetweenPosts: s(form, "minMinutesBetweenPosts"),
      reportRecipients: s(form, "reportRecipients"), reportMethod: s(form, "reportMethod"),
    })),
  );
}

export async function saveIntegrationAction(kind: string, form: FormData) {
  await run("/settings", async (u) => {
    await admin.saveIntegrationSecret(u, kind, s(form, "secret"));
    return "Kelayakan disimpan secara disulitkan. Status: dikonfigurasi (belum disahkan). Tiada sambungan dibuat.";
  });
}

export async function clearIntegrationAction(kind: string) {
  await run("/settings", async (u) => void (await admin.clearIntegration(u, kind)));
}

export async function importMetricsAction(form: FormData) {
  await run("/reports", async (u) => {
    const rows = admin.parseMetricCsv(s(form, "csv"));
    const n = await admin.importMetrics(u, { rows, dataKind: s(form, "dataKind") || "ACTUAL", source: s(form, "source") });
    return `${n} baris metrik diimport.`;
  });
}

export async function generateReportAction() {
  await run("/reports", async (u) => {
    if (!u.roles.includes("ADMIN")) throw new PermissionError();
    await generateReport();
    return "Laporan dijana.";
  });
}

export async function resolveAlertAction(id: string) {
  await run("/", async (u) => {
    if (!u.roles.includes("ADMIN") && !u.roles.includes("PUBLISHER")) throw new PermissionError();
    await prisma.alert.update({ where: { id }, data: { resolved: true } });
    await audit({ id: u.id, name: u.name }, "alert.resolve", "Alert", id, {});
  });
}

/** Tukar "YYYY-MM-DDTHH:mm" dalam zon waktu tz kepada Date UTC. */
function zonedToUtc(local: string, tz: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) throw new WorkflowError("Format masa tidak sah.");
  const [, y, mo, d, h, mi] = m.map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asTz = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess - (asTz - guess));
}
