import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { CONTENT_STATUSES, PLATFORMS, PLATFORM_LABELS, STATUS_LABELS } from "@/lib/constants";
import { Badge, Flash, SampleBadge, fmtDate, str, type SP } from "@/components/ui";

export default async function ContentList({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const items = await prisma.contentItem.findMany({
    where: { ...(str(sp.status) ? { status: str(sp.status) } : {}), ...(str(sp.platform) ? { platform: str(sp.platform) } : {}) },
    include: { product: true, author: true, checkRuns: { orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: { updatedAt: "desc" },
  });
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Kandungan</h1>
        {can(user, "createContent") && <Link className="btn" href="/content/new">Draf baharu</Link>}
      </div>
      <Flash sp={sp} />
      <form className="card row" method="get">
        <label>Status<select name="status" defaultValue={str(sp.status)}><option value="">Semua</option>{CONTENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
        <label>Platform<select name="platform" defaultValue={str(sp.platform)}><option value="">Semua</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}</select></label>
        <button type="submit">Tapis</button>
      </form>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Tajuk</th><th>Produk</th><th>Platform</th><th>Status</th><th>Semakan auto</th><th>Risiko</th><th>Pengarang</th><th>Dikemas kini</th></tr></thead>
          <tbody>{items.map((c) => (
            <tr key={c.id}>
              <td><Link href={`/content/${c.id}`}>{c.title}</Link> <SampleBadge show={c.isSample} />{c.aiGenerated && <> <Badge v="MEDIUM">Draf jana sistem</Badge></>}</td>
              <td>{c.product.name}</td><td>{PLATFORM_LABELS[c.platform as keyof typeof PLATFORM_LABELS] ?? c.platform}</td>
              <td><Badge v={c.status} /></td><td>{c.checkRuns[0] ? <Badge v={c.checkRuns[0].result} /> : <span className="note">belum</span>}</td>
              <td><Badge v={c.riskLevel} /></td><td>{c.author.name}</td><td>{fmtDate(c.updatedAt)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
