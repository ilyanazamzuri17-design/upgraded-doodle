import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/db";
import { clearDatabase, seedBase, seedSamples, SEED_USERS } from "../src/lib/seed";

async function main() {
  const existing = await prisma.user.count();
  if (existing > 0 && !process.argv.includes("--force")) {
    console.log("Pangkalan data sudah ada pengguna. Guna `npm run db:reset` untuk mula semula (memadam semua data tempatan).");
    return;
  }
  let password = process.env.SEED_PASSWORD;
  let generated = false;
  if (!password) {
    password = randomBytes(12).toString("base64url");
    generated = true;
  }
  await clearDatabase();
  const { users, programs } = await seedBase(password);
  if (!process.argv.includes("--no-samples")) await seedSamples(users, programs);

  console.log("\nAkaun contoh dicipta:");
  for (const u of SEED_USERS) console.log(`  ${u.email.padEnd(24)} ${u.roles}${u.isOwner ? " (pemilik)" : ""}`);
  if (generated) console.log(`\nKata laluan sementara (dipaparkan SEKALI sahaja, tidak disimpan): ${password}\nTukar kata laluan selepas log masuk pertama.`);
  else console.log("\nKata laluan: nilai SEED_PASSWORD dalam .env");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
