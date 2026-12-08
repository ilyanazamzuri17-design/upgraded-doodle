import "./globals.css";
import type { ReactNode } from "react";
import Link from "next/link";
import { currentUser } from "@/lib/auth-server";
import { can } from "@/lib/rbac";
import { ROLE_LABELS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { logoutAction } from "./actions";

export const metadata = { title: "Affiliate Review Hub", description: "Pengurusan pemasaran affiliate dengan aliran semakan" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  const settings = user ? await prisma.settings.findUnique({ where: { id: 1 } }) : null;
  return (
    <html lang="ms">
      <head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
      <body>
        {user && (
          <header className="top">
            <strong>Affiliate Review Hub</strong>
            <nav>
              <Link href="/">Dashboard</Link>
              <Link href="/products">Produk</Link>
              <Link href="/content">Kandungan</Link>
              <Link href="/calendar">Kalendar</Link>
              <Link href="/rules">Peraturan</Link>
              <Link href="/reports">Laporan</Link>
              {can(user, "viewAudit") && <Link href="/audit">Audit log</Link>}
              {can(user, "manageTeam") && <Link href="/team">Pasukan</Link>}
              <Link href="/settings">Tetapan</Link>
            </nav>
            <span className="note">{user.name} · {user.roles.map((r) => ROLE_LABELS[r]).join(", ")}{user.isOwner ? " · Pemilik" : ""}</span>
            <form action={logoutAction}><button className="secondary" type="submit">Log keluar</button></form>
          </header>
        )}
        {settings?.publishingPaused && <div className="banner-stop">SEMUA PENERBITAN DIHENTIKAN. Tiada post akan diterbitkan sehingga Admin menyambung semula.</div>}
        <main>{children}</main>
      </body>
    </html>
  );
}
