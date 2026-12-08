import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { PLATFORM_LABELS } from "@/lib/constants";
import { Badge, Flash, fmtDate, type SP } from "@/components/ui";
import { createRuleAction, saveProgramAction } from "../actions";
import { RuleFields } from "./fields";

export default async function RulesPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rules = await prisma.rule.findMany({ where: { isCurrent: true }, orderBy: [{ country: "asc" }, { platform: "asc" }, { name: "asc" }] });
  const programs = await prisma.affiliateProgram.findMany({ orderBy: { name: "asc" } });
  const pname = (id: string) => (id === "*" ? "Semua" : programs.find((p) => p.id === id)?.name ?? id);
  const admin = can(user, "manageRules");
  return (
    <>
      <h1>Peraturan semakan</h1>
      <Flash sp={sp} />
      <p className="note">Peraturan tanpa sumber rasmi akan menanda kandungan untuk semakan manusia. Setiap perubahan mencipta versi baharu; keputusan lama kekal merujuk versi yang digunakan semasa semakan. Peraturan ini bukan nasihat undang-undang.</p>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Peraturan</th><th>Skop</th><th>Jenis</th><th>Tindakan</th><th>Sumber</th><th>Versi</th></tr></thead>
          <tbody>{rules.map((r) => (
            <tr key={r.id} style={{ opacity: r.enabled ? 1 : 0.5 }}>
              <td><Link href={`/rules/${r.key}`}>{r.name}</Link>{!r.enabled && " (tidak aktif)"}</td>
              <td className="note">Negara: {r.country === "*" ? "Semua" : r.country}<br />Platform: {r.platform === "*" ? "Semua" : PLATFORM_LABELS[r.platform as keyof typeof PLATFORM_LABELS] ?? r.platform}<br />Program: {pname(r.programId)}</td>
              <td className="mono">{r.checkType}</td>
              <td><Badge v={r.onTrigger === "FAIL" ? "FAIL" : "NEEDS_REVIEW"} /> <Badge v={r.severity} /></td>
              <td>{r.sourceUrl ? (r.sourceUrl.startsWith("http") ? <a href={r.sourceUrl} target="_blank" rel="noreferrer">Pautan</a> : <span className="note">{r.sourceUrl}</span>) : <Badge v="NEEDS_REVIEW">Tiada sumber</Badge>}<div className="note">Disemak: {r.reviewedAt ? fmtDate(r.reviewedAt) : "-"}</div></td>
              <td>v{r.version}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      <h2>Program affiliate</h2>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Program</th><th>Rangkaian</th><th>Sekatan promosi</th><th>Sumber terma</th><th>Status</th></tr></thead>
          <tbody>{programs.map((p) => (
            <tr key={p.id}>
              <td>{admin ? <details><summary>{p.name}</summary>
                <form action={saveProgramAction.bind(null, p.id)} className="stack">
                  <label>Nama<input name="name" defaultValue={p.name} /></label>
                  <label>Rangkaian<input name="network" defaultValue={p.network} /></label>
                  <label>Terma<textarea name="terms" defaultValue={p.terms} /></label>
                  <label>Sekatan promosi<textarea name="promotionRestrictions" defaultValue={p.promotionRestrictions} /></label>
                  <label>URL sumber terma<input name="termsSourceUrl" defaultValue={p.termsSourceUrl ?? ""} /></label>
                  <label className="row"><input type="checkbox" name="active" defaultChecked={p.active} /> Program aktif</label>
                  <button type="submit">Simpan program</button>
                </form></details> : p.name}</td>
              <td>{p.network}</td><td>{p.promotionRestrictions || "-"}</td>
              <td>{p.termsSourceUrl ? <a href={p.termsSourceUrl} target="_blank" rel="noreferrer">Pautan</a> : <Badge v="NEEDS_REVIEW">Tiada</Badge>}</td>
              <td>{p.active ? <Badge v="ok">Aktif</Badge> : <Badge v="FAIL">Tidak aktif</Badge>}</td>
            </tr>
          ))}</tbody>
        </table>
        {admin && (
          <details><summary>Tambah program</summary>
            <form action={saveProgramAction.bind(null, null)} className="stack">
              <label>Nama<input name="name" required /></label>
              <label>Rangkaian<input name="network" required /></label>
              <label>Terma<textarea name="terms" /></label>
              <label>Sekatan promosi<textarea name="promotionRestrictions" /></label>
              <label>URL sumber terma<input name="termsSourceUrl" /></label>
              <button type="submit">Tambah program</button>
            </form>
          </details>
        )}
      </div>

      {admin && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Tambah peraturan</h2>
          <form action={createRuleAction} className="stack">
            <label>Kunci unik (huruf kecil-sengkang)<input name="key" required pattern="[a-z0-9-]{3,60}" /></label>
            <RuleFields programs={programs} />
            <button type="submit">Tambah peraturan</button>
          </form>
          <details className="note"><summary>Contoh konfigurasi JSON</summary>
            <pre className="mono">{`FORBIDDEN_PHRASES: {"phrases": ["frasa 1", "frasa 2"]}
DISCLOSURE_REQUIRED: {"phrases": ["iklan","ad"], "vagueTerms": ["spon"], "withinFirstChars": 125}
UNSUPPORTED_CLAIMS: {"claimKeywords": ["terbukti","terbaik"]}
MAX_LENGTH: {"max": 500, "mode": "utf8_bytes"}
MAX_LINKS: {"max": 5}
MANUAL_CHECK / CONSENT_REQUIRED: {"message": "Arahan untuk penyemak"}`}</pre>
          </details>
        </div>
      )}
    </>
  );
}
