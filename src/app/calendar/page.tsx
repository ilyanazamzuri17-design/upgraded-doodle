import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { getSettings, dayKey } from "@/lib/workflow";
import { PLATFORM_LABELS } from "@/lib/constants";
import { Badge, fmtDate } from "@/components/ui";

export default async function CalendarPage() {
  await requireUser();
  const s = await getSettings();
  const jobs = await prisma.publishJob.findMany({ include: { content: true }, orderBy: { scheduledAt: "asc" } });
  const byDay = new Map<string, typeof jobs>();
  for (const j of jobs) byDay.set(dayKey(j.scheduledAt, s.timezone), [...(byDay.get(dayKey(j.scheduledAt, s.timezone)) ?? []), j]);
  return (
    <>
      <h1>Kalendar kandungan</h1>
      <div className="card row">
        <span className="note">Zon waktu: {s.timezone}. Integrasi rasmi belum disambung, jadi gunakan eksport untuk penerbitan manual.</span>
        <a className="btn secondary" href="/api/export/calendar">Eksport kalendar (.ics)</a>
        <a className="btn secondary" href="/api/export/content">Eksport kandungan diluluskan (CSV)</a>
      </div>
      {[...byDay.entries()].map(([day, list]) => (
        <div className="card" key={day}>
          <h2 style={{ marginTop: 0 }}>{day}</h2>
          <table><tbody>{list.map((j) => (
            <tr key={j.id}><td>{fmtDate(j.scheduledAt, s.timezone)}</td><td><Link href={`/content/${j.contentId}`}>{j.content.title}</Link></td>
              <td>{PLATFORM_LABELS[j.content.platform as keyof typeof PLATFORM_LABELS] ?? j.content.platform}</td><td><Badge v={j.status} /></td>
              <td className="mono">{j.error ?? j.postUrl ?? ""}</td></tr>
          ))}</tbody></table>
        </div>
      ))}
      {byDay.size === 0 && <p className="note">Tiada jadual.</p>}
    </>
  );
}
