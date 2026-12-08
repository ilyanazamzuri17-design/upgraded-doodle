import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { getDashboard } from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { CONTENT_STATUSES, PLATFORMS, PLATFORM_LABELS, STATUS_LABELS, SEVERITY_LABELS, DATA_KIND_LABELS } from "@/lib/constants";
import { Badge, Flash, Num, SampleBadge, fmtDate, str, type SP } from "@/components/ui";
import { pauseAllAction, resolveAlertAction } from "./actions";

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const filters = {
    from: str(sp.from) ? new Date(str(sp.from)) : undefined,
    to: str(sp.to) ? new Date(str(sp.to) + "T23:59:59") : undefined,
    productId: str(sp.productId) || undefined,
    platform: str(sp.platform) || undefined,
    status: str(sp.status) || undefined,
    reviewerId: str(sp.reviewerId) || undefined,
  };
  const d = await getDashboard(filters);
  const products = await prisma.product.findMany({ orderBy: { name: "asc" } });
  const reviewers = await prisma.user.findMany({ where: { roles: { contains: "REVIEWER" } } });
  const maxCount = Math.max(1, ...Object.values(d.statusCounts));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Dashboard pemantauan {d.hasSampleData && <SampleBadge show />}</h1>
        {can(user, "pausePublishing") && !d.publishingPaused && (
          <form action={pauseAllAction}>
            <button className="danger" type="submit">Hentikan semua penerbitan</button>
          </form>
        )}
      </div>
      <Flash sp={sp} />

      <form className="card row" method="get">
        <label>Dari<input type="date" name="from" defaultValue={str(sp.from)} /></label>
        <label>Hingga<input type="date" name="to" defaultValue={str(sp.to)} /></label>
        <label>Produk<select name="productId" defaultValue={str(sp.productId)}><option value="">Semua</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Platform<select name="platform" defaultValue={str(sp.platform)}><option value="">Semua</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={str(sp.status)}><option value="">Semua</option>{CONTENT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select></label>
        <label>Reviewer<select name="reviewerId" defaultValue={str(sp.reviewerId)}><option value="">Semua</option>{reviewers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <button type="submit">Tapis</button>
        <Link className="btn secondary" href="/">Set semula</Link>
      </form>

      <h2>Status kandungan</h2>
      <div className="grid">
        {CONTENT_STATUSES.map((s) => (
          <Link key={s} href={`/content?status=${s}`} className="stat" style={{ textDecoration: "none", color: "inherit" }}>
            <div className="n">{d.statusCounts[s]}</div>
            <div className="l">{STATUS_LABELS[s]}</div>
            <div className="bar" style={{ width: `${(d.statusCounts[s] / maxCount) * 100}%`, opacity: 0.5 }} />
          </Link>
        ))}
        <div className="stat"><div className="n">{d.rejectedCount}</div><div className="l">Keputusan "ditolak" oleh reviewer</div></div>
      </div>

      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Isu pematuhan (semakan terakhir)</h2>
          <table>
            <thead><tr><th>Risiko</th><th>Terbuka</th><th>Selesai</th></tr></thead>
            <tbody>
              {(["HIGH", "MEDIUM", "LOW"] as const).map((sev) => (
                <tr key={sev}><td><Badge v={sev}>{SEVERITY_LABELS[sev]}</Badge></td><td>{d.issues[sev]?.open ?? 0}</td><td>{d.issues[sev]?.resolved ?? 0}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="note">Semakan automatik tidak menjamin pematuhan undang-undang.</p>
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0 }}>Amaran</h2>
          {d.alerts.length === 0 ? <p className="note">Tiada amaran terbuka.</p> : (
            <ul>
              {d.alerts.map((a) => (
                <li key={a.id}>
                  <Badge v={a.kind.includes("FAIL") || a.kind.includes("BROKEN") || a.kind.includes("EXPIRED") ? "FAIL" : "NEEDS_REVIEW"}>{a.kind}</Badge> {a.message}{" "}
                  <span className="note">{fmtDate(a.createdAt)}</span>
                  {(can(user, "manageSettings") || can(user, "scheduleContent")) && (
                    <form action={resolveAlertAction.bind(null, a.id)} className="inline"> <button className="secondary" type="submit">Tandakan selesai</button></form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Aktiviti pasukan (14 hari / tempoh tapisan)</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Ahli</th><th>Tindakan</th><th>Semakan</th><th>Purata masa semakan</th></tr></thead>
            <tbody>{d.activity.map((a) => <tr key={a.id}><td>{a.name}</td><td>{a.actions}</td><td>{a.reviews}</td><td>{a.avgReviewHours === null ? "-" : `${a.avgReviewHours.toFixed(1)} jam`}</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Masa menunggu semakan</h2>
          {d.waiting.length === 0 ? <p className="note">Tiada kandungan menunggu.</p> : (
            <table><tbody>{d.waiting.map((w) => <tr key={w.id}><td><Link href={`/content/${w.id}`}>{w.title}</Link></td><td><Badge v={w.status} /></td><td>{w.hours.toFixed(1)} jam</td></tr>)}</tbody></table>
          )}
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Prestasi affiliate</h2>
        <p className="note">Hanya data daripada API atau laporan yang dibenarkan dikira sebagai data sebenar. Klik tidak dianggap jualan. Jika tiada data, dipaparkan "data tidak tersedia".</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Jenis data</th><th>Klik</th><th>Jualan</th><th>Komisen</th></tr></thead>
          <tbody>
            {(["ACTUAL", "ESTIMATE", "SAMPLE"] as const).map((k) => (
              <tr key={k}>
                <td>{k === "SAMPLE" ? <SampleBadge show /> : <Badge v={k === "ACTUAL" ? "ok" : "MEDIUM"}>{DATA_KIND_LABELS[k]}</Badge>}</td>
                <td><Num v={d.metrics[k].clicks} /></td><td><Num v={d.metrics[k].sales} /></td><td><Num v={d.metrics[k].commissionCents} money /></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className="grid2">
          {([["Mengikut produk", d.performance.byProduct], ["Mengikut saluran", d.performance.byPlatform], ["Mengikut kandungan", d.performance.byContent]] as const).map(([title, rows]) => (
            <div key={title}>
              <h3>{title} (data sebenar)</h3>
              {rows.length === 0 ? <p className="note">data tidak tersedia</p> : (
                <table><thead><tr><th></th><th>Klik</th><th>Jualan</th><th>Komisen</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.key}><td>{r.label}</td><td><Num v={r.clicks} /></td><td><Num v={r.sales} /></td><td><Num v={r.commissionCents} money /></td></tr>)}</tbody></table>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Kalendar kandungan</h2>
        {d.calendar.length === 0 ? <p className="note">Tiada kandungan dijadualkan.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Masa</th><th>Kandungan</th><th>Platform</th><th>Status</th><th>Saluran</th><th>Pautan post / ralat</th></tr></thead>
            <tbody>{d.calendar.map((c) => (
              <tr key={c.id}><td>{fmtDate(c.at)}</td><td><Link href={`/content/${c.id}`}>{c.title}</Link></td><td>{PLATFORM_LABELS[c.platform as keyof typeof PLATFORM_LABELS] ?? c.platform}</td>
                <td><Badge v={c.jobStatus} /></td><td>{c.channel === "MOCK" ? "Olok-olok" : c.channel}</td><td className="mono">{c.error ?? c.postUrl ?? "-"}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        <p><Link href="/calendar">Lihat kalendar penuh dan eksport</Link></p>
      </div>
    </>
  );
}
