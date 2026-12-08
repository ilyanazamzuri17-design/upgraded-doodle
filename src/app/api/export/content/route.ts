import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit, toCsv } from "@/lib/audit";
import { currentUser } from "@/lib/auth-server";

// Eksport kandungan untuk penerbitan MANUAL. Hanya kandungan yang dibenarkan diterbitkan (Diluluskan/Dijadualkan).
export async function GET() {
  const user = await currentUser();
  if (!user) return new NextResponse("Tiada kebenaran", { status: 401 });
  const items = await prisma.contentItem.findMany({ where: { status: { in: ["APPROVED", "SCHEDULED"] } }, include: { product: true, publishJob: true } });
  const rows = items.map((c) => ({ id: c.id, title: c.title, platform: c.platform, language: c.language, product: c.product.name, status: c.status, scheduledAt: c.publishJob?.scheduledAt ?? "", body: c.body, sample: c.isSample ? "DATA CONTOH" : "" }));
  await audit({ id: user.id, name: user.name }, "content.export", "ContentItem", null, { rows: rows.length });
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="kandungan-diluluskan.csv"` } });
}
