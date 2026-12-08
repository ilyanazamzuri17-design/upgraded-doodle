import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { Badge, Flash, fmtDate, type SP } from "@/components/ui";
import { updateRuleAction } from "../../actions";
import { RuleFields } from "../fields";

export default async function RulePage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: SP }) {
  const user = await requireUser();
  const { key } = await params;
  const sp = await searchParams;
  const versions = await prisma.rule.findMany({ where: { key }, orderBy: { version: "desc" } });
  const cur = versions.find((v) => v.isCurrent);
  if (!cur) notFound();
  const programs = await prisma.affiliateProgram.findMany({ orderBy: { name: "asc" } });
  const users = new Map((await prisma.user.findMany()).map((u) => [u.id, u.name]));
  return (
    <>
      <p><Link href="/rules">← Semua peraturan</Link></p>
      <h1>{cur.name} <span className="note">v{cur.version}</span></h1>
      <Flash sp={sp} />
      <div className="card">
        <form action={updateRuleAction.bind(null, key)} className="stack">
          <RuleFields r={cur} programs={programs} disabled={!can(user, "manageRules")} />
          {can(user, "manageRules") && <button type="submit">Simpan sebagai versi baharu</button>}
        </form>
      </div>
      <h2>Sejarah versi</h2>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Versi</th><th>Dicipta</th><th>Oleh</th><th>Tindakan</th><th>Konfigurasi</th><th>Sumber</th></tr></thead>
          <tbody>{versions.map((v) => (
            <tr key={v.id}>
              <td>v{v.version} {v.isCurrent && <Badge v="ok">semasa</Badge>}</td><td>{fmtDate(v.createdAt)}</td><td>{v.updatedBy ? users.get(v.updatedBy) ?? v.updatedBy : "Seed"}</td>
              <td><Badge v={v.onTrigger === "FAIL" ? "FAIL" : "NEEDS_REVIEW"} /> {v.enabled ? "" : "(tidak aktif)"}</td>
              <td className="mono">{v.config}</td><td className="note">{v.sourceUrl ?? "Tiada"}<br />{v.sourceNote}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
