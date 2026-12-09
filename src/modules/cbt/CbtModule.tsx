import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  Link2,
  Lock,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import {
  listPublishedExamQuestions,
  publishExamWithSnapshot,
  saveExamSessionDoc,
  updateExamStatus,
  verifyExamTokenInFirestore,
} from '../../services/firestoreData';
import {
  AppSettings,
  AssessmentPackage,
  Exam,
  ExamSession,
  PublishedExamQuestion,
  QuestionKey,
  QuestionWithKey,
  SchoolClass,
  Student,
  StudentAnswerValue,
  UserRole,
} from '../../types/sipena';

interface CbtModuleProps {
  role: UserRole;
  authMode: 'cloud' | 'lan';
  currentUserUid: string;
  currentUserName: string;
  participantNumber?: string;
  className?: string;
  appSettings?: AppSettings | null;
  packages: AssessmentPackage[];
  questions: QuestionWithKey[];
  classes: SchoolClass[];
  students: Student[];
  exams: Exam[];
  sessions: ExamSession[];
  initialLanExamId?: string;
  onReload: () => Promise<void>;
}

export const CbtModule: React.FC<CbtModuleProps> = ({
  role,
  authMode,
  currentUserUid,
  currentUserName,
  participantNumber,
  className,
  appSettings,
  packages,
  questions,
  classes,
  students,
  exams,
  sessions,
  initialLanExamId,
  onReload,
}) => {
  const isStaff = role === 'admin' || role === 'wakakur' || role === 'guru';

  // --- Staff Exam Creation State ---
  const publishedPackages = useMemo(
    () => packages.filter((p) => p.status === 'published'),
    [packages]
  );
  const [selectedPkgId, setSelectedPkgId] = useState(publishedPackages[0]?.id || '');
  const [examTitle, setExamTitle] = useState('');
  const [targetClasses, setTargetClasses] = useState<string[]>(['VII-A']);
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [tokenCode, setTokenCode] = useState('DARM26');
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffMsg, setStaffMsg] = useState('');

  // --- Student Exam Runner State ---
  const [enteredToken, setEnteredToken] = useState('');
  const [activeSession, setActiveSession] = useState<ExamSession | null>(null);
  const [runnerQuestions, setRunnerQuestions] = useState<PublishedExamQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, StudentAnswerValue>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [pendingSyncIds, setPendingSyncIds] = useState<string[]>([]);
  const [syncStatusText, setSyncStatusText] = useState('Tersimpan di server');
  const [networkOffline, setNetworkOffline] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [studentError, setStudentError] = useState('');
  const [finishedSession, setFinishedSession] = useState<ExamSession | null>(null);

  const idempotencySeq = useRef(0);

  // Timer tick synced to serverDeadlineMs
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'in_progress') {
      setRemainingSeconds(null);
      return;
    }
    const tick = () => {
      const diffSec = Math.max(0, Math.floor((activeSession.serverDeadlineMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);
      if (diffSec === 0) {
        handleFinishExam();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeSession?.id, activeSession?.status]);

  // Retry buffered answers every 10s if any pending offline answers exist
  useEffect(() => {
    if (!activeSession || pendingSyncIds.length === 0) return;
    const interval = setInterval(() => {
      flushPendingAnswers();
    }, 10_000);
    return () => clearInterval(interval);
  }, [activeSession, pendingSyncIds, answers]);

  const handlePublishExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const pkg = publishedPackages.find((p) => p.id === selectedPkgId) || publishedPackages[0];
    if (!pkg) {
      setStaffMsg('Terbitkan minimal 1 Paket Asesmen terlebih dahulu.');
      return;
    }
    setStaffBusy(true);
    setStaffMsg('');
    try {
      const keysMap = new Map<string, QuestionKey>();
      questions.forEach((q) => {
        if (q.keyData) keysMap.set(q.id, q.keyData);
      });

      const title = examTitle.trim() || `Ujian ${pkg.title}`;
      const startTime = new Date().toISOString();
      const endTime = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

      const { examId, publishedQuestions, privateKeys } = await publishExamWithSnapshot(
        {
          packageId: pkg.id,
          packageVersion: pkg.version,
          title,
          subjectName: pkg.subjectName,
          gradeLevel: pkg.gradeLevel,
          targetClasses,
          startTime,
          endTime,
          durationMinutes: Number(durationMinutes) || pkg.durationMinutes,
          shuffleQuestions,
          shuffleOptions,
          tokenRequired: true,
          status: 'active',
          ownerId: currentUserUid,
        },
        tokenCode,
        pkg,
        keysMap
      );

      // Push snapshot & student roster to Local/LAN server so offline LAN CBT works immediately
      await apiFetch('/api/lan/sync-exam', {
        method: 'POST',
        body: JSON.stringify({
          exam: {
            id: examId,
            packageId: pkg.id,
            packageVersion: pkg.version,
            title,
            subjectName: pkg.subjectName,
            gradeLevel: pkg.gradeLevel,
            targetClasses,
            startTime,
            endTime,
            durationMinutes: Number(durationMinutes) || pkg.durationMinutes,
            shuffleQuestions,
            shuffleOptions,
            tokenRequired: true,
            status: 'active',
            ownerId: currentUserUid,
          },
          tokenCode: tokenCode.trim().toUpperCase(),
          questions: publishedQuestions,
          privateKeys,
          students,
        }),
      });

      setExamTitle('');
      await onReload();
      setStaffMsg(
        `Ujian "${title}" diterbitkan (Token: ${tokenCode.trim().toUpperCase()}) dan disinkronkan ke server LAN.`
      );
    } catch (err: any) {
      setStaffMsg(err?.message || 'Gagal menerbitkan ujian.');
    } finally {
      setStaffBusy(false);
    }
  };

  // --- Student Start / Recover Exam ---
  const handleStartExam = async (exam: Exam) => {
    setStudentError('');
    try {
      if (authMode === 'lan') {
        const res = await apiFetch<{
          session: ExamSession;
          questions: PublishedExamQuestion[];
          recovered: boolean;
        }>('/api/lan/cbt/start', {
          method: 'POST',
          body: JSON.stringify({
            examId: exam.id,
            tokenCode: enteredToken,
            participantNumber,
            studentName: currentUserName,
            className,
          }),
        });
        setActiveSession(res.session);
        setRunnerQuestions(res.questions);
        setAnswers(res.session.answers || {});
        setFlagged(res.session.flaggedQuestions || []);
        setCurrentIdx(0);
        setSyncStatusText(res.recovered ? 'Sesi dipulihkan dari server LAN' : 'Sesi aktif di server LAN');
        return;
      }

      // Cloud Mode (Firestore)
      if (exam.tokenRequired) {
        const valid = await verifyExamTokenInFirestore(exam.id, enteredToken);
        if (!valid) {
          setStudentError('Token ujian tidak valid atau belum dimasukkan.');
          return;
        }
      }

      const existing = sessions.find(
        (s) => s.examId === exam.id && s.studentUid === currentUserUid
      );
      const rawQuestions = await listPublishedExamQuestions(exam.id);
      if (rawQuestions.length === 0) {
        setStudentError('Soal ujian belum tersedia pada snapshot ujian.');
        return;
      }

      if (existing) {
        if (existing.status !== 'in_progress') {
          setFinishedSession(existing);
          return;
        }
        const byId = new Map(rawQuestions.map((q) => [q.id, q]));
        const ordered = (existing.questionOrder || [])
          .map((id) => byId.get(id))
          .filter((x): x is PublishedExamQuestion => Boolean(x));
        setActiveSession(existing);
        setRunnerQuestions(ordered.length > 0 ? ordered : rawQuestions);
        setAnswers(existing.answers || {});
        setFlagged(existing.flaggedQuestions || []);
        setSyncStatusText('Sesi ujian dipulihkan dari server');
        return;
      }

      const orderedIds = exam.shuffleQuestions
        ? [...rawQuestions].sort(() => Math.random() - 0.5).map((q) => q.id)
        : rawQuestions.map((q) => q.id);

      const now = Date.now();
      const newSession: ExamSession = {
        id: `${exam.id}_${currentUserUid}`,
        examId: exam.id,
        examTitle: exam.title,
        studentUid: currentUserUid,
        participantNumber: participantNumber || currentUserUid.slice(0, 10),
        studentName: currentUserName,
        className: className || '-',
        status: 'in_progress',
        startedAtMs: now,
        serverDeadlineMs: now + exam.durationMinutes * 60_000,
        questionOrder: orderedIds,
        answers: {},
        flaggedQuestions: [],
        objectiveScore: 0,
        essayScore: 0,
        totalScore: 0,
        maxScore: rawQuestions.reduce((acc, q) => acc + (Number(q.weight) || 1), 0),
        finalGrade: 0,
        gradingStatus: 'pending',
      };

      await saveExamSessionDoc(newSession);
      const byId = new Map(rawQuestions.map((q) => [q.id, q]));
      setActiveSession(newSession);
      setRunnerQuestions(orderedIds.map((id) => byId.get(id)!).filter(Boolean));
      setAnswers({});
      setFlagged([]);
      setSyncStatusText('Sesi dimulai · Terhubung ke server');
    } catch (err: any) {
      setStudentError(err?.message || 'Gagal memulai sesi ujian.');
    }
  };

  const persistAnswer = async (qId: string, val: StudentAnswerValue, nextAnswers: Record<string, StudentAnswerValue>) => {
    if (!activeSession) return;
    idempotencySeq.current += 1;
    const idempotencyKey = `${activeSession.id}:${qId}:${idempotencySeq.current}:${Date.now()}`;
    setSyncStatusText('Menyimpan ke server...');
    setPendingSyncIds((prev) => Array.from(new Set([...prev, qId])));

    try {
      if (authMode === 'lan') {
        await apiFetch('/api/lan/cbt/answer', {
          method: 'POST',
          body: JSON.stringify({
            sessionId: activeSession.id,
            questionId: qId,
            answer: val,
            idempotencyKey,
          }),
        });
      } else {
        await saveExamSessionDoc({
          ...activeSession,
          answers: nextAnswers,
          flaggedQuestions: flagged,
        });
      }
      setNetworkOffline(false);
      setPendingSyncIds((prev) => prev.filter((id) => id !== qId));
      setSyncStatusText(`Tersimpan di server (${new Date().toLocaleTimeString('id-ID')})`);
    } catch {
      setNetworkOffline(true);
      setSyncStatusText('Koneksi terganggu · Jawaban ditampung sementara (belum tersimpan di server)');
    }
  };

  const flushPendingAnswers = async () => {
    if (!activeSession || pendingSyncIds.length === 0) return;
    for (const qId of pendingSyncIds) {
      await persistAnswer(qId, answers[qId] ?? '', answers);
    }
  };

  const handleAnswerChange = (qId: string, val: StudentAnswerValue) => {
    const next = { ...answers, [qId]: val };
    setAnswers(next);
    persistAnswer(qId, val, next);
  };

  const handleToggleFlag = async (qId: string) => {
    if (!activeSession) return;
    const isNowFlagged = !flagged.includes(qId);
    const nextFlagged = isNowFlagged ? [...flagged, qId] : flagged.filter((x) => x !== qId);
    setFlagged(nextFlagged);
    try {
      if (authMode === 'lan') {
        await apiFetch('/api/lan/cbt/flag', {
          method: 'POST',
          body: JSON.stringify({ sessionId: activeSession.id, questionId: qId, flagged: isNowFlagged }),
        });
      } else {
        await saveExamSessionDoc({ ...activeSession, answers, flaggedQuestions: nextFlagged });
      }
    } catch {
      // Ignore flag sync error silently
    }
  };

  const handleFinishExam = async () => {
    if (!activeSession) return;
    try {
      if (authMode === 'lan') {
        const res = await apiFetch<{ session: ExamSession }>('/api/lan/cbt/finish', {
          method: 'POST',
          body: JSON.stringify({ sessionId: activeSession.id }),
        });
        setFinishedSession(res.session);
        setActiveSession(null);
        return;
      }

      // In Cloud mode, lock student session cleanly
      const finalSession: ExamSession = {
        ...activeSession,
        answers,
        flaggedQuestions: flagged,
        status: 'submitted',
        submittedAtMs: Date.now(),
      };
      await saveExamSessionDoc(finalSession);
      setFinishedSession(finalSession);
      setActiveSession(null);
      await onReload();
    } catch (err: any) {
      setStudentError(err?.message || 'Gagal mengakhiri ujian. Periksa koneksi.');
    }
  };

  const formatTimer = (sec: number | null) => {
    if (sec === null) return '--:--:--';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  // --- Render Student Active Runner ---
  if (activeSession && runnerQuestions.length > 0) {
    const q = runnerQuestions[currentIdx] || runnerQuestions[0];
    const currentAns = answers[q.id];

    return (
      <div className="space-y-5">
        {/* Top CBT Bar */}
        <div className="bg-[#0B1F3A] text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#E5C158] font-semibold">UJIAN CBT AKTIF</div>
            <div className="text-base font-bold">{activeSession.examTitle}</div>
          </div>

          <div className="flex items-center gap-5">
            <div className="text-right">
              <div className="text-[11px] text-slate-300">Sisa Waktu Server</div>
              <div className="text-xl font-mono font-bold tabular-nums text-[#E5C158] flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>{formatTimer(remainingSeconds)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleFinishExam}
              className="px-4 py-2.5 rounded-lg bg-[#C9972C] hover:bg-[#B28422] text-white text-xs font-bold flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Akhiri Ujian</span>
            </button>
          </div>
        </div>

        {/* Sync Banner */}
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
            networkOffline
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-white border-slate-200 text-slate-600'
          }`}
        >
          <span className="flex items-center gap-2">
            {networkOffline ? <WifiOff className="w-4 h-4 text-amber-700" /> : <ShieldCheck className="w-4 h-4 text-emerald-700" />}
            <span>{syncStatusText}</span>
          </span>
          {pendingSyncIds.length > 0 && (
            <button
              type="button"
              onClick={flushPendingAnswers}
              className="font-semibold text-[#1D4ED8] hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Kirim Ulang ({pendingSyncIds.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Soal Aktif */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="text-sm font-bold text-[#0B1F3A]">
                Soal Nomor {currentIdx + 1} dari {runnerQuestions.length}
              </div>
              <button
                type="button"
                onClick={() => handleToggleFlag(q.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                  flagged.includes(q.id)
                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                    : 'bg-white border-slate-300 text-slate-600'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{flagged.includes(q.id) ? 'Ditandai Ragu' : 'Tandai Ragu-Ragu'}</span>
              </button>
            </div>

            <div className="text-base text-[#0B1F3A] leading-relaxed whitespace-pre-wrap">
              {q.stem}
            </div>

            {/* Tipe Pilihan Ganda & Benar-Salah */}
            {(q.questionType === 'pg' || q.questionType === 'benar_salah') && (
              <div className="space-y-2.5">
                {q.options.map((opt) => {
                  const checked = currentAns === opt.label;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleAnswerChange(q.id, opt.label)}
                      className={`w-full text-left p-3.5 rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                        checked
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-mono font-bold shrink-0">{opt.label}.</span>
                      <span>{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tipe PG Kompleks */}
            {q.questionType === 'pg_kompleks' && (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-500">Pilih lebih dari satu jawaban yang benar:</p>
                {q.options.map((opt) => {
                  const arr = Array.isArray(currentAns) ? currentAns : [];
                  const checked = arr.includes(opt.label);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        const nextArr = checked
                          ? arr.filter((x) => x !== opt.label)
                          : [...arr, opt.label];
                        handleAnswerChange(q.id, nextArr);
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border text-sm transition-colors flex items-start gap-3 ${
                        checked
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-mono font-bold shrink-0">[{checked ? '✓' : ' '}] {opt.label}.</span>
                      <span>{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tipe Menjodohkan */}
            {q.questionType === 'menjodohkan' && q.matchingLeft && (
              <div className="space-y-3">
                {q.matchingLeft.map((left) => {
                  const mapVal =
                    currentAns && typeof currentAns === 'object' && !Array.isArray(currentAns)
                      ? currentAns
                      : {};
                  return (
                    <div key={left.id} className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-lg border border-slate-200">
                      <div className="text-sm font-medium">{left.text}</div>
                      <select
                        value={mapVal[left.id] || ''}
                        onChange={(e) =>
                          handleAnswerChange(q.id, { ...mapVal, [left.id]: e.target.value })
                        }
                        className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">-- Pilih Pasangan --</option>
                        {(q.matchingRight || []).map((rText) => (
                          <option key={rText} value={rText}>{rText}</option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tipe Isian Singkat & Uraian */}
            {(q.questionType === 'isian_singkat' || q.questionType === 'uraian') && (
              <textarea
                rows={q.questionType === 'uraian' ? 6 : 2}
                value={typeof currentAns === 'string' ? currentAns : ''}
                onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                placeholder="Ketik jawaban Anda di sini..."
                className="w-full p-3.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            )}

            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-40"
              >
                Soal Sebelumnya
              </button>
              <button
                type="button"
                disabled={currentIdx >= runnerQuestions.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(runnerQuestions.length - 1, i + 1))}
                className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold disabled:opacity-40"
              >
                Soal Berikutnya
              </button>
            </div>
          </div>

          {/* Navigasi Nomor Soal */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Navigasi Soal</h3>
            <div className="grid grid-cols-5 gap-2">
              {runnerQuestions.map((item, idx) => {
                const ans = answers[item.id];
                const answered =
                  ans !== undefined &&
                  ans !== '' &&
                  (!Array.isArray(ans) || ans.length > 0);
                const isFlagged = flagged.includes(item.id);
                const active = idx === currentIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`py-2 rounded-lg font-mono text-xs font-bold border transition-colors ${
                      active
                        ? 'ring-2 ring-[#1D4ED8] bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : isFlagged
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : answered
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-600 space-y-1 pt-2 border-t border-slate-100">
              <div>Terjawab: {Object.keys(answers).length} / {runnerQuestions.length}</div>
              <div>Ditandai ragu-ragu: {flagged.length}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Render Student Lobby / Receipt ---
  if (!isStaff) {
    return (
      <div className="space-y-6">
        {finishedSession && (
          <div className="bg-white border border-emerald-300 rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
              <CheckCircle2 className="w-5 h-5" />
              <span>Ujian Telah Diselesaikan & Dikunci</span>
            </div>
            <p className="text-sm text-slate-700">
              {finishedSession.examTitle} · Peserta: {finishedSession.studentName}
            </p>
            {authMode === 'lan' && (
              <p className="text-sm font-mono font-bold text-[#0B1F3A]">
                Nilai Objektif Sementara: {finishedSession.finalGrade}
              </p>
            )}
          </div>
        )}

        {studentError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{studentError}</span>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">Daftar Ujian CBT Aktif</h2>
              <p className="text-xs text-slate-600">
                Masukkan token dari pengawas ruang sebelum memulai ujian.
              </p>
            </div>
            <input
              type="text"
              value={enteredToken}
              onChange={(e) => setEnteredToken(e.target.value.toUpperCase())}
              placeholder="Token Ujian (mis. DARM26)"
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase w-56"
            />
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {exams.filter((e) => e.status === 'active').length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada ujian aktif saat ini.
              </div>
            ) : (
              exams
                .filter((e) => e.status === 'active')
                .map((ex) => {
                  const isPreselected = initialLanExamId === ex.id;
                  return (
                    <div
                      key={ex.id}
                      className={`p-4 flex flex-wrap items-center justify-between gap-4 ${
                        isPreselected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <div>
                        <div className="font-bold text-sm text-[#0B1F3A]">{ex.title}</div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {ex.subjectName} · Kelas {ex.gradeLevel} · Durasi {ex.durationMinutes} menit
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStartExam(ex)}
                        className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold flex items-center gap-2"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Mulai / Lanjutkan Ujian</span>
                      </button>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </div>
    );
  }

  const buildParticipantUrl = (examId?: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return examId
      ? `${origin}/?mode=peserta&exam=${encodeURIComponent(examId)}`
      : `${origin}/?mode=peserta`;
  };

  const buildLanConfiguredUrl = (examId?: string) => {
    const rawHost = (appSettings?.schoolServerIp || 'http://IP-SERVER-SEKOLAH').replace(/\/+$/, '');
    const port = appSettings?.lanPort || 3000;
    const base = /:\d+$/.test(rawHost) || port === 80 ? rawHost : `${rawHost}:${port}`;
    return examId ? `${base}/?mode=peserta&exam=${encodeURIComponent(examId)}` : `${base}/?mode=peserta`;
  };

  const handleCopyParticipantLink = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setStaffMsg(`${label} disalin: ${url}`);
    } catch {
      setStaffMsg(`Bagikan tautan ini ke peserta: ${url}`);
    }
  };

  // --- Staff Management & Live Monitor View ---
  return (
    <div className="space-y-6">
      {staffMsg && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A] font-medium">
          {staffMsg}
        </div>
      )}

      {/* Tautan Akses Peserta Ujian */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#1D4ED8]" />
            <span>Link Akses Ruang Ujian Peserta Didik</span>
          </div>
          <p className="text-xs text-slate-600">
            Bagikan tautan di bawah ini agar peserta langsung masuk ke halaman Login Peserta CBT (atau pilih jalur Akun Google di Cloud).
          </p>
          <div className="pt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            <span className="font-mono text-[#0B1F3A]">
              Aktif: {buildParticipantUrl()}
            </span>
            <span className="font-mono text-slate-600">
              LAN Sekolah: {buildLanConfiguredUrl()}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleCopyParticipantLink(buildParticipantUrl(), 'Link Peserta (Aktif)')}
            className="px-3.5 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Salin Link Peserta</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopyParticipantLink(buildLanConfiguredUrl(), 'Link LAN Sekolah')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Salin Link LAN</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Terbitkan Ujian */}
        <form onSubmit={handlePublishExam} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Terbitkan Jadwal Ujian CBT
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Paket Asesmen Terbit
            </label>
            <select
              value={selectedPkgId}
              onChange={(e) => setSelectedPkgId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {publishedPackages.length === 0 ? (
                <option value="">Belum ada paket berstatus Terbit</option>
              ) : (
                publishedPackages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} (v{p.version} · {p.questionItems?.length || 0} soal)
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Judul Jadwal Ujian
            </label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Otomatis dari nama paket jika kosong"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Durasi (Menit)</label>
              <input
                type="number"
                min={10}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Token Ujian</label>
              <input
                type="text"
                required
                value={tokenCode}
                onChange={(e) => setTokenCode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kelas Peserta
            </label>
            <div className="flex flex-wrap gap-2">
              {classes.map((c) => {
                const selected = targetClasses.includes(c.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setTargetClasses((prev) =>
                        selected ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                      selected
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Acak Soal
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              Acak Pilihan
            </label>
          </div>

          <button
            type="submit"
            disabled={staffBusy || publishedPackages.length === 0}
            className="w-full py-2.5 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-xl disabled:opacity-50"
          >
            {staffBusy ? 'Menerbitkan...' : 'Terbitkan Ujian & Sinkronkan ke LAN'}
          </button>
        </form>

        {/* Daftar Ujian & Pemantauan Sesi */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 text-sm font-bold text-[#0B1F3A]">
              Daftar Ujian Terbit ({exams.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4">Ujian</th>
                  <th className="py-2.5 px-4">Durasi</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Kontrol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exams.map((ex) => (
                  <tr key={ex.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#0B1F3A]">{ex.title}</div>
                      <div className="text-slate-500">{ex.subjectName} · v{ex.packageVersion}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{ex.durationMinutes} mnt</td>
                    <td className="py-2.5 px-4 font-semibold">
                      {ex.status === 'active' ? (
                        <span className="text-emerald-700">Aktif</span>
                      ) : ex.status === 'closed' ? (
                        <span className="text-slate-500">Ditutup</span>
                      ) : (
                        <span className="text-amber-700">Terjadwal</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-3 whitespace-nowrap">
                      {ex.status === 'active' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyParticipantLink(
                              buildParticipantUrl(ex.id),
                              `Link Ujian "${ex.title}"`
                            )
                          }
                          className="text-[#1D4ED8] font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" /> Salin Link
                        </button>
                      )}
                      {ex.status !== 'active' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateExamStatus(ex.id, 'active');
                            await onReload();
                          }}
                          className="text-[#1D4ED8] font-semibold hover:underline"
                        >
                          Aktifkan
                        </button>
                      )}
                      {ex.status === 'active' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateExamStatus(ex.id, 'closed');
                            await onReload();
                          }}
                          className="text-red-600 font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Lock className="w-3 h-3" /> Tutup
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 text-sm font-bold text-[#0B1F3A]">
              Pemantauan Sesi Peserta ({sessions.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4">Peserta</th>
                  <th className="py-2.5 px-4">Ujian</th>
                  <th className="py-2.5 px-4">Terjawab</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Belum ada peserta yang memulai ujian.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold">{s.studentName}</div>
                        <div className="text-slate-500 font-mono">{s.participantNumber} · {s.className}</div>
                      </td>
                      <td className="py-2.5 px-4">{s.examTitle}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {Object.keys(s.answers || {}).length} / {s.questionOrder?.length || 0}
                      </td>
                      <td className="py-2.5 px-4 font-semibold">
                        {s.status === 'in_progress' ? 'Sedang Mengerjakan' : 'Selesai'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
