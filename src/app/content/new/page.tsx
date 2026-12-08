import { requirePagePermission } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { PLATFORMS, PLATFORM_LABELS } from "@/lib/constants";
import { DISCLOSURE_NOTE, suggestDisclosure } from "@/lib/strategy";
import { Flash, type SP } from "@/components/ui";
import { createContentAction } from "../../actions";

export default async function NewContent({ searchParams }: { searchParams: SP }) {
  await requirePagePermission("createContent");
  const sp = await searchParams;
  const products = await prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  return (
    <div className="card">
      <h1>Draf baharu</h1>
      <Flash sp={sp} />
      <form action={createContentAction} className="stack">
        <label>Tajuk dalaman<input name="title" required /></label>
        <label>Produk<select name="productId" required>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div className="row">
          <label>Platform<select name="platform">{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}</select></label>
          <label>Negara<input name="country" defaultValue="MY" /></label>
          <label>Bahasa<select name="language"><option value="ms">Bahasa Melayu</option><option value="en">English</option></select></label>
          <label>Jenis<select name="contentType"><option value="POST">Post</option><option value="EMAIL">E-mel</option></select></label>
        </div>
        <label>Kandungan<textarea name="body" required rows={8} /></label>
        <div className="note">
          Struktur disyorkan: <strong>{suggestDisclosure("ms")} + masalah harian pelanggan</strong> → bagaimana produk membantu → &quot;Pautan affiliate: ...&quot;. Guna gambar produk sebenar atau situasi berkaitan sahaja.<br />{DISCLOSURE_NOTE}
        </div>
        <button type="submit">Simpan sebagai draf</button>
      </form>
    </div>
  );
}
