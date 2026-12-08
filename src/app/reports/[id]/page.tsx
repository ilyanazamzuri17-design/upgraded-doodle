import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import type { buildReport } from "@/lib/report";
import { Badge, Num } from "@/components/ui";

type R = Awaited<ReturnType<typeof buildReport>>;

export default async function ReportView({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const rec = await prisma.report.findUnique({ where: { id } });
  if (!rec) notFound();
  const r = JSON.parse(rec.data) as R;
  return (
    <>
      <p><Link href="/reports">← Semua laporan</Link></p>
      <h1>Laporan {r.periodStart.slice(0, 10)} – {r.periodEnd.slice(0, 10)}</h1>
      <div className="card"><h2 style={{ marginTop: 0 }}>Perkara yang memerlukan tindakan anda</h2>
        {r.actionsForOwner.length ? <ul>{r.actionsForOwner.map((a) => <li key={a}>{a}</li>)}</ul> : <p className="note">Tiada.</p>}</div>
      <div className="card"><h2 style={{ marginTop: 0 }}>Kandungan diterbitkan ({r.published.length})</h2>
        <table><tbody>{r.published.map((p, i) => <tr key={i}><td>{p.title}</td><td>{p.platform}</td><td>{p.at?.slice(0, 16)}</td><td className="mono">{p.postUrl}</td><td>{p.channel === "MOCK" ? <Badge v="sample">Olok-olok</Badge> : p.channel}</td></tr>)}</tbody></table>
        <p>Status semasa: {Object.entries(r.statusCounts).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>
        <p>Keputusan semakan dalam tempoh: {r.reviewsInPeriod.approve} lulus, {r.reviewsInPeriod.reject} ditolak.</p></div>
      <div className="card"><h2 style={{ marginTop: 0 }}>Prestasi (data sebenar sahaja)</h2>
        <p>Klik: <Num v={r.performance.totals.clicks} /> · Jualan: <Num v={r.performance.totals.sales} /> · Komisen: <Num v={r.performance.totals.commissionCents} money /></p>
        <p className="note">{r.performance.note}</p>
        {r.performance.top.length > 0 && <><h3>Kandungan paling berkesan</h3><ol>{r.performance.top.map((t) => <li key={t.contentId}>{t.title}: klik <Num v={t.clicks} />, jualan <Num v={t.sales} /></li>)}</ol></>}</div>
      <div className="card"><h2 style={{ marginTop: 0 }}>Isu pematuhan terbuka ({r.openIssues.length})</h2>
        <ul>{r.openIssues.map((o, i) => <li key={i}><Badge v={o.label} /> {o.content}: {o.rule}. {o.reason}</li>)}</ul>
        <h3>Amaran terbuka</h3><ul>{r.openAlerts.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
      <div className="card"><h2 style={{ marginTop: 0 }}>Cadangan eksperimen</h2><ul>{r.suggestions.map((s) => <li key={s}>{s}</li>)}</ul>
        <p className="note">Penghantaran: {r.delivery}</p></div>
    </>
  );
}
