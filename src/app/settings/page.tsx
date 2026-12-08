import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { getSettings } from "@/lib/workflow";
import { Badge, Flash, fmtDate, type SP } from "@/components/ui";
import { updateSettingsAction, resumeAllAction, pauseAllAction, saveIntegrationAction, clearIntegrationAction, changePasswordAction } from "../actions";

const INTEGRATION_INFO: Record<string, { label: string; needs: string }> = {
  THREADS: { label: "Threads API (Meta)", needs: "App Meta dengan kebenaran threads_basic dan threads_content_publish; token akses akaun Threads anda. Had: 250 post sehari." },
  FACEBOOK_PAGE: { label: "Facebook Page (Graph API)", needs: "App Meta, semakan app oleh Meta, kebenaran pages_manage_posts dan token Page." },
  EMAIL: { label: "E-mel laporan (SMTP)", needs: "URL SMTP atau kunci penyedia e-mel. Laporan tidak dihantar sehingga disahkan." },
  SHOPEE_REPORT: { label: "Laporan Shopee Affiliate", needs: "Akses API rasmi jika ada; jika tiada, muat naik CSV laporan rasmi di halaman Laporan." },
  TIKTOK_REPORT: { label: "Laporan TikTok Shop Affiliate", needs: "Akses API rasmi jika ada; jika tiada, muat naik CSV laporan rasmi di halaman Laporan." },
};

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const s = await getSettings();
  const integrations = await prisma.integration.findMany({ orderBy: { kind: "asc" } });
  const admin = can(user, "manageSettings");
  return (
    <>
      <h1>Tetapan</h1>
      <Flash sp={sp} />

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Hentikan semua penerbitan</h2>
        {s.publishingPaused ? (
          <>
            <p><Badge v="FAIL">DIHENTIKAN</Badge> Tiada post akan diterbitkan. Jadual sedia ada ditahan.</p>
            {admin && <form action={resumeAllAction}><button type="submit">Sambung semula penerbitan</button></form>}
          </>
        ) : (
          <>
            <p><Badge v="ok">Aktif</Badge> Penerbitan berjalan mengikut jadual (olok-olok dalam MVP).</p>
            {can(user, "pausePublishing") && <form action={pauseAllAction}><button type="submit" className="danger">Hentikan semua penerbitan</button></form>}
          </>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Aliran kelulusan dan penerbitan</h2>
        <form action={updateSettingsAction} className="stack">
          <fieldset disabled={!admin} style={{ border: 0, padding: 0, display: "grid", gap: 10 }}>
            <label>Mod kelulusan
              <select name="approvalMode" defaultValue={s.approvalMode}>
                <option value="OWNER_FINAL">Kelulusan akhir pemilik diperlukan sebelum penerbitan</option>
                <option value="TEAM_AUTO">Pasukan boleh lulus dan jadual automatik selepas semua semakan wajib lulus</option>
              </select>
            </label>
            {!user.isOwner && <span className="note">Hanya pemilik boleh menukar kepada mod pasukan automatik.</span>}
            <label>Bilangan reviewer untuk kandungan berisiko tinggi
              <select name="highRiskReviewers" defaultValue={String(s.highRiskReviewers)}><option value="1">1 reviewer mencukupi</option><option value="2">2 reviewer berbeza</option></select>
            </label>
            <div className="row">
              <label>Zon waktu<input name="timezone" defaultValue={s.timezone} /></label>
              <label>Maks post sehari setiap platform<input type="number" name="maxPostsPerDayPerPlatform" min={1} max={50} defaultValue={s.maxPostsPerDayPerPlatform} /></label>
              <label>Jarak minimum antara post (minit)<input type="number" name="minMinutesBetweenPosts" min={0} max={1440} defaultValue={s.minMinutesBetweenPosts} /></label>
            </div>
            <h3>Laporan dua mingguan</h3>
            <label>Kaedah
              <select name="reportMethod" defaultValue={s.reportMethod}><option value="IN_APP">Dalam aplikasi sahaja</option><option value="EMAIL">E-mel (hanya selepas integrasi e-mel disahkan)</option></select>
            </label>
            <label>Penerima (e-mel dipisah koma)<input name="reportRecipients" defaultValue={s.reportRecipients} /></label>
            {admin && <button type="submit">Simpan tetapan</button>}
          </fieldset>
        </form>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Integrasi</h2>
        <p className="note">Tiada integrasi disambung semasa pembangunan. Kelayakan yang disimpan disulitkan dan tidak dipaparkan semula. Status &quot;Disahkan&quot; hanya akan tersedia selepas ujian sambungan sebenar dibina dan anda mengesahkannya. Sehingga itu, gunakan eksport manual.</p>
        <div className="table-wrap"><table>
          <thead><tr><th>Integrasi</th><th>Status</th><th>Apa yang diperlukan</th><th>Ralat terakhir</th>{admin && <th></th>}</tr></thead>
          <tbody>{integrations.map((i) => (
            <tr key={i.id}>
              <td>{INTEGRATION_INFO[i.kind]?.label ?? i.kind}</td>
              <td><Badge v={i.status} />{i.verifiedAt && <div className="note">{fmtDate(i.verifiedAt)}</div>}</td>
              <td className="note">{INTEGRATION_INFO[i.kind]?.needs}</td>
              <td className="note">{i.lastError ?? "-"}</td>
              {admin && <td>
                <form action={saveIntegrationAction.bind(null, i.kind)} className="row"><input name="secret" type="password" placeholder="Token/kunci" autoComplete="off" /><button className="secondary" type="submit">Simpan</button></form>
                {i.status !== "NOT_CONFIGURED" && <form action={clearIntegrationAction.bind(null, i.kind)}><button className="secondary" type="submit">Padam kelayakan</button></form>}
              </td>}
            </tr>
          ))}</tbody>
        </table></div>
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Kata laluan saya</h2>
        <form action={changePasswordAction} className="row">
          <label>Kata laluan baharu (min 10 aksara)<input name="password" type="password" minLength={10} required autoComplete="new-password" /></label>
          <button type="submit">Tukar</button>
        </form>
      </div>
    </>
  );
}
