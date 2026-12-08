import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { currentUser } from "@/lib/auth-server";

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return new NextResponse("Tiada kebenaran", { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const r = await prisma.report.findUnique({ where: { id } });
  if (!r) return new NextResponse("Tidak ditemui", { status: 404 });
  return new NextResponse(r.data, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="laporan-${r.periodEnd.toISOString().slice(0, 10)}.json"` } });
}
