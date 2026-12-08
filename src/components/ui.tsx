import type { ReactNode } from "react";
import { CHECK_LABELS, SEVERITY_LABELS, STATUS_LABELS, DATA_UNAVAILABLE } from "@/lib/constants";

export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  return (
    <>
      {ok && <div className="flash ok" role="status">{ok}</div>}
      {error && <div className="flash error" role="alert">{error}</div>}
    </>
  );
}

const LABELS: Record<string, string> = { ...STATUS_LABELS, ...CHECK_LABELS, ...SEVERITY_LABELS, OK: "OK", BROKEN: "Rosak", EXPIRED: "Luput", UNCHECKED: "Belum disemak", SCHEDULED: "Dijadualkan", FAILED: "Gagal", HELD: "Ditahan", NOT_CONFIGURED: "Belum dikonfigurasi", CONFIGURED: "Dikonfigurasi (belum disahkan)", VERIFIED: "Disahkan", ERROR: "Ralat" };

export function Badge({ v, children }: { v: string; children?: ReactNode }) {
  return <span className={`badge ${v}`}>{children ?? LABELS[v] ?? v}</span>;
}

export function SampleBadge({ show }: { show: boolean }) {
  return show ? <span className="badge sample">DATA CONTOH</span> : null;
}

export function Num({ v, money }: { v: number | null; money?: boolean }) {
  if (v === null) return <span className="note">{DATA_UNAVAILABLE}</span>;
  return <>{money ? `RM${(v / 100).toFixed(2)}` : v.toLocaleString("ms-MY")}</>;
}

export function fmtDate(d: Date | null | undefined, tz = "Asia/Kuala_Lumpur") {
  if (!d) return "-";
  return new Intl.DateTimeFormat("ms-MY", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(d);
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
export const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
