import { CHECK_TYPES } from "@/lib/rules/engine";
import { PLATFORMS, PLATFORM_LABELS } from "@/lib/constants";

type R = { name?: string; description?: string; country?: string; platform?: string; programId?: string; contentType?: string; checkType?: string; config?: string; severity?: string; onTrigger?: string; enabled?: boolean; sourceUrl?: string | null; sourceNote?: string; reviewedAt?: Date | null };

export function RuleFields({ r = {}, programs, disabled }: { r?: R; programs: { id: string; name: string }[]; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, display: "grid", gap: 10 }}>
      <label>Nama<input name="name" required defaultValue={r.name} /></label>
      <label>Penerangan<textarea name="description" rows={3} defaultValue={r.description} /></label>
      <div className="row">
        <label>Negara (* = semua)<input name="country" defaultValue={r.country ?? "MY"} /></label>
        <label>Platform<select name="platform" defaultValue={r.platform ?? "*"}><option value="*">Semua</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}</select></label>
        <label>Program<select name="programId" defaultValue={r.programId ?? "*"}><option value="*">Semua</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Jenis kandungan (* = semua)<input name="contentType" defaultValue={r.contentType ?? "*"} /></label>
      </div>
      <label>Jenis semakan<select name="checkType" defaultValue={r.checkType ?? "FORBIDDEN_PHRASES"}>{Object.entries(CHECK_TYPES).map(([k, v]) => <option key={k} value={k}>{k}: {v}</option>)}</select></label>
      <label>Konfigurasi (JSON)<textarea name="config" rows={4} className="mono" defaultValue={r.config ?? "{}"} /></label>
      <div className="row">
        <label>Tahap risiko<select name="severity" defaultValue={r.severity ?? "MEDIUM"}><option value="LOW">Rendah</option><option value="MEDIUM">Sederhana</option><option value="HIGH">Tinggi</option></select></label>
        <label>Jika dicetuskan<select name="onTrigger" defaultValue={r.onTrigger ?? "NEEDS_REVIEW"}><option value="NEEDS_REVIEW">Perlu semakan</option><option value="FAIL">Gagal (sekat)</option></select></label>
        <label className="row"><input type="checkbox" name="enabled" defaultChecked={r.enabled ?? true} /> Aktif</label>
      </div>
      <label>URL sumber rasmi<input name="sourceUrl" defaultValue={r.sourceUrl ?? ""} placeholder="Kosong = kandungan sentiasa ditanda untuk semakan manusia" /></label>
      <label>Nota sumber<textarea name="sourceNote" rows={2} defaultValue={r.sourceNote} /></label>
      <label>Tarikh sumber disemak<input type="date" name="reviewedAt" defaultValue={r.reviewedAt ? r.reviewedAt.toISOString().slice(0, 10) : ""} /></label>
    </fieldset>
  );
}
