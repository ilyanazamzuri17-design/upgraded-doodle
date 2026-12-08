import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PLATFORM_LABELS } from "@/lib/constants";
import { generateCaptions, generateStrategy, DISCLOSURE_NOTE } from "@/lib/strategy";
import { Badge, Flash, SampleBadge, fmtDate, type SP } from "@/components/ui";
import { ProductFields } from "../fields";
import {
  updateProductAction, addLinkAction, removeLinkAction, addClaimAction, verifyClaimAction, removeClaimAction, createContentAction,
} from "../../actions";

export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const p = await prisma.product.findUnique({ where: { id }, include: { links: { include: { program: true } }, claims: true, program: true } });
  if (!p) notFound();
  const programs = await prisma.affiliateProgram.findMany({ orderBy: { name: "asc" } });
  const manage = can(user, "manageProducts");
  const okLink = p.links.find((l) => l.status !== "BROKEN" && l.status !== "EXPIRED");
  const info = {
    name: p.name, description: p.description, targetAudience: p.targetAudience, customerProblem: p.customerProblem, languages: p.languages.split(","),
    priceCents: p.priceCents, currency: p.currency, claims: p.claims.map((c) => ({ text: c.text, sourceUrl: c.sourceUrl })),
    affiliateUrl: okLink?.url ?? null, programName: p.program?.name ?? null,
  };
  const platforms = ["THREADS", "FACEBOOK_PAGE"];
  const strategy = generateStrategy(info, platforms);

  return (
    <>
      <h1>{p.name} <SampleBadge show={p.isSample} /></h1>
      <Flash sp={sp} />
      {!p.active && <div className="flash error">Produk ini tidak aktif. Kandungan baharu tidak patut dicipta.</div>}

      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Maklumat produk</h2>
          {manage ? (
            <form action={updateProductAction.bind(null, p.id)} className="stack">
              <ProductFields programs={programs} p={p} />
              <label className="row"><input type="checkbox" name="active" defaultChecked={p.active} /> Produk aktif</label>
              <button type="submit">Simpan</button>
            </form>
          ) : (
            <p>{p.description}</p>
          )}
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0 }}>Terma program</h2>
          {p.program ? (
            <>
              <p><strong>{p.program.name}</strong> ({p.program.network}) {p.program.active ? <Badge v="ok">Aktif</Badge> : <Badge v="FAIL">Tidak aktif</Badge>}</p>
              <p style={{ whiteSpace: "pre-wrap" }}>{p.program.terms || <span className="note">Tiada terma direkod.</span>}</p>
              <p><strong>Sekatan promosi:</strong> {p.program.promotionRestrictions || <span className="note">Tiada direkod.</span>}</p>
              <p className="note">Sumber: {p.program.termsSourceUrl ? <a href={p.program.termsSourceUrl} target="_blank" rel="noreferrer">{p.program.termsSourceUrl}</a> : "belum dimasukkan"}</p>
            </>
          ) : <p className="note">Tiada program dipilih.</p>}
        </div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Pautan affiliate</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>URL (tepat, dengan parameter tracking)</th><th>Program</th><th>Luput</th><th>Status</th><th>Semakan terakhir</th><th></th></tr></thead>
          <tbody>{p.links.map((l) => (
            <tr key={l.id}>
              <td className="mono">{l.url}</td><td>{l.program?.name ?? "-"}</td><td>{l.expiresAt ? fmtDate(l.expiresAt) : "-"}</td>
              <td><Badge v={l.status} /></td><td className="note">{l.lastCheckedAt ? `${fmtDate(l.lastCheckedAt)} · ${l.lastCheckNote ?? ""}` : "-"}</td>
              <td>{manage && <form action={removeLinkAction.bind(null, p.id, l.id)}><button className="secondary" type="submit">Buang</button></form>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {manage && (
          <form action={addLinkAction.bind(null, p.id)} className="row" style={{ marginTop: 10 }}>
            <label style={{ flex: 2 }}>URL affiliate<input name="url" required placeholder="https://..." /></label>
            <label>Program<select name="programId" defaultValue={p.programId ?? ""}><option value="">Tiada</option>{programs.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}</select></label>
            <label>Luput<input type="date" name="expiresAt" /></label>
            <button type="submit">Tambah pautan</button>
          </form>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Dakwaan produk yang dibenarkan</h2>
        <p className="note">Hanya dakwaan di sini (dengan sumber bukti) boleh digunakan dalam kandungan. Dakwaan lain akan ditanda oleh semakan automatik.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Dakwaan</th><th>Sumber bukti</th><th>Disahkan</th><th></th></tr></thead>
          <tbody>{p.claims.map((c) => (
            <tr key={c.id}>
              <td>{c.text}</td><td><a href={c.sourceUrl} target="_blank" rel="noreferrer" className="mono">{c.sourceUrl}</a><div className="note">{c.sourceNote}</div></td>
              <td>{c.verifiedAt ? fmtDate(c.verifiedAt) : <Badge v="NEEDS_REVIEW">Belum disahkan</Badge>}</td>
              <td className="row">
                {!c.verifiedAt && can(user, "reviewContent") && <form action={verifyClaimAction.bind(null, p.id, c.id)}><button className="secondary" type="submit">Sahkan sumber</button></form>}
                {manage && <form action={removeClaimAction.bind(null, p.id, c.id)}><button className="secondary" type="submit">Buang</button></form>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {manage && (
          <form action={addClaimAction.bind(null, p.id)} className="stack" style={{ marginTop: 10 }}>
            <label>Teks dakwaan<input name="text" required /></label>
            <label>URL sumber bukti<input name="sourceUrl" type="url" required /></label>
            <label>Nota sumber<input name="sourceNote" /></label>
            <button type="submit">Tambah dakwaan</button>
          </form>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Cadangan strategi <Badge v="NEEDS_REVIEW">{strategy.label}</Badge></h2>
        <h3>Saluran</h3>
        <ul>{strategy.channels.map((c) => <li key={c.platform}><strong>{PLATFORM_LABELS[c.platform as keyof typeof PLATFORM_LABELS]}</strong>: {c.reason}</li>)}</ul>
        <h3>Idea kandungan</h3>
        <ul>{strategy.ideas.map((i) => <li key={i}>{i}</li>)}</ul>
        <h3>Kalendar cadangan (4 minggu)</h3>
        <table><tbody>{strategy.calendar.map((c) => <tr key={c.week}><td>Minggu {c.week}</td><td>{PLATFORM_LABELS[c.platform as keyof typeof PLATFORM_LABELS]}</td><td>{c.idea}</td></tr>)}</tbody></table>
        <h3>Ujian A/B</h3>
        <ul>{strategy.abTests.map((t) => <li key={t.name}>{t.name}: A = {t.variantA}, B = {t.variantB}. Ukur: {t.metric}.</li>)}</ul>
        <h3>Metrik dan tindakan susulan</h3>
        <ul>{strategy.metrics.map((m) => <li key={m.metric}>{m.metric} ({m.source}): {m.followUp}</li>)}</ul>
      </div>

      {can(user, "createContent") && p.active && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Variasi caption (draf)</h2>
          <p className="note">{DISCLOSURE_NOTE}</p>
          {!p.customerProblem && <div className="flash error">Isi &quot;masalah harian pelanggan&quot; dalam maklumat produk supaya caption boleh fokus kepada penyelesaian.</div>}
          {!okLink && <div className="flash error">Tiada pautan affiliate yang sah. Tambah pautan sebelum mencipta kandungan.</div>}
          {platforms.flatMap((pl) => (["ms", "en"] as const).filter((lang) => info.languages.includes(lang)).map((lang) => (
            <div key={pl + lang}>
              <h3>{PLATFORM_LABELS[pl as keyof typeof PLATFORM_LABELS]} · {lang === "ms" ? "Bahasa Melayu" : "English"}</h3>
              <div className="grid2">
                {generateCaptions(info, pl, lang).map((v) => (
                  <form key={v.label} action={createContentAction} className="card">
                    <strong>{v.label}</strong>
                    <pre className="body">{v.body}</pre>
                    <input type="hidden" name="title" value={`${p.name} – ${v.label} (${pl}, ${lang})`} />
                    <input type="hidden" name="productId" value={p.id} />
                    <input type="hidden" name="platform" value={pl} />
                    <input type="hidden" name="language" value={lang} />
                    <input type="hidden" name="country" value="MY" />
                    <input type="hidden" name="body" value={v.body} />
                    <input type="hidden" name="aiGenerated" value="true" />
                    <button type="submit" className="secondary">Cipta draf daripada variasi ini</button>
                  </form>
                ))}
              </div>
            </div>
          )))}
        </div>
      )}
    </>
  );
}
