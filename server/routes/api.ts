import crypto from 'node:crypto';
import express, { Request, Response } from 'express';
import multer from 'multer';
import {
  Exam,
  ExamSession,
  PublishedExamQuestion,
  QuestionKey,
  Student,
  StudentAnswerValue,
  Teacher,
} from '../../src/types/sipena.ts';
import { ENV } from '../config/env.ts';
import {
  extractMaterialFromBuffer,
  generateAssessmentWithGemini,
} from '../integrations/gemini.ts';
import {
  AuthRequest,
  hashPassword,
  rateLimit,
  requireAuth,
  requireRoles,
  signLanToken,
  verifyPassword,
} from '../middleware/auth.ts';
import {
  createLanBackup,
  LanStoreData,
  readLanStore,
  restoreLanBackupFromPayload,
  runStoreTransaction,
} from '../services/localStore.ts';
import { analyzeLegacySource } from '../services/migrationService.ts';
import { computeExamGrade, GradeableQuestionItem } from '../services/scoringService.ts';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB max
  },
});

// Helper to shuffle array cleanly
function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// --- 1. Health Check ---
router.get('/health', (_req: Request, res: Response) => {
  const store = readLanStore();
  res.json({
    status: 'ok',
    service: 'SIPENA CBT',
    institution: 'SMP NEGERI 2 DARMARAJA',
    mode: 'hybrid-cloud-local',
    aiConfigured: Boolean(ENV.GEMINI_API_KEY),
    lanExamsCount: Object.keys(store.exams).length,
    lanSessionsCount: Object.keys(store.sessions).length,
    serverTimeMs: Date.now(),
  });
});

// --- 2. LAN & First-Run Admin Auth ---
router.get('/auth/bootstrap-status', (_req: Request, res: Response) => {
  const store = readLanStore();
  res.json({
    envAdminConfigured: Boolean(ENV.ADMIN_PASSCODE),
    localAdminClaimed: Boolean(store.adminPasscodeHash),
  });
});

router.post('/auth/claim-admin', rateLimit(20, 60_000), async (req: Request, res: Response) => {
  try {
    if (ENV.ADMIN_PASSCODE) {
      return res.status(409).json({
        error: 'Passcode administrator sudah ditetapkan melalui konfigurasi server.',
      });
    }
    const { passcode, displayName } = req.body as { passcode?: string; displayName?: string };
    if (!passcode || typeof passcode !== 'string' || passcode.trim().length < 6) {
      return res.status(400).json({ error: 'Passcode minimal 6 karakter.' });
    }

    const token = await runStoreTransaction((store) => {
      if (store.adminPasscodeHash) {
        throw new Error('ALREADY_CLAIMED');
      }
      store.adminPasscodeHash = hashPassword(passcode.trim());
      return signLanToken({
        uid: 'lan-admin',
        email: 'admin@smpn2darmaraja.local',
        displayName: (displayName || 'Administrator Server Lokal').slice(0, 120),
        role: 'admin',
      });
    });

    res.json({ token, role: 'admin', displayName: displayName || 'Administrator Server Lokal' });
  } catch (err: any) {
    if (err?.message === 'ALREADY_CLAIMED') {
      return res.status(409).json({ error: 'Akun administrator lokal sudah diklaim.' });
    }
    res.status(500).json({ error: 'Gagal melakukan klaim administrator.' });
  }
});

