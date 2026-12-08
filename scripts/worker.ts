/**
 * Worker kerja berjadual. Jalankan: npm run worker
 * - Setiap minit: proses jadual yang tiba (penerbit OLOK-OLOK), auto-jadual mod TEAM_AUTO
 * - Setiap jam: semak pautan, tanda kandungan tertangguh
 * - Setiap jam: jana laporan 14 hari jika tempoh baharu sudah lengkap
 * Tiada e-mel, mesej atau post sebenar dihantar.
 */
import { processDueJobs, autoScheduleApproved } from "../src/lib/publisher";
import { checkLinks, flagStalledContent } from "../src/lib/links";
import { generateReport } from "../src/lib/report";

const once = process.argv.includes("--once");

async function minute() {
  const n = await autoScheduleApproved();
  const r = await processDueJobs();
  if (n || r.length) console.log(new Date().toISOString(), `auto-jadual: ${n}, diproses: ${r.length}`);
}
async function hourly() {
  const links = await checkLinks();
  const stalled = await flagStalledContent(48);
  const rep = await generateReport();
  console.log(new Date().toISOString(), `pautan: ${links.length}, tertangguh: ${stalled}, laporan: ${rep.id}`);
}

async function main() {
  await minute();
  await hourly();
  if (once) process.exit(0);
  setInterval(() => minute().catch(console.error), 60_000);
  setInterval(() => hourly().catch(console.error), 3_600_000);
  console.log("Worker berjalan. Ctrl+C untuk berhenti.");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
