/**
 * Pengurusan pautan affiliate.
 * - URL disimpan tepat seperti dimasukkan (parameter tracking tidak diubah).
 * - Semakan pautan hanya membuat permintaan HEAD/GET untuk mengesan pautan rosak.
 *   Ia tidak mengklik bagi pihak pengguna sebenar dan tidak menjana klik palsu.
 */
import { prisma } from "./db";
import { audit, SYSTEM_ACTOR } from "./audit";

export function validateAffiliateUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const url = raw.trim();
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, error: "URL tidak sah." };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "URL mesti bermula dengan http:// atau https://" };
  return { ok: true, url };
}

/** Pastikan dua URL mempunyai parameter query yang sama (untuk ujian pengekalan tracking). */
export function sameTrackingParams(a: string, b: string): boolean {
  const pa = new URL(a).searchParams;
  const pb = new URL(b).searchParams;
  const ka = [...pa.keys()].sort();
  const kb = [...pb.keys()].sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && pa.getAll(k).join() === pb.getAll(k).join());
}

export type Fetcher = (url: string) => Promise<{ status: number }>;

const defaultFetcher: Fetcher = async (url) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    let r = await fetch(url, { method: "HEAD", redirect: "follow", signal: ctrl.signal, headers: { "user-agent": "affiliate-review-hub-linkcheck/0.1" } });
    if (r.status === 405 || r.status === 403) r = await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal, headers: { "user-agent": "affiliate-review-hub-linkcheck/0.1" } });
    return { status: r.status };
  } finally {
    clearTimeout(t);
  }
};

async function raiseAlert(kind: string, message: string, refType: string, refId: string) {
  const existing = await prisma.alert.findFirst({ where: { kind, refId, resolved: false } });
  if (!existing) await prisma.alert.create({ data: { kind, message, refType, refId } });
}

/** Semak semua pautan: luput (tarikh), program tidak aktif, dan pautan rosak (HTTP). */
export async function checkLinks(opts: { fetcher?: Fetcher; now?: Date; network?: boolean } = {}) {
  const now = opts.now ?? new Date();
  const fetcher = opts.fetcher ?? defaultFetcher;
  const links = await prisma.affiliateLink.findMany({ include: { product: true, program: true } });
  const results: { id: string; status: string; note: string }[] = [];

  for (const l of links) {
    let status = "OK";
    let note = "";
    if (l.expiresAt && l.expiresAt <= now) {
      status = "EXPIRED";
      note = `Pautan luput pada ${l.expiresAt.toISOString().slice(0, 10)}.`;
      await raiseAlert("LINK_EXPIRED", `Pautan untuk "${l.product.name}" telah luput.`, "AffiliateLink", l.id);
    } else if (l.program && !l.program.active) {
      status = "BROKEN";
      note = `Program ${l.program.name} tidak aktif.`;
      await raiseAlert("PROGRAM_INACTIVE", `Program ${l.program.name} untuk "${l.product.name}" tidak lagi aktif.`, "AffiliateLink", l.id);
    } else if (!l.product.active) {
      status = "BROKEN";
      note = "Produk tidak aktif.";
      await raiseAlert("PROGRAM_INACTIVE", `Produk "${l.product.name}" tidak lagi aktif.`, "AffiliateLink", l.id);
    } else if (opts.network !== false) {
      try {
        const r = await fetcher(l.url);
        if (r.status >= 400) {
          status = "BROKEN";
          note = `HTTP ${r.status}`;
          await raiseAlert("LINK_BROKEN", `Pautan untuk "${l.product.name}" mungkin rosak (HTTP ${r.status}).`, "AffiliateLink", l.id);
        } else note = `HTTP ${r.status}`;
      } catch (e) {
        status = "BROKEN";
        note = `Tidak dapat dihubungi: ${(e as Error).message}`;
        await raiseAlert("LINK_BROKEN", `Pautan untuk "${l.product.name}" tidak dapat dihubungi.`, "AffiliateLink", l.id);
      }
    } else {
      note = "Semakan rangkaian dilangkau.";
    }
    await prisma.affiliateLink.update({ where: { id: l.id }, data: { status, lastCheckedAt: now, lastCheckNote: note } });
    results.push({ id: l.id, status, note });
  }
  await audit(SYSTEM_ACTOR, "links.check", "AffiliateLink", null, { checked: links.length, problems: results.filter((r) => r.status !== "OK").length });
  return results;
}

/** Amaran kandungan tertangguh dalam semakan lebih lama daripada had jam. */
export async function flagStalledContent(hours = 48, now = new Date()) {
  const cutoff = new Date(now.getTime() - hours * 3600_000);
  const stalled = await prisma.contentItem.findMany({ where: { status: { in: ["IN_REVIEW", "AWAITING_OWNER"] }, submittedAt: { lte: cutoff } } });
  for (const c of stalled) await raiseAlert("CONTENT_STALLED", `"${c.title}" menunggu lebih ${hours} jam.`, "ContentItem", c.id);
  return stalled.length;
}
