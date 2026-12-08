import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Pangkalan data ujian berasingan (prisma/test.db). Fail lama dibuang dan skema dicipta semula.
export default function setup() {
  for (const f of ["test.db", "test.db-journal"]) rmSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "prisma", f), { force: true });
  execSync("npx prisma db push --skip-generate", { stdio: "ignore", env: { ...process.env, DATABASE_URL: "file:./test.db" } });
}