router.post('/auth/lan-login', rateLimit(40, 60_000), async (req: Request, res: Response) => {
  const { mode, identifier, secret, examId, examToken } = req.body as {
    mode?: 'staff' | 'peserta';
    identifier?: string;
    secret?: string;
    examId?: string;
    examToken?: string;
  };

  const store = readLanStore();

  if (mode === 'peserta') {
    const cleanNum = String(identifier || '').trim();
    if (!cleanNum) {
      return res.status(400).json({ error: 'Nomor peserta atau NISN wajib diisi.' });
    }
    const student = Object.values(store.students).find(
      (s) =>
        !s.deleted &&
        s.active &&
        (s.participantNumber.toLowerCase() === cleanNum.toLowerCase() ||
          (s.nisn && s.nisn.toLowerCase() === cleanNum.toLowerCase()))
    );
    if (!student) {
      return res.status(401).json({
        error: 'Nomor peserta tidak ditemukan pada server lokal. Pastikan data siswa telah disinkronkan.',
      });
    }
    if (examId) {
      const bundle = store.exams[examId];
      if (!bundle || bundle.exam.status !== 'active') {
        return res.status(403).json({ error: 'Ujian belum aktif atau tidak ditemukan.' });
      }
      if (bundle.exam.tokenRequired) {
        const entered = String(examToken || '').trim().toUpperCase();
        if (!entered || entered !== bundle.tokenCode.toUpperCase()) {
          return res.status(403).json({ error: 'Token ujian tidak sesuai.' });
        }
      }
    }

    const uid = `lan-stu-${student.participantNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const token = signLanToken({
      uid,
      email: `${student.participantNumber}@peserta.smpn2darmaraja.local`,
      displayName: student.fullName,
      role: 'peserta',
    });

    return res.json({
      token,
      actor: {
        uid,
        displayName: student.fullName,
        role: 'peserta',
        participantNumber: student.participantNumber,
        className: student.className,
        studentId: student.id,
      },
    });
  }

  // Staff login (Admin / Wakakur / Guru)
  const cleanUser = String(identifier || 'admin').trim().toLowerCase();
  const cleanSecret = String(secret || '').trim();
  if (!cleanSecret) {
    return res.status(400).json({ error: 'Kata sandi / passcode wajib diisi.' });
  }

  // Check ENV.ADMIN_PASSCODE first (overrides claimed hash)
  if (cleanUser === 'admin' && ENV.ADMIN_PASSCODE) {
    const envBuf = Buffer.from(ENV.ADMIN_PASSCODE);
    const inputBuf = Buffer.from(cleanSecret);
    if (envBuf.length === inputBuf.length && crypto.timingSafeEqual(envBuf, inputBuf)) {
      const token = signLanToken({
        uid: 'lan-admin',
        email: 'admin@smpn2darmaraja.local',
        displayName: 'Administrator Server Sekolah',
        role: 'admin',
      });
      return res.json({
        token,
        actor: {
          uid: 'lan-admin',
          displayName: 'Administrator Server Sekolah',
          role: 'admin',
        },
      });
    }
    return res.status(401).json({ error: 'Passcode administrator tidak sesuai.' });
  }

  if (cleanUser === 'admin' && store.adminPasscodeHash) {
    if (verifyPassword(cleanSecret, store.adminPasscodeHash.hash, store.adminPasscodeHash.salt)) {
      const token = signLanToken({
        uid: 'lan-admin',
        email: 'admin@smpn2darmaraja.local',
        displayName: 'Administrator Server Sekolah',
        role: 'admin',
      });
      return res.json({
        token,
        actor: {
          uid: 'lan-admin',
          displayName: 'Administrator Server Sekolah',
          role: 'admin',
        },
      });
    }
    return res.status(401).json({ error: 'Passcode administrator lokal tidak sesuai.' });
  }

  const lanUser = store.users[cleanUser];
  if (lanUser && lanUser.active && verifyPassword(cleanSecret, lanUser.passwordHash, lanUser.salt)) {
    const token = signLanToken({
      uid: lanUser.uid,
      email: `${lanUser.username}@smpn2darmaraja.local`,
      displayName: lanUser.displayName,
      role: lanUser.role,
    });
    return res.json({
      token,
      actor: {
        uid: lanUser.uid,
        displayName: lanUser.displayName,
        role: lanUser.role,
      },
    });
  }

  return res.status(401).json({ error: 'Kredensial server lokal tidak valid.' });
});

router.get('/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ actor: req.actor });
});

// Manage LAN Staff accounts (Admin only)
router.post(
  '/lan/users',
  requireAuth,
  requireRoles(['admin']),
  async (req: AuthRequest, res: Response) => {
    const { username, displayName, role, password } = req.body as {
      username?: string;
      displayName?: string;
      role?: 'admin' | 'wakakur' | 'guru';
      password?: string;
    };
    if (!username || !displayName || !password || password.length < 6) {
      return res.status(400).json({ error: 'Username, nama, dan password (min 6 karakter) wajib diisi.' });
    }
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const safeRole = role === 'admin' || role === 'wakakur' ? role : 'guru';
    const { hash, salt } = hashPassword(password);
    const uid = `lan-${cleanUsername}`;

    await runStoreTransaction((store) => {
      store.users[cleanUsername] = {
        uid,
        username: cleanUsername,
        displayName: displayName.trim().slice(0, 140),
        role: safeRole,
        passwordHash: hash,
        salt,
        active: true,
      };
    });

    res.json({ ok: true, uid, username: cleanUsername, role: safeRole });
  }
);

// --- 3. AI Question Builder Routes (Server-Side Gemini API) ---
router.post(
  '/ai/parse-material',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  rateLimit(30, 60_000),
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Berkas materi belum diunggah.' });
      }
      const extracted = await extractMaterialFromBuffer(
        req.file.originalname,
        req.file.mimetype,
        req.file.buffer
      );
      res.json(extracted);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Gagal membaca berkas materi.' });
    }
  }
);

router.post(
  '/ai/generate-questions',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  rateLimit(20, 60_000),
  async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body;
      if (!body.subjectName || !body.topic) {
        return res.status(400).json({ error: 'Mata pelajaran dan materi pokok wajib diisi.' });
      }
      const result = await generateAssessmentWithGemini({
        subjectName: String(body.subjectName),
        gradeLevel: String(body.gradeLevel || 'VII'),
        semesterName: String(body.semesterName || 'Ganjil'),
        academicYearName: String(body.academicYearName || '2026/2027'),
        topic: String(body.topic),
        chapter: String(body.chapter || ''),
        learningObjective: String(body.learningObjective || ''),
        questionCount: Number(body.questionCount || 5),
        questionTypes: Array.isArray(body.questionTypes) ? body.questionTypes : ['pg'],
        difficulty: body.difficulty || 'sedang',
        timeAllocationMinutes: Number(body.timeAllocationMinutes || 60),
        materialText: body.materialText ? String(body.materialText) : undefined,
        inlineBinary: body.inlineBinary,
      });
      res.json(result);
    } catch (error: any) {
      console.error('Gemini generation error:', error);
      const status = String(error?.message || '').includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({
        error:
          error?.message ||
          'Gagal menyusun soal dengan Gemini AI. Gunakan editor manual atau periksa konfigurasi API key.',
      });
    }
  }
);

// --- 4. Hybrid Cloud-Local Sync & LAN CBT Engine ---
router.post(
  '/lan/sync-exam',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  async (req: AuthRequest, res: Response) => {
    const { exam, tokenCode, questions, privateKeys, students } = req.body as {
      exam?: Exam;
      tokenCode?: string;
      questions?: PublishedExamQuestion[];
      privateKeys?: Record<string, QuestionKey>;
      students?: Student[];
    };

    if (!exam || !exam.id || !Array.isArray(questions)) {
      return res.status(400).json({ error: 'Data ujian dan butir soal tidak lengkap.' });
    }

    await runStoreTransaction((store) => {
      store.exams[exam.id] = {
        exam,
        tokenCode: String(tokenCode || 'SIPENA'),
        questions,
        privateKeys: privateKeys || {},
        syncedAt: new Date().toISOString(),
      };
      if (Array.isArray(students)) {
        for (const st of students) {
          if (st.id) {
            store.students[st.id] = st;
          }
        }
      }
      store.syncEvents.unshift({
        id: `sync-${crypto.randomUUID().slice(0, 8)}`,
        entityType: 'exam',
        entityId: exam.id,
        direction: 'cloud_to_lan',
        status: 'synced',
        message: `Ujian "${exam.title}" (${questions.length} soal) disinkronkan ke server LAN.`,
        createdAt: new Date().toISOString(),
      });
      store.syncEvents = store.syncEvents.slice(0, 100);
    });

    res.json({ ok: true, examId: exam.id, questionCount: questions.length });
  }
);

router.post(
  '/lan/sync-students',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  async (req: AuthRequest, res: Response) => {
    const { students } = req.body as { students?: Student[] };
    if (!Array.isArray(students)) {
      return res.status(400).json({ error: 'Daftar peserta didik tidak valid.' });
    }
    await runStoreTransaction((store) => {
      for (const st of students) {
        if (st.id) store.students[st.id] = st;
      }
    });
    res.json({ ok: true, count: students.length });
  }
);

router.post(
  '/lan/sync-teachers',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  async (req: AuthRequest, res: Response) => {
    const { teachers } = req.body as { teachers?: Teacher[] };
    if (!Array.isArray(teachers)) {
      return res.status(400).json({ error: 'Daftar guru tidak valid.' });
    }
    await runStoreTransaction((store) => {
      if (!store.teachers) store.teachers = {};
      for (const tch of teachers) {
        if (tch.id) store.teachers[tch.id] = tch;
      }
    });
    res.json({ ok: true, count: teachers.length });
  }
);

router.get('/lan/exams/active', (_req: Request, res: Response) => {
  const store = readLanStore();
  // Strip privateKeys and tokenCode! Never leak keys or tokens to students.
  const activeExams = Object.values(store.exams)
    .filter((b) => b.exam.status === 'active')
    .map((b) => ({
      ...b.exam,
      questionCount: b.questions.length,
    }));
  res.json({ exams: activeExams, serverTimeMs: Date.now() });
});

router.post('/lan/cbt/start', requireAuth, async (req: AuthRequest, res: Response) => {
  const { examId, tokenCode, participantNumber, studentName, className } = req.body as {
    examId?: string;
    tokenCode?: string;
    participantNumber?: string;
    studentName?: string;
    className?: string;
  };

  if (!examId) {
    return res.status(400).json({ error: 'ID ujian wajib diisi.' });
  }

  const store = readLanStore();
  const bundle = store.exams[examId];
  if (!bundle) {
    return res.status(404).json({ error: 'Ujian tidak tersedia pada server lokal.' });
  }
  if (bundle.exam.status !== 'active') {
    return res.status(403).json({ error: 'Ujian tidak dalam status aktif.' });
  }
  if (bundle.exam.tokenRequired) {
    const entered = String(tokenCode || '').trim().toUpperCase();
    if (!entered || entered !== bundle.tokenCode.toUpperCase()) {
      return res.status(403).json({ error: 'Token ujian tidak valid.' });
    }
  }

  const actor = req.actor!;
  const sessionKey = `${examId}__${actor.uid}`;

  const result = await runStoreTransaction((draft) => {
    const existing = draft.sessions[sessionKey];
    if (existing) {
      if (existing.status !== 'in_progress') {
        throw new Error('ALREADY_FINISHED');
      }
      // Recover active session seamlessly
      const orderedQuestions = buildOrderedQuestions(bundle.questions, existing.questionOrder, bundle.exam.shuffleOptions, sessionKey);
      return { session: existing, questions: orderedQuestions, recovered: true };
    }

    const baseIds = bundle.questions.map((q) => q.id);
    const questionOrder = bundle.exam.shuffleQuestions ? shuffleArray(baseIds) : baseIds;
    const now = Date.now();
    const serverDeadlineMs = now + bundle.exam.durationMinutes * 60_000;
    const maxScore = bundle.questions.reduce((acc, q) => acc + (Number(q.weight) || 1), 0);

    const newSession: ExamSession = {
      id: sessionKey,
      examId,
      examTitle: bundle.exam.title,
      studentUid: actor.uid,
      participantNumber: participantNumber || actor.uid,
      studentName: studentName || actor.displayName,
      className: className || '-',
      status: 'in_progress',
      startedAtMs: now,
      serverDeadlineMs,
      questionOrder,
      answers: {},
      flaggedQuestions: [],
      objectiveScore: 0,
      essayScore: 0,
      totalScore: 0,
      maxScore,
      finalGrade: 0,
      gradingStatus: 'pending',
      lastSyncedAt: new Date().toISOString(),
    };

    draft.sessions[sessionKey] = newSession;
    const orderedQuestions = buildOrderedQuestions(bundle.questions, questionOrder, bundle.exam.shuffleOptions, sessionKey);
    return { session: newSession, questions: orderedQuestions, recovered: false };
  }).catch((err: any) => {
    if (err?.message === 'ALREADY_FINISHED') {
      res.status(409).json({ error: 'Ujian sudah diselesaikan atau dikunci.' });
      return null;
    }
    throw err;
  });

  if (!result) return;
  res.json({ ...result, serverTimeMs: Date.now() });
});

function buildOrderedQuestions(
  questions: PublishedExamQuestion[],
  orderIds: string[],
  shuffleOptions: boolean,
  seedKey: string
): PublishedExamQuestion[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return orderIds
    .map((id) => byId.get(id))
    .filter((q): q is PublishedExamQuestion => Boolean(q))
    .map((q) => {
      if (!shuffleOptions || (q.questionType !== 'pg' && q.questionType !== 'pg_kompleks')) {
        return q;
      }
      // Deterministic Fisher-Yates per session+question so recovery preserves option order
      const opts = [...q.options];
      const hash = crypto.createHash('sha256').update(`${seedKey}:${q.id}`).digest();
      for (let i = opts.length - 1; i > 0; i -= 1) {
        const j = hash[i % hash.length] % (i + 1);
        [opts[i], opts[j]] = [opts[j], opts[i]];
      }
      return { ...q, options: opts };
    });
}

router.post('/lan/cbt/answer', requireAuth, async (req: AuthRequest, res: Response) => {
  const { sessionId, questionId, answer, idempotencyKey } = req.body as {
    sessionId?: string;
    questionId?: string;
    answer?: StudentAnswerValue;
    idempotencyKey?: string;
  };

  if (!sessionId || !questionId || !idempotencyKey) {
    return res.status(400).json({ error: 'sessionId, questionId, dan idempotencyKey wajib diisi.' });
  }

  try {
    const out = await runStoreTransaction((store) => {
      const session = store.sessions[sessionId];
      if (!session) throw new Error('SESSION_NOT_FOUND');
      if (session.studentUid !== req.actor!.uid && req.actor!.role === 'peserta') {
        throw new Error('FORBIDDEN');
      }
      if (session.status !== 'in_progress') {
        throw new Error('SESSION_LOCKED');
      }
      if (Date.now() > session.serverDeadlineMs + 10_000) {
        throw new Error('TIME_EXPIRED');
      }

      // Idempotency guard: prevent duplicate processing on LAN reconnect retries
      if (store.idempotencyIndex[idempotencyKey]) {
        return { duplicate: true, savedAtMs: store.idempotencyIndex[idempotencyKey] };
      }

      const now = Date.now();
      session.answers[questionId] = answer ?? '';
      session.lastSyncedAt = new Date(now).toISOString();
      store.idempotencyIndex[idempotencyKey] = now;
      store.answerHistory.push({
        sessionId,
        questionId,
        idempotencyKey,
        answer: answer ?? '',
        savedAtMs: now,
      });
      if (store.answerHistory.length > 5000) {
        store.answerHistory = store.answerHistory.slice(-3000);
      }
      return { duplicate: false, savedAtMs: now };
    });

    res.json({ ok: true, ...out, serverTimeMs: Date.now() });
  } catch (err: any) {
    if (err?.message === 'SESSION_NOT_FOUND') return res.status(404).json({ error: 'Sesi tidak ditemukan.' });
    if (err?.message === 'FORBIDDEN') return res.status(403).json({ error: 'Akses sesi ditolak.' });
    if (err?.message === 'SESSION_LOCKED') return res.status(409).json({ error: 'Ujian telah dikunci.' });
    if (err?.message === 'TIME_EXPIRED') return res.status(409).json({ error: 'Waktu ujian server telah berakhir.' });
    res.status(500).json({ error: 'Gagal menyimpan jawaban.' });
  }
});

router.post('/lan/cbt/flag', requireAuth, async (req: AuthRequest, res: Response) => {
  const { sessionId, questionId, flagged } = req.body as {
    sessionId?: string;
    questionId?: string;
    flagged?: boolean;
  };
  if (!sessionId || !questionId) {
    return res.status(400).json({ error: 'Parameter tidak lengkap.' });
  }
  await runStoreTransaction((store) => {
    const session = store.sessions[sessionId];
    if (!session || session.status !== 'in_progress') return;
    if (session.studentUid !== req.actor!.uid && req.actor!.role === 'peserta') return;
    const set = new Set(session.flaggedQuestions || []);
    if (flagged) set.add(questionId);
    else set.delete(questionId);
    session.flaggedQuestions = Array.from(set);
  });
  res.json({ ok: true });
});

router.post('/lan/cbt/finish', requireAuth, async (req: AuthRequest, res: Response) => {
  const { sessionId } = req.body as { sessionId?: string };
  if (!sessionId) return res.status(400).json({ error: 'sessionId wajib diisi.' });

  const session = await runStoreTransaction((store) => {
    const s = store.sessions[sessionId];
    if (!s) throw new Error('SESSION_NOT_FOUND');
    if (s.studentUid !== req.actor!.uid && req.actor!.role === 'peserta') {
      throw new Error('FORBIDDEN');
    }
    const bundle = store.exams[s.examId];
    if (bundle) {
      const gradeItems: GradeableQuestionItem[] = bundle.questions.map((q) => {
        const key = bundle.privateKeys[q.id];
        return {
          id: q.id,
          questionType: q.questionType,
          weight: q.weight,
          scoringMethod: q.scoringMethod,
          answerKey: key?.answerKey || '',
          complexKeys: key?.complexKeys,
          acceptedAnswers: key?.acceptedAnswers,
          matchingKeys: key?.matchingKeys,
        };
      });
      const result = computeExamGrade(gradeItems, s.answers, s.essayScore || 0);
      const hasEssay = bundle.questions.some((q) => q.questionType === 'uraian');
      s.objectiveScore = result.objectiveScore;
      s.maxScore = result.maxTotalScore;
      s.totalScore = Number((result.objectiveScore + (s.essayScore || 0)).toFixed(2));
      s.finalGrade = result.finalGradeWithEssay(s.essayScore || 0);
      s.gradingStatus = hasEssay ? 'auto_graded' : 'completed';
    }
    s.status = 'submitted';
    s.submittedAtMs = Date.now();
    s.lastSyncedAt = new Date().toISOString();
    return s;
  }).catch((err: any) => {
    if (err?.message === 'SESSION_NOT_FOUND') {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return null;
    }
    if (err?.message === 'FORBIDDEN') {
      res.status(403).json({ error: 'Akses sesi ditolak.' });
      return null;
    }
    throw err;
  });

  if (!session) return;
  res.json({ ok: true, session });
});

router.get(
  '/lan/sessions',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  (_req: AuthRequest, res: Response) => {
    const store = readLanStore();
    res.json({
      sessions: Object.values(store.sessions),
      students: Object.values(store.students || {}),
      teachers: Object.values(store.teachers || {}),
      syncEvents: store.syncEvents,
      backups: store.backups,
      exams: Object.values(store.exams).map((b) => ({
        exam: b.exam,
        tokenCode: b.tokenCode,
        questionCount: b.questions.length,
        syncedAt: b.syncedAt,
      })),
    });
  }
);

router.post(
  '/lan/grade-essay',
  requireAuth,
  requireRoles(['admin', 'wakakur', 'guru']),
  async (req: AuthRequest, res: Response) => {
    const { sessionId, essayScore } = req.body as { sessionId?: string; essayScore?: number };
    if (!sessionId || typeof essayScore !== 'number' || essayScore < 0) {
      return res.status(400).json({ error: 'sessionId dan skor uraian valid wajib diisi.' });
    }
    const updated = await runStoreTransaction((store) => {
      const s = store.sessions[sessionId];
      if (!s) throw new Error('NOT_FOUND');
      s.essayScore = essayScore;
      s.totalScore = Number((s.objectiveScore + essayScore).toFixed(2));
      s.finalGrade = s.maxScore > 0 ? Number(((s.totalScore / s.maxScore) * 100).toFixed(2)) : 0;
      s.gradingStatus = 'completed';
      return s;
    }).catch(() => null);

    if (!updated) return res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
    res.json({ ok: true, session: updated });
  }
);

// --- 5. Backup & Restore ---
router.get(
  '/lan/backup/export',
  requireAuth,
  requireRoles(['admin']),
  (_req: AuthRequest, res: Response) => {
    const store = readLanStore();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sipena-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(store, null, 2));
  }
);

router.post(
  '/lan/backup',
  requireAuth,
  requireRoles(['admin', 'wakakur']),
  async (req: AuthRequest, res: Response) => {
    const { backupType, notes } = req.body as { backupType?: 'auto' | 'manual'; notes?: string };
    const log = createLanBackup(
      req.actor!.uid,
      backupType === 'auto' ? 'auto' : 'manual',
      notes || 'Backup database server lokal SIPENA CBT'
    );
    await runStoreTransaction((store) => {
      store.backups.unshift(log);
      store.backups = store.backups.slice(0, 50);
    });
    res.json({ ok: true, backup: log });
  }
);

router.post(
  '/lan/restore',
  requireAuth,
  requireRoles(['admin']),
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      let payload: LanStoreData;
      if (req.file) {
        payload = JSON.parse(req.file.buffer.toString('utf-8')) as LanStoreData;
      } else if (req.body && typeof req.body === 'object' && req.body.data) {
        payload = req.body.data as LanStoreData;
      } else {
        return res.status(400).json({ error: 'Berkas cadangan JSON tidak valid.' });
      }
      const restored = restoreLanBackupFromPayload(payload);
      res.json({ ok: true, ...restored });
    } catch {
      res.status(400).json({ error: 'Format berkas pemulihan rusak atau tidak sesuai.' });
    }
  }
);

// --- 6. Legacy App Migration Routes ---
router.post(
  '/migration/analyze',
  requireAuth,
  requireRoles(['admin', 'wakakur']),
  upload.single('file'),
  (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Berkas sumber aplikasi lama belum diunggah.' });
      }
      const report = analyzeLegacySource(req.file.originalname, req.file.buffer, req.actor!.uid);
      res.json(report);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Gagal menganalisis berkas migrasi.' });
    }
  }
);

export default router;
