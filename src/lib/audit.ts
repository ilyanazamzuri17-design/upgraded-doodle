import { createHash } from "node:crypto";
import { prisma, type Tx } from "./db";
import { redact } from "./crypto";

export type Actor = { id: string | null; name: string };
export const SYSTEM_ACTOR: Actor = { id: null, name: "Sistem" };

const GENESIS = "GENESIS";

function computeHash(prevHash: string, at: string, actorId: string | null, action: string, entity: string, entityId: string | null, details: string) {
  return createHash("sha256")
    .update([prevHash, at, actorId ?? "", action, entity, entityId ?? "", details].join("|"))
    .digest("hex");
}

/**
 * Rekod satu tindakan ke audit log. Audit log hanya boleh ditambah;
 * tiada fungsi kemas kini atau padam disediakan dalam aplikasi.
 */
export async function audit(
  actor: Actor,
  action: string,
  entity: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
  tx: Tx = prisma,
) {
  const last = await tx.auditLog.findFirst({ orderBy: { id: "desc" } });
  const prevHash = last?.hash ?? GENESIS;
  const at = new Date();
  const detailStr = JSON.stringify(redact(details));
  const hash = computeHash(prevHash, at.toISOString(), actor.id, action, entity, entityId, detailStr);
  return tx.auditLog.create({
    data: { at, actorId: actor.id, actorName: actor.name, action, entity, entityId, details: detailStr, prevHash, hash },
  });
}

/** Sahkan rantaian hash. Pulangkan id baris pertama yang rosak, atau null jika utuh. */
export async function verifyAuditChain(): Promise<{ ok: boolean; brokenAt: number | null; count: number }> {
  const rows = await prisma.auditLog.findMany({ orderBy: { id: "asc" } });
  let prev = GENESIS;
  for (const r of rows) {
    const expected = computeHash(prev, r.at.toISOString(), r.actorId, r.action, r.entity, r.entityId, r.details);
    if (r.prevHash !== prev || r.hash !== expected) return { ok: false, brokenAt: r.id, count: rows.length };
    prev = r.hash;
  }
  return { ok: true, brokenAt: null, count: rows.length };
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    let s = v instanceof Date ? v.toISOString() : String(v ?? "");
    // Elak suntikan formula dalam spreadsheet
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}
