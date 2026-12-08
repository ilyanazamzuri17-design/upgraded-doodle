import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { AUTO_CHECK_DISCLAIMER, PLATFORM_LABELS, SEVERITY_LABELS } from "@/lib/constants";
import { publishBlockers, requiredApprovals, getSettings } from "@/lib/workflow";
import { Badge, Flash, SampleBadge, fmtDate, type SP } from "@/components/ui";
import {
  editContentAction, runChecksAction, submitAction, reviewAction, ownerApproveAction, scheduleAction, cancelAction,
} from "../../actions";

export default async function ContentDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const c = await prisma.contentItem.findUnique({
    where: { id },
    include: {
      product: true, author: true, ownerApprovedBy: true, publishJob: true,
      versions: { orderBy: { version: "desc" } },
      checkRuns: { orderBy: { createdAt: "desc" }, include: { findings: true } },
      reviews: { orderBy: { createdAt: "desc" }, include: { reviewer: true } },
    },
  });
  if (!c) notFound();
  const settings = await getSettings();
  const latest = c.checkRuns.find((r) => r.contentVersion === c.version);
  const blockers = await publishBlockers(c.id);
  const needed = await requiredApprovals(c.riskLevel);
  const currentApprovals = c.reviews.filter((r) => r.contentVersion === c.version && r.decision === "APPROVE").length;
  const editable = ["DRAFT", "CHANGES_REQUESTED", "IN_REVIEW", "APPROVED", "AWAITING_OWNER"].includes(c.status);
  const tz = settings.timezone;

  return (
    <>
      <p><Link href="/content">← Semua kandungan</Link></p>
      <h1>{c.title} <SampleBadge show={c.isSample} /></h1>
      <Flash sp={sp} />
      <div className="card row">
        <span>Status: <Badge v={c.status} /></span>
        <span>Risiko: <Badge v={c.riskLevel}>{SEVERITY_LABELS[c.riskLevel as "LOW"]}</Badge></span>
        <span>Platform: {PLATFORM_LABELS[c.platform as keyof typeof PLATFORM_LABELS] ?? c.platform}</span>
        <span>Bahasa: {c.language}</span>
        <span>Produk: <Link href={`/products/${c.productId}`}>{c.product.name}</Link></span>
        <span>Versi: {c.version}</span>
        <span>Pengarang: {c.author.name}</span>
        {c.aiGenerated && <Badge v="MEDIUM">Draf jana sistem – mesti disemak</Badge>}
      </div>

      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Kandungan</h2>
          {editable && can(user, "editContent") ? (
            <form action={editContentAction.bind(null, c.id)} className="stack">
              <label>Tajuk<input name="title" defaultValue={c.title} /></label>
              <label>Teks<textarea name="body" defaultValue={c.body} rows={10} /></label>
              <span className="note">Menyimpan suntingan mencipta versi baharu dan mengembalikan status kepada Draf. Kelulusan lama tidak terpakai.</span>
              <button type="submit">Simpan versi baharu</button>
            </form>
          ) : <pre className="body">{c.body}</pre>}
          <p className="note">{[...c.body].length} aksara · {Buffer.byteLength(c.body, "utf8")} bait UTF-8</p>
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0 }}>Tindakan</h2>
          <div className="stack" style={{ display: "grid", gap: 10 }}>
            {can(user, "editContent") && editable && (
              <form action={runChecksAction.bind(null, c.id)}><button className="secondary" type="submit">Jalankan semakan automatik</button></form>
            )}
            {can(user, "editContent") && ["DRAFT", "CHANGES_REQUESTED"].includes(c.status) && (
              <form action={submitAction.bind(null, c.id)}><button type="submit">Hantar untuk semakan</button></form>
            )}

            {c.status === "IN_REVIEW" && can(user, "reviewContent") && c.authorId !== user.id && (
              <form action={reviewAction.bind(null, c.id)} className="stack card">
                <strong>Keputusan semakan (versi {c.version})</strong>
                <span className="note">Kelulusan diperlukan: {needed} ({c.riskLevel === "HIGH" ? "risiko tinggi" : "biasa"}). Ada: {currentApprovals}.</span>
                <label>Komen (wajib)<textarea name="comment" required rows={3} /></label>
                <div className="row">
                  <button type="submit" name="decision" value="APPROVE">Lulus</button>
                  <button type="submit" name="decision" value="REJECT" className="danger">Tolak dan minta pembetulan</button>
                </div>
              </form>
            )}
            {c.status === "IN_REVIEW" && c.authorId === user.id && can(user, "reviewContent") && <p className="note">Anda pengarang kandungan ini, jadi tidak boleh menyemaknya.</p>}

            {c.status === "AWAITING_OWNER" && user.isOwner && (
              <form action={ownerApproveAction.bind(null, c.id)}><button type="submit">Beri kelulusan akhir pemilik</button></form>
            )}
            {c.status === "AWAITING_OWNER" && !user.isOwner && <p className="note">Menunggu kelulusan akhir pemilik.</p>}

            {c.status === "APPROVED" && can(user, "scheduleContent") && (
              <form action={scheduleAction.bind(null, c.id)} className="stack card">
                <strong>Jadualkan</strong>
                <label>Masa ({tz})<input type="datetime-local" name="scheduledAt" required /></label>
                <span className="note">MVP: penerbitan olok-olok sahaja. Tiada apa-apa dihantar ke Threads atau Facebook. Had: {settings.maxPostsPerDayPerPlatform} post/hari/platform, jarak {settings.minMinutesBetweenPosts} minit.</span>
                <button type="submit" disabled={blockers.length > 0}>Jadualkan</button>
              </form>
            )}

            {blockers.length > 0 && !["PUBLISHED", "CANCELLED"].includes(c.status) && (
              <div className="flash error">
                <strong>Penerbitan disekat:</strong>
                <ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            )}

            {c.publishJob && (
              <div className="card">
                <strong>Jadual</strong>
                <div>Masa: {fmtDate(c.publishJob.scheduledAt, tz)} · <Badge v={c.publishJob.status} /> · Saluran: {c.publishJob.channel === "MOCK" ? "Olok-olok" : c.publishJob.channel}</div>
                {c.publishJob.postUrl && <div className="mono">Pautan post: {c.publishJob.postUrl}</div>}
                {c.publishJob.error && <div className="flash error">{c.publishJob.error}</div>}
              </div>
            )}

            {!["PUBLISHED", "CANCELLED"].includes(c.status) && (can(user, "cancelContent") || (can(user, "editContent") && c.status !== "SCHEDULED")) && (
              <form action={cancelAction.bind(null, c.id)} className="row">
                <label style={{ flex: 1 }}>Sebab<input name="reason" /></label>
                <button type="submit" className="danger">{c.status === "SCHEDULED" ? "Tarik balik jadual" : "Batalkan"}</button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Keputusan semakan automatik {latest && <Badge v={latest.result} />}</h2>
        <p className="note">{AUTO_CHECK_DISCLAIMER}</p>
        {!latest ? <p className="note">Belum dijalankan untuk versi semasa.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Label</th><th>Peraturan (versi)</th><th>Risiko</th><th>Sebab</th><th>Petikan</th><th>Status</th></tr></thead>
            <tbody>{latest.findings.length === 0 ? <tr><td colSpan={6}>Tiada isu dikesan oleh peraturan yang dikonfigurasi.</td></tr> : latest.findings.map((f) => (
              <tr key={f.id}>
                <td><Badge v={f.label} /></td>
                <td><Link href={`/rules/${f.ruleKey}`}>{f.ruleName}</Link> <span className="note">v{f.ruleVersion}</span></td>
                <td><Badge v={f.severity}>{SEVERITY_LABELS[f.severity as "LOW"]}</Badge></td>
                <td>{f.reason}</td>
                <td>{f.excerpt ? <span className="excerpt">{f.excerpt}</span> : "-"}</td>
                <td>{f.resolved ? <span className="note">Dinilai penyemak</span> : "Terbuka"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Rekod semakan</h2>
          {c.reviews.length === 0 ? <p className="note">Tiada lagi.</p> : (
            <table><thead><tr><th>Masa</th><th>Penyemak</th><th>Versi</th><th>Keputusan</th><th>Komen</th></tr></thead>
              <tbody>{c.reviews.map((r) => <tr key={r.id}><td>{fmtDate(r.createdAt, tz)}</td><td>{r.reviewer.name}</td><td>{r.contentVersion}</td><td><Badge v={r.decision === "APPROVE" ? "PASS" : "FAIL"}>{r.decision === "APPROVE" ? "Lulus" : "Ditolak"}</Badge></td><td>{r.comment}</td></tr>)}</tbody></table>
          )}
          {c.ownerApprovedAt && <p>Kelulusan akhir pemilik: {c.ownerApprovedBy?.name} pada {fmtDate(c.ownerApprovedAt, tz)}</p>}
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Sejarah versi</h2>
          {c.versions.map((v) => (
            <details key={v.id}><summary>Versi {v.version} · {fmtDate(v.createdAt, tz)}</summary><pre className="body">{v.body}</pre></details>
          ))}
          <h3>Semakan automatik terdahulu</h3>
          <ul>{c.checkRuns.map((r) => <li key={r.id}>v{r.contentVersion} · {fmtDate(r.createdAt, tz)} · <Badge v={r.result} /> · {r.findings.length} dapatan</li>)}</ul>
        </div>
      </div>
    </>
  );
}
