import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth-server";
import { toIcs } from "@/lib/publisher";

export async function GET() {
  const user = await currentUser();
  if (!user) return new NextResponse("Tiada kebenaran", { status: 401 });
  const jobs = await prisma.publishJob.findMany({ where: { status: { in: ["SCHEDULED", "HELD", "PUBLISHED"] } }, include: { content: true } });
  const ics = toIcs(jobs.map((j) => ({ uid: j.id, title: `[${j.content.platform}] ${j.content.title}`, start: j.scheduledAt, description: j.content.body })));
  await audit({ id: user.id, name: user.name }, "calendar.export", "PublishJob", null, { events: jobs.length });
  return new NextResponse(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="kalendar-kandungan.ics"` } });
}
