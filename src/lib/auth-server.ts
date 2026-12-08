import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, userFromToken } from "./session";
import { can, type Permission, type SessionUser } from "./rbac";

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return userFromToken(jar.get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

/** Untuk halaman: pengguna tanpa kebenaran dihantar ke dashboard dengan mesej. */
export async function requirePagePermission(perm: Permission): Promise<SessionUser> {
  const u = await requireUser();
  if (!can(u, perm)) redirect("/?error=" + encodeURIComponent("Anda tiada kebenaran untuk halaman itu."));
  return u;
}
