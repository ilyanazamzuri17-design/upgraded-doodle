import { requirePagePermission } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { ROLES, ROLE_LABELS } from "@/lib/constants";
import { parseRoles } from "@/lib/rbac";
import { Badge, Flash, fmtDate, type SP } from "@/components/ui";
import { addMemberAction, updateMemberAction } from "../actions";

export default async function TeamPage({ searchParams }: { searchParams: SP }) {
  await requirePagePermission("manageTeam");
  const sp = await searchParams;
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return (
    <>
      <h1>Pasukan dan peranan</h1>
      <Flash sp={sp} />
      <div className="card note">
        <strong>Peranan:</strong> Content Creator menyediakan draf · Compliance Reviewer menyemak dan meluluskan (tidak boleh menyemak kandungan sendiri) · Publisher menjadualkan kandungan yang sudah diluluskan · Admin mengurus ahli, peraturan, integrasi dan tetapan.
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Nama</th><th>E-mel</th><th>Peranan</th><th>Status</th><th>Sertai</th></tr></thead>
          <tbody>{users.map((u) => {
            const roles = parseRoles(u.roles);
            return (
              <tr key={u.id}>
                <td>{u.name}{u.isOwner && <> <Badge v="ok">Pemilik</Badge></>}</td>
                <td>{u.email}</td>
                <td>
                  <form action={updateMemberAction.bind(null, u.id)} className="row">
                    {ROLES.map((r) => <label key={r} className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="roles" value={r} defaultChecked={roles.includes(r)} /> {ROLE_LABELS[r]}</label>)}
                    <label className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="active" defaultChecked={u.active} /> Aktif</label>
                    <button className="secondary" type="submit">Simpan</button>
                  </form>
                </td>
                <td>{u.active ? <Badge v="ok">Aktif</Badge> : <Badge v="FAIL">Tidak aktif</Badge>}</td>
                <td>{fmtDate(u.createdAt)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Tambah ahli</h2>
        <form action={addMemberAction} className="stack">
          <label>Nama<input name="name" required /></label>
          <label>E-mel<input name="email" type="email" required /></label>
          <div className="row">{ROLES.map((r) => <label key={r} className="row" style={{ fontWeight: 400 }}><input type="checkbox" name="roles" value={r} /> {ROLE_LABELS[r]}</label>)}</div>
          <label>Kata laluan sementara (min 10 aksara)<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
          <span className="note">Berikan kata laluan sementara kepada ahli secara peribadi. Aplikasi tidak menghantar e-mel jemputan.</span>
          <button type="submit">Tambah ahli</button>
        </form>
      </div>
    </>
  );
}
