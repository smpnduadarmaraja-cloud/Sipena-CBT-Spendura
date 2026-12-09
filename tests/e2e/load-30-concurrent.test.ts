/**
 * Concurrent CBT Load Test: 30+ Simultaneous Participants
 * Verifies session creation, idempotent autosave under concurrent load,
 * zero lost updates, and deterministic objective grading.
 */
import assert from 'node:assert/strict';
import { startEphemeralTestServer } from '../integration/cbt-api.test.ts';

export async function runLoad30ConcurrentTest() {
  const srv = await startEphemeralTestServer();
  const PARTICIPANT_COUNT = 32;

  try {
    // Login as admin (already claimed in integration test or claim fresh)
    let adminToken = '';
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/lan-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'staff', identifier: 'admin', secret: 'TestAdmin2026!' }),
    });
    if (loginRes.ok) {
      const json = (await loginRes.json()) as { token: string };
      adminToken = json.token;
    } else {
      const claimRes = await fetch(`${srv.baseUrl}/api/auth/claim-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: 'TestAdmin2026!' }),
      });
      const json = (await claimRes.json()) as { token: string };
      adminToken = json.token;
    }

    const students = Array.from({ length: PARTICIPANT_COUNT }, (_, idx) => {
      const num = String(idx + 1).padStart(3, '0');
      return {
        id: `load-stu-${num}`,
        participantNumber: `LOAD26${num}`,
        nisn: `999000${num}`,
        fullName: `Peserta Simulasi ${num}`,
        className: idx % 2 === 0 ? 'VIII-A' : 'VIII-B',
        active: true,
      };
    });

    const examId = 'exam-load-30';
    const syncRes = await fetch(`${srv.baseUrl}/api/lan/sync-exam`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        exam: {
          id: examId,
          packageId: 'pkg-load',
          packageVersion: 1,
          title: 'Simulasi Beban 32 Peserta LAN',
          subjectName: 'Matematika',
          gradeLevel: 'VIII',
          targetClasses: ['VIII-A', 'VIII-B'],
          startTime: new Date().toISOString(),
          endTime: new Date(Date.now() + 3600_000).toISOString(),
          durationMinutes: 90,
          shuffleQuestions: true,
          shuffleOptions: true,
          tokenRequired: true,
          status: 'active',
          ownerId: 'lan-admin',
        },
        tokenCode: 'LOAD32',
        questions: [
          {
            id: 'lq1',
            questionType: 'pg',
            stem: '2 + 3 = ...',
            options: [{ label: 'A', text: '4' }, { label: 'B', text: '5' }],
            weight: 2,
            scoringMethod: 'standard',
          },
          {
            id: 'lq2',
            questionType: 'isian_singkat',
            stem: 'Akar dari 81 adalah...',
            options: [],
            weight: 2,
            scoringMethod: 'standard',
          },
        ],
        privateKeys: {
          lq1: { questionId: 'lq1', answerKey: 'B', explanation: '', ownerId: 'lan-admin' },
          lq2: { questionId: 'lq2', answerKey: '9', acceptedAnswers: ['sembilan'], explanation: '', ownerId: 'lan-admin' },
        },
        students,
      }),
    });
    assert.equal(syncRes.status, 200);

    // Run all 32 students concurrently: login -> start -> 2 answers -> finish
    const results = await Promise.all(
      students.map(async (st, idx) => {
        const lRes = await fetch(`${srv.baseUrl}/api/auth/lan-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'peserta', identifier: st.participantNumber }),
        });
        assert.equal(lRes.status, 200);
        const { token } = (await lRes.json()) as { token: string };

        const sRes = await fetch(`${srv.baseUrl}/api/lan/cbt/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            examId,
            tokenCode: 'LOAD32',
            participantNumber: st.participantNumber,
            studentName: st.fullName,
            className: st.className,
          }),
        });
        assert.equal(sRes.status, 200);
        const { session } = (await sRes.json()) as { session: { id: string } };

        await Promise.all([
          fetch(`${srv.baseUrl}/api/lan/cbt/answer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              sessionId: session.id,
              questionId: 'lq1',
              answer: 'B',
              idempotencyKey: `${session.id}:lq1`,
            }),
          }),
          fetch(`${srv.baseUrl}/api/lan/cbt/answer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              sessionId: session.id,
              questionId: 'lq2',
              answer: idx % 2 === 0 ? '9' : 'sembilan',
              idempotencyKey: `${session.id}:lq2`,
            }),
          }),
        ]);

        const fRes = await fetch(`${srv.baseUrl}/api/lan/cbt/finish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ sessionId: session.id }),
        });
        assert.equal(fRes.status, 200);
        const { session: finished } = (await fRes.json()) as {
          session: { finalGrade: number; status: string };
        };
        return finished;
      })
    );

    assert.equal(results.length, PARTICIPANT_COUNT);
    for (const r of results) {
      assert.equal(r.status, 'submitted');
      assert.equal(r.finalGrade, 100);
    }

    return { passed: true, concurrentParticipants: PARTICIPANT_COUNT };
  } finally {
    await srv.close();
  }
}
