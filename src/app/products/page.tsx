import Link from "next/link";
import { requireUser } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { Badge, Flash, SampleBadge, type SP } from "@/components/ui";
import { createProductAction, checkLinksAction } from "../actions";
import { ProductFields } from "./fields";

export default async function ProductsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const products = await prisma.product.findMany({ include: { links: true, claims: true, program: true }, orderBy: { createdAt: "desc" } });
  const programs = await prisma.affiliateProgram.findMany({ orderBy: { name: "asc" } });
  return (
    <>
      <h1>Produk dan pautan affiliate</h1>
      <Flash sp={sp} />
      {can(user, "manageProducts") && (
        <form action={checkLinksAction} className="row" style={{ marginBottom: 12 }}>
          <button className="secondary" type="submit">Semak semua pautan sekarang</button>
          <span className="note">Mengesan pautan rosak, luput atau program/produk tidak aktif.</span>
        </form>
      )}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Produk</th><th>Program</th><th>Harga</th><th>Komisen</th><th>Pautan</th><th>Dakwaan bersumber</th><th>Status</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/products/${p.id}`}>{p.name}</Link> <SampleBadge show={p.isSample} /></td>
                <td>{p.program?.name ?? "-"}</td>
                <td>{p.priceCents === null ? <span className="note">tidak diketahui</span> : `RM${(p.priceCents / 100).toFixed(2)}`}</td>
                <td>{p.commissionRate === null ? <span className="note">tidak diketahui</span> : `${p.commissionRate}%`}</td>
                <td>{p.links.map((l) => <div key={l.id}><Badge v={l.status} /></div>)}</td>
                <td>{p.claims.length}</td>
                <td>{p.active ? <Badge v="ok">Aktif</Badge> : <Badge v="FAIL">Tidak aktif</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {can(user, "manageProducts") && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Tambah produk</h2>
          <form action={createProductAction} className="stack">
            <ProductFields programs={programs} />
            <h3>Pautan affiliate (pilihan, boleh tambah kemudian)</h3>
            <label>URL affiliate penuh<input name="url" placeholder="https://..." /></label>
            <span className="note">URL disimpan tepat seperti dimasukkan. Parameter tracking tidak diubah.</span>
            <label>Tarikh luput pautan<input type="date" name="expiresAt" /></label>
            <button type="submit">Simpan produk</button>
          </form>
        </div>
      )}
    </>
  );
}
