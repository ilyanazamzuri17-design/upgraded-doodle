type P = { name?: string; description?: string; targetAudience?: string; customerProblem?: string; countries?: string; languages?: string; priceCents?: number | null; currency?: string; commissionRate?: number | null; programId?: string | null; active?: boolean };

export function ProductFields({ programs, p = {} }: { programs: { id: string; name: string }[]; p?: P }) {
  return (
    <>
      <label>Nama produk<input name="name" required defaultValue={p.name} /></label>
      <label>Penerangan<textarea name="description" required defaultValue={p.description} /></label>
      <label>Sasaran pelanggan<input name="targetAudience" required defaultValue={p.targetAudience} /></label>
      <label>Masalah harian pelanggan yang produk ini selesaikan
        <textarea name="customerProblem" required rows={2} defaultValue={p.customerProblem} placeholder="cth: Air jadi suam selepas beberapa jam di pejabat, terpaksa beli air sejuk setiap petang" />
      </label>
      <span className="note">Setiap caption akan bermula dengan masalah ini, kemudian tunjuk bagaimana produk membantu.</span>
      <div className="row">
        <label>Negara (kod, dipisah koma)<input name="countries" defaultValue={p.countries ?? "MY"} /></label>
        <label>Bahasa (cth ms,en)<input name="languages" defaultValue={p.languages ?? "ms,en"} /></label>
      </div>
      <div className="row">
        <label>Harga (RM, jika diketahui)<input name="price" type="number" step="0.01" min="0" defaultValue={p.priceCents == null ? "" : (p.priceCents / 100).toFixed(2)} /></label>
        <label>Mata wang<input name="currency" defaultValue={p.currency ?? "MYR"} maxLength={3} /></label>
        <label>Kadar komisen % (jika diketahui)<input name="commissionRate" type="number" step="0.01" min="0" max="100" defaultValue={p.commissionRate ?? ""} /></label>
      </div>
      <label>Program/rangkaian affiliate
        <select name="programId" defaultValue={p.programId ?? ""}>
          <option value="">Tiada</option>
          {programs.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
        </select>
      </label>
    </>
  );
}
