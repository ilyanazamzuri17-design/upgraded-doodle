import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getSettings } from "@/lib/workflow";
import { currentPeriod } from "@/lib/report";
import { Flash, fmtDate, type SP } from "@/components/ui";
import { generateReportAction, importMetricsAction } from "../actions";

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const s = await getSettings();
  const reports = await prisma.report.findMany({ orderBy: { periodEnd: "desc" } });
  const period = currentPeriod(s.reportAnchorDate);
  return (
    <>
      <h1>Laporan dua mingguan</h1>
      <Flash sp={sp} />
      <div className="card">
        <p>Laporan dijana setiap 14 hari oleh worker (<code>npm run worker</code>). Tempoh terakhir yang lengkap: {fmtDate(period.start, s.timezone)} – {fmtDate(period.end, s.timezone)}.</p>
        <p className="note">Kaedah: {s.reportMethod === "EMAIL" ? "E-mel (tidak dihantar sehingga integrasi e-mel disahkan)" : "Dalam aplikasi"} · Penerima: {s.reportRecipients || "belum ditetapkan"}</p>
        {can(user, "manageSettings") && <form action={generateReportAction}><button type="submit">Jana laporan tempoh terakhir sekarang</button></form>}
      </div>
      <div className="card">
        <table><thead><tr><th>Tempoh</th><th>Dijana</th><th></th></tr></thead>
          <tbody>{reports.map((r) => <tr key={r.id}><td><Link href={`/reports/${r.id}`}>{fmtDate(r.periodStart, s.timezone)} – {fmtDate(r.periodEnd, s.timezone)}</Link></td><td>{fmtDate(r.createdAt, s.timezone)}</td><td><a href={`/api/export/report?id=${r.id}`}>JSON</a></td></tr>)}</tbody></table>
        {reports.length === 0 && <p className="note">Belum ada laporan.</p>}
      </div>
      {can(user, "manageSettings") && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Import data prestasi daripada laporan rasmi</h2>
          <p className="note">Tampal CSV daripada laporan rasmi Shopee/TikTok Affiliate selepas ditukar kepada lajur: <code>date,productId,contentId,platform,clicks,sales,commission</code>. Lajur kosong kekal &quot;data tidak tersedia&quot; (bukan 0). Komisen dalam RM.</p>
          <form action={importMetricsAction} className="stack">
            <label>Sumber data (wajib)<input name="source" required placeholder="cth: Laporan Shopee Affiliate 1–14 Dis 2026" /></label>
            <label>Jenis data<select name="dataKind"><option value="ACTUAL">Data sebenar (laporan/API rasmi)</option><option value="ESTIMATE">Anggaran</option></select></label>
            <label>CSV<textarea name="csv" rows={6} className="mono" placeholder={"date,productId,contentId,platform,clicks,sales,commission\n2026-12-08,<id produk>,,THREADS,42,,"} /></label>
            <button type="submit">Import</button>
          </form>
        </div>
      )}
    </>
  );
}
