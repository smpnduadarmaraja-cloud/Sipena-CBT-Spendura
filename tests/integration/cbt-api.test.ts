import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import apiRouter from '../../server/routes/api.ts';

export async function startEphemeralTestServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export async function runCbtIntegrationTests() {
  const srv = await startEphemeralTestServer();
  try {
    // 1. Health check
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { institution: string; status: string };
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.institution, 'SMP NEGERI 2 DARMARAJA');

    // 2. Unauthenticated sync must fail 401
    const unauthSync = await fetch(`${srv.baseUrl}/api/lan/sync-exam`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthSync.status, 401);

    // 3. Claim admin (or login if already configured)
    const claimRes = await fetch(`${srv.baseUrl}/api/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'TestAdmin2026!', displayName: 'Admin Uji' }),
    });
    assert.equal(claimRes.status, 200);
    const { token: adminToken } = (await claimRes.json()) as { token: string };
    assert.ok(adminToken);

    // 4. Duplicate claim must be rejected 409
    const dupClaim = await fetch(`${srv.baseUrl}/api/auth/claim-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'HackAdmin999!' }),
    });
    assert.equal(dupClaim.status, 409);

    // 5. Sync exam + student to LAN store
    const examId = 'exam-int-1';
    const syncRes = await fetch(`${srv.baseUrl}/api/lan/sync-exam`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        exam: {
          id: examId,
          packageId: 'pkg-1',
          packageVersion: 1,
          title: 'Ujian Integrasi IPA',
          subjectName: 'IPA',
          gradeLevel: 'VII',
          targetClasses: ['VII-A'],
          startTime: new Date().toISOString(),
          endTime: new Date(Date.now() + 3600_000).toISOString(),
          durationMinutes: 60,
          shuffleQuestions: true,
          shuffleOptions: true,
          tokenRequired: true,
          status: 'active',
          ownerId: 'lan-admin',
        },
        tokenCode: 'IPA2026',
        questions: [
          {
            id: 'q-int-1',
            questionType: 'pg',
            stem: 'Satuan SI untuk panjang adalah...',
            options: [
              { label: 'A', text: 'Kilogram' },
              { label: 'B', text: 'Meter' },
              { label: 'C', text: 'Sekon' },
            ],
            weight: 2,
            scoringMethod: 'standard',
          },
          {
            id: 'q-int-2',
            questionType: 'uraian',
            stem: 'Jelaskan metode ilmiah!',
            options: [],
            weight: 4,
            scoringMethod: 'standard',
          },
        ],
        privateKeys: {
          'q-int-1': { questionId: 'q-int-1', answerKey: 'B', explanation: 'SI panjang = meter', ownerId: 'lan-admin' },
        },
        students: [
          {
            id: 'stu-int-1',
            participantNumber: '2607001',
            nisn: '0011223344',
            fullName: 'Siti Aminah',
            className: 'VII-A',
            active: true,
          },
        ],
      }),
    });
    assert.equal(syncRes.status, 200);

    // 6. Active exam listing must NOT expose tokenCode or privateKeys
    const activeRes = await fetch(`${srv.baseUrl}/api/lan/exams/active`);
    const activeText = await activeRes.text();
    assert.equal(activeRes.status, 200);
    assert.ok(!activeText.includes('IPA2026'), 'Token must never leak on active exams listing');
    assert.ok(!activeText.includes('privateKeys'), 'Private keys must never leak');

    // 7. Student LAN login
    const stuLogin = await fetch(`${srv.baseUrl}/api/auth/lan-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'peserta', identifier: '2607001' }),
    });
    assert.equal(stuLogin.status, 200);
    const { token: studentToken } = (await stuLogin.json()) as { token: string };

    // 8. Student cannot access staff endpoint (/api/lan/sessions -> 403)
    const forbiddenSessions = await fetch(`${srv.baseUrl}/api/lan/sessions`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(forbiddenSessions.status, 403);

    // 9. Start exam with wrong token -> 403, then right token -> 200
    const badStart = await fetch(`${srv.baseUrl}/api/lan/cbt/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({ examId, tokenCode: 'SALAH' }),
    });
    assert.equal(badStart.status, 403);

    const goodStart = await fetch(`${srv.baseUrl}/api/lan/cbt/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${studentToken}`,
      },
      body: JSON.stringify({
        examId,
        tokenCode: 'IPA2026',
        participantNumber: '2607001',
        studentName: 'Siti Aminah',
        className: 'VII-A',
      }),
    });
    assert.equal(goodStart.status, 200);
    const startJson = (await goodStart.json()) as {
      session: { id: string };
      recovered: boolean;
    };
    assert.equal(startJson.recovered, false);

    // 10. Idempotent answer autosave + duplicate detection
    const ansPayload = {
      sessionId: startJson.session.id,
      questionId: 'q-int-1',
      answer: 'B',
      idempotencyKey: 'idem-key-001',
    };
    const ans1 = await fetch(`${srv.baseUrl}/api/lan/cbt/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify(ansPayload),
    });
    const ans1Json = (await ans1.json()) as { duplicate: boolean };
    assert.equal(ans1Json.duplicate, false);

    const ans2 = await fetch(`${srv.baseUrl}/api/lan/cbt/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify(ansPayload),
    });
    const ans2Json = (await ans2.json()) as { duplicate: boolean };
    assert.equal(ans2Json.duplicate, true);

    // 11. Finish & auto-grade objective + teacher essay grade
    const finishRes = await fetch(`${srv.baseUrl}/api/lan/cbt/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ sessionId: startJson.session.id }),
    });
    const finishJson = (await finishRes.json()) as {
      session: { objectiveScore: number; maxScore: number; finalGrade: number; status: string };
    };
    assert.equal(finishJson.session.status, 'submitted');
    assert.equal(finishJson.session.objectiveScore, 2);
    assert.equal(finishJson.session.maxScore, 6);

    const essayRes = await fetch(`${srv.baseUrl}/api/lan/grade-essay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ sessionId: startJson.session.id, essayScore: 4 }),
    });
    const essayJson = (await essayRes.json()) as { session: { finalGrade: number; gradingStatus: string } };
    assert.equal(essayJson.session.finalGrade, 100);
    assert.equal(essayJson.session.gradingStatus, 'completed');

    return { passed: true, checks: 11 };
  } finally {
    await srv.close();
  }
}
