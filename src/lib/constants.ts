export const ROLES = ["ADMIN", "CREATOR", "REVIEWER", "PUBLISHER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  CREATOR: "Content Creator",
  REVIEWER: "Compliance Reviewer",
  PUBLISHER: "Publisher",
};

export const CONTENT_STATUSES = [
  "DRAFT",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "AWAITING_OWNER",
  "SCHEDULED",
  "PUBLISHED",
  "CANCELLED",
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const STATUS_LABELS: Record<ContentStatus, string> = {
  DRAFT: "Draf",
  IN_REVIEW: "Menunggu semakan",
  CHANGES_REQUESTED: "Perlu pembetulan",
  APPROVED: "Diluluskan",
  AWAITING_OWNER: "Menunggu kelulusan pemilik",
  SCHEDULED: "Dijadualkan",
  PUBLISHED: "Diterbitkan",
  CANCELLED: "Dibatalkan",
};

export const PLATFORMS = ["THREADS", "FACEBOOK_PAGE", "EMAIL", "OTHER"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = {
  THREADS: "Threads",
  FACEBOOK_PAGE: "Facebook Page",
  EMAIL: "E-mel",
  OTHER: "Lain-lain",
};

export const CHECK_RESULTS = ["PASS", "NEEDS_REVIEW", "FAIL"] as const;
export type CheckResult = (typeof CHECK_RESULTS)[number];
export const CHECK_LABELS: Record<CheckResult, string> = {
  PASS: "Lulus",
  NEEDS_REVIEW: "Perlu semakan",
  FAIL: "Gagal",
};

export const SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABELS: Record<Severity, string> = {
  LOW: "Rendah",
  MEDIUM: "Sederhana",
  HIGH: "Tinggi",
};

export const DATA_KIND_LABELS: Record<string, string> = {
  ACTUAL: "Data sebenar",
  ESTIMATE: "Anggaran",
  SAMPLE: "DATA CONTOH",
};

export const AUTO_CHECK_DISCLAIMER =
  "Semakan automatik hanya membantu mengesan isu biasa. Ia tidak menjamin pematuhan undang-undang, terma program atau peraturan platform. Semakan manusia tetap diperlukan.";

export const DATA_UNAVAILABLE = "data tidak tersedia";
