import { requirePagePermission } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { verifyAuditChain } from "@/lib/audit";
import { Badge, fmtDate, str, type SP } from "@/components/ui";

export default async function AuditPage({ searchParams }: { searchParams: SP }) {
  await requirePagePermission("viewAudit");
  const sp = await searchParams;
  const q = str(sp.q);
  const where = q ? { OR: [{ action: { contains: q } }, { actorName: { contains: q } }, { entity: { contains: q } }, { entityId: { contains: q } }, { details: { contains: q } }] } : {};
  const rows = await prisma.auditLog.findMany({ where, orderBy: { id: "desc" }, take: 300 });
  const chain = await verifyAuditChain();
  return (
    <>
      <h1>Audit log</h1>
      <p className="note">Audit log hanya boleh ditambah. Tiada fungsi sunting atau padam dalam aplikasi. Setiap baris dirantai dengan hash baris sebelumnya.</p>
      <div className="card row">
        <span>Integriti rantaian: {chain.ok ? <Badge v="ok">Utuh ({chain.count} rekod)</Badge> : <Badge v="FAIL">ROSAK pada rekod #{chain.brokenAt}</Badge>}</span>
        <form method="get" className="row"><input name="q" defaultValue={q} placeholder="Cari tindakan, pengguna, entiti..." /><button type="submit">Cari</button></form>
        <a className="btn secondary" href={`/api/export/audit${q ? `?q=${encodeURIComponent(q)}` : ""}`}>Eksport CSV</a>
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>#</th><th>Masa</th><th>Pengguna</th><th>Tindakan</th><th>Entiti</th><th>Butiran</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td>{r.id}</td><td>{fmtDate(r.at)}</td><td>{r.actorName}</td><td className="mono">{r.action}</td><td className="mono">{r.entity} {r.entityId ?? ""}</td><td className="mono">{r.details}</td></tr>
          ))}</tbody>
        </table>
        {rows.length === 300 && <p className="note">Menunjukkan 300 rekod terkini. Gunakan carian atau eksport untuk semua.</p>}
      </div>
    </>
  );
}
