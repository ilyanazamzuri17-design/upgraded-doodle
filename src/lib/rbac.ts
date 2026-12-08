import type { Role } from "./constants";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  isOwner: boolean;
};

export class PermissionError extends Error {
  constructor(message = "Anda tiada kebenaran untuk tindakan ini.") {
    super(message);
    this.name = "PermissionError";
  }
}

export class WorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkflowError";
  }
}

export function parseRoles(s: string): Role[] {
  return s.split(",").map((r) => r.trim()).filter(Boolean) as Role[];
}

export function hasRole(user: SessionUser, ...roles: Role[]): boolean {
  return roles.some((r) => user.roles.includes(r));
}

export function requireRole(user: SessionUser, ...roles: Role[]): void {
  if (!hasRole(user, ...roles)) {
    throw new PermissionError(`Perlu peranan: ${roles.join(" atau ")}`);
  }
}

/** Tindakan yang dibenarkan untuk setiap peranan. Dikuatkuasakan di pelayan. */
export const PERMISSIONS = {
  manageProducts: ["ADMIN", "CREATOR"],
  createContent: ["ADMIN", "CREATOR"],
  editContent: ["ADMIN", "CREATOR"],
  reviewContent: ["REVIEWER"],
  scheduleContent: ["PUBLISHER", "ADMIN"],
  cancelContent: ["PUBLISHER", "ADMIN"],
  manageRules: ["ADMIN"],
  manageTeam: ["ADMIN"],
  manageSettings: ["ADMIN"],
  manageIntegrations: ["ADMIN"],
  pausePublishing: ["ADMIN", "PUBLISHER"],
  viewAudit: ["ADMIN", "REVIEWER"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(user: SessionUser, perm: Permission): boolean {
  return hasRole(user, ...PERMISSIONS[perm]);
}

export function requirePermission(user: SessionUser, perm: Permission): void {
  if (!can(user, perm)) throw new PermissionError();
}
