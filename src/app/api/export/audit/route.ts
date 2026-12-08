import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { audit, toCsv } from "@/lib/audit";
import { currentUser } from "@/lib/auth-server";
import { can } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !can(user, "viewAudit")) return new NextResponse("Tiada kebenaran", { status: 403 });
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const where = q ? { OR: [{ action: { contains: q } }, { actorName: { contains: q } }, { entity: { contains: q } }, { entityId: { contains: q } }, { details: { contains: q } }] } : {};
  const rows = await prisma.auditLog.findMany({ where, orderBy: { id: "asc" } });
  await audit({ id: user.id, name: user.name }, "audit.export", "AuditLog", null, { q, rows: rows.length });
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audit-log.csv"` } });
}
