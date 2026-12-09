import fs from 'node:fs';
import path from 'node:path';
import { runSecurityRulesStaticChecks } from './firestore.rules.test.ts';
import { runScoringUnitTests } from './unit/scoring.test.ts';
import { runMigrationUnitTests } from './unit/migration.test.ts';
import { runMasterImportUnitTests } from './unit/master-import.test.ts';
import { runCbtIntegrationTests } from './integration/cbt-api.test.ts';
import { runLoad30ConcurrentTest } from './e2e/load-30-concurrent.test.ts';

const STORE_PATH = path.resolve(process.cwd(), 'server', 'data', 'lan-store.json');

async function main() {
  const hadStore = fs.existsSync(STORE_PATH);
  const originalStoreContent = hadStore ? fs.readFileSync(STORE_PATH, 'utf-8') : null;

  // Start integration/e2e with clean temporary LAN store
  if (hadStore) {
    fs.unlinkSync(STORE_PATH);
  }

  try {
    console.log('=== SIPENA CBT AUTOMATED TEST SUITE ===');

    const rulesRes = runSecurityRulesStaticChecks();
    console.log(`[PASS] Firestore Security Rules Invariants (${rulesRes.checks} checks)`);

    const scoringRes = runScoringUnitTests();
    console.log(`[PASS] Scoring & Formula Engine (${scoringRes.checks} checks)`);

    const migRes = runMigrationUnitTests();
    console.log(`[PASS] Legacy Migration Analyzer (${migRes.checks} checks)`);

    const masterImpRes = runMasterImportUnitTests();
    console.log(`[PASS] Teacher & Student Template Import (${masterImpRes.checks} checks)`);

    const intRes = await runCbtIntegrationTests();
    console.log(`[PASS] Express CBT REST API Integration (${intRes.checks} checks)`);

    const loadRes = await runLoad30ConcurrentTest();
    console.log(`[PASS] Concurrent CBT Load Test (${loadRes.concurrentParticipants} concurrent students)`);

    console.log('=== ALL TESTS PASSED ===');
  } finally {
    // Restore original store state so test fixtures never pollute production/first-run state
    if (originalStoreContent !== null) {
      fs.writeFileSync(STORE_PATH, originalStoreContent, 'utf-8');
    } else if (fs.existsSync(STORE_PATH)) {
      fs.unlinkSync(STORE_PATH);
    }
  }
}

main().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});
