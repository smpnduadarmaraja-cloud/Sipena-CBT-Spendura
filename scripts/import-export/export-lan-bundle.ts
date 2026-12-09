/**
 * Utility CLI script to inspect or export the local LAN transactional store snapshot
 * Usage: npx tsx scripts/import-export/export-lan-bundle.ts [output.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { readLanStore } from '../../server/services/localStore.ts';

const outArg = process.argv[2] || `sipena-lan-export-${new Date().toISOString().slice(0, 10)}.json`;
const store = readLanStore();
const safeSummary = {
  exportedAt: new Date().toISOString(),
  institution: 'SMP NEGERI 2 DARMARAJA',
  examCount: Object.keys(store.exams).length,
  studentCount: Object.keys(store.students).length,
  sessionCount: Object.keys(store.sessions).length,
  syncEventCount: store.syncEvents.length,
  backupCount: store.backups.length,
  payload: store,
};

const outPath = path.resolve(process.cwd(), outArg);
fs.writeFileSync(outPath, JSON.stringify(safeSummary, null, 2), 'utf-8');
console.log(`Ekspor snapshot LAN berhasil ditulis ke: ${outPath}`);
console.log(`Ringkasan: ${safeSummary.examCount} ujian, ${safeSummary.studentCount} siswa, ${safeSummary.sessionCount} sesi.`);
