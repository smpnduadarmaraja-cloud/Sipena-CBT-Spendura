import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, History } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import {
  listEssayGradings,
  listExamPrivateKeys,
  listPublishedExamQuestions,
  recordEssayGrading,
  saveExamSessionDoc,
} from '../../services/firestoreData';
import {
  EssayGradingRecord,
  Exam,
  ExamSession,
  PublishedExamQuestion,
  QuestionKey,
} from '../../types/sipena';

interface GradingAnalyticsModuleProps {
  authMode: 'cloud' | 'lan';
  exams: Exam[];
  sessions: ExamSession[];
  onReload: () => Promise<void>;
}

export const GradingAnalyticsModule: React.FC<GradingAnalyticsModuleProps> = ({
  authMode,
  exams,
  sessions,
  onReload,
}) => {
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [examQuestions, setExamQuestions] = useState<PublishedExamQuestion[]>([]);
  const [privateKeys, setPrivateKeys] = useState<Record<string, QuestionKey>>({});
  const [gradingLogs, setGradingLogs] = useState<EssayGradingRecord[]>([]);

  const [selectedSession, setSelectedSession] = useState<ExamSession | null>(null);
  const [essayScoresMap, setEssayScoresMap] = useState<Record<string, number>>({});
  const [feedbackNote, setFeedbackNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  useEffect(() => {
    if (!selectedExamId || authMode !== 'cloud') return;
    Promise.all([
      listPublishedExamQuestions(selectedExamId),
      listExamPrivateKeys(selectedExamId),
      listEssayGradings(selectedExamId),
    ])
      .then(([qs, ks, logs]) => {
        setExamQuestions(qs);
        setPrivateKeys(ks);
        setGradingLogs(logs);
      })
      .catch(() => {});
  }, [selectedExamId, authMode]);

  const examSessions = useMemo(
    () => sessions.filter((s) => !selectedExamId || s.examId === selectedExamId),
    [sessions, selectedExamId]
  );

  // Automatic objective grading for Cloud sessions that haven't been computed yet
  const handleAutoGradeObjective = async (session: ExamSession) => {
    if (authMode !== 'cloud') return;
    setSaving(true);
    try {
      const qs = examQuestions.length > 0 ? examQuestions : await listPublishedExamQuestions(session.examId);
      const ks = Object.keys(privateKeys).length > 0 ? privateKeys : await listExamPrivateKeys(session.examId);

      let objScore = 0;
      let maxScore = 0;
      let hasEssay = false;
      for (const q of qs) {
        const w = Number(q.weight) || 1;
        maxScore += w;
        if (q.questionType === 'uraian') {
          hasEssay = true;
          continue;
        }
        const ans = session.answers?.[q.id];
        const key = ks[q.id];
        if (!ans || !key) continue;

        if (q.questionType === 'pg' || q.questionType === 'benar_salah') {
          if (String(ans).trim().toLowerCase() === (key.answerKey || '').trim().toLowerCase()) {
            objScore += w;
          }
        } else if (q.questionType === 'pg_kompleks') {
          const sel = Array.isArray(ans) ? ans.map((s) => s.trim().toUpperCase()) : [];
          const exp = (key.complexKeys && key.complexKeys.length > 0
            ? key.complexKeys
            : (key.answerKey || '').split(',').map((s) => s.trim().toUpperCase())
          ).filter(Boolean);
          if (exp.length > 0) {
            const hits = sel.filter((s) => exp.includes(s)).length;
            const wrong = sel.filter((s) => !exp.includes(s)).length;
            if (q.scoringMethod === 'partial') {
              objScore += Number((w * Math.min(1, Math.max(0, (hits - wrong * 0.5) / exp.length))).toFixed(2));
            } else if (hits === exp.length && wrong === 0) {
              objScore += w;
            }
          }
        } else if (q.questionType === 'isian_singkat') {
          const val = String(ans).trim().toLowerCase();
          const accepted = [key.answerKey || '', ...(key.acceptedAnswers || [])]
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
          if (accepted.includes(val)) objScore += w;
        }
      }

      objScore = Number(objScore.toFixed(2));
      const total = Number((objScore + (session.essayScore || 0)).toFixed(2));
      const finalGrade = maxScore > 0 ? Number(((total / maxScore) * 100).toFixed(2)) : 0;

      await saveExamSessionDoc({
        ...session,
        objectiveScore: objScore,
        maxScore,
        totalScore: total,
        finalGrade,
        gradingStatus: hasEssay ? 'auto_graded' : 'completed',
      });
      await onReload();
      setNotice(`Nilai objektif ${session.studentName} dihitung: ${finalGrade}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEssayGrading = async () => {
    if (!selectedSession) return;
    setSaving(true);
    setNotice('');
    try {
      const totalEssay = Object.values(essayScoresMap).reduce((sum, v) => sum + (Number(v) || 0), 0);
      if (authMode === 'lan') {
        await apiFetch('/api/lan/grade-essay', {
          method: 'POST',
          body: JSON.stringify({ sessionId: selectedSession.id, essayScore: totalEssay }),
        });
      } else {
        const essayQs = examQuestions.filter((q) => q.questionType === 'uraian');
        const firstQ = essayQs[0];
        await recordEssayGrading(
          selectedSession,
          firstQ?.id || 'essay-total',
          totalEssay,
          essayQs.reduce((s, q) => s + q.weight, 0) || 10,
          selectedSession.essayScore || 0,
          totalEssay,
          feedbackNote || 'Koreksi uraian oleh guru.'
        );
      }
      setSelectedSession(null);
      setFeedbackNote('');
      await onReload();
      setNotice('Nilai uraian dan jejak audit koreksi berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  // Item Analysis (Tingkat Kesukaran per Butir)
  const itemAnalysisRows = useMemo(() => {
    const submitted = examSessions.filter((s) => s.status !== 'in_progress');
    return examQuestions.map((q) => {
      const key = privateKeys[q.id];
      let correctCount = 0;
      for (const s of submitted) {
        const ans = s.answers?.[q.id];
        if (!ans || !key) continue;
        if (q.questionType === 'pg' || q.questionType === 'benar_salah') {
          if (String(ans).trim().toLowerCase() === (key.answerKey || '').trim().toLowerCase()) {
            correctCount += 1;
          }
        }
      }
      const total = submitted.length || 1;
      const p = submitted.length > 0 ? Number((correctCount / total).toFixed(2)) : 0;
      const category =
        q.questionType === 'uraian'
          ? 'Dinilai Manual'
          : p >= 0.7
          ? 'Mudah'
          : p >= 0.3
          ? 'Sedang'
          : 'Sukar';
      return {
        order: q.order,
        questionType: q.questionType,
        stem: q.stem,
        attempts: submitted.length,
        correctCount,
        p,
        category,
      };
    });
  }, [examQuestions, privateKeys, examSessions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Filter Ujian:</label>
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Jadwal Ujian</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.title}</option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-600">
          Rumus Resmi: <span className="font-mono font-semibold">Nilai = (Skor Diperoleh / Skor Maksimal) × 100</span>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A] font-medium">
          {notice}
        </div>
      )}

      {/* Tabel Nilai & Koreksi */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
          <ClipboardCheck className="w-4 h-4 text-[#1D4ED8]" />
          <span>Daftar Hasil & Koreksi Uraian ({examSessions.length})</span>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-3 px-4">Peserta Didik</th>
              <th className="py-3 px-4">Objektif</th>
              <th className="py-3 px-4">Uraian</th>
              <th className="py-3 px-4">Total / Maks</th>
              <th className="py-3 px-4">Nilai Akhir</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {examSessions.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Belum ada sesi ujian untuk dinilai.
                </td>
              </tr>
            ) : (
              examSessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#0B1F3A]">{s.studentName}</div>
                    <div className="text-slate-500 font-mono">{s.participantNumber} · {s.className}</div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums">{s.objectiveScore}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">{s.essayScore}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">{s.totalScore} / {s.maxScore}</td>
                  <td className="py-3 px-4 font-mono font-bold text-sm tabular-nums text-[#0B1F3A]">
                    {s.finalGrade}
                  </td>
                  <td className="py-3 px-4">
                    {s.gradingStatus === 'completed' ? (
                      <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Final
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Perlu Periksa</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    {authMode === 'cloud' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleAutoGradeObjective(s)}
                        className="text-[#1D4ED8] font-semibold hover:underline"
                      >
                        Hitung Objektif
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSession(s);
                        setEssayScoresMap({ total: s.essayScore || 0 });
                      }}
                      className="text-[#0B1F3A] font-semibold hover:underline"
                    >
                      Koreksi Uraian / Nilai
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Editor Koreksi Uraian */}
      {selectedSession && (
        <div className="bg-white border border-[#1D4ED8] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Pemeriksaan Jawaban Uraian: {selectedSession.studentName}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedSession(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Batal
            </button>
          </div>

          <div className="space-y-3">
            {examQuestions
              .filter((q) => q.questionType === 'uraian')
              .map((q) => (
                <div key={q.id} className="p-4 rounded-lg bg-[#F6F8FC] border border-slate-200 space-y-2 text-xs">
                  <div className="font-semibold text-[#0B1F3A]">
                    Soal #{q.order} (Bobot Maks: {q.weight}): {q.stem}
                  </div>
                  <div className="text-slate-700">
                    <span className="font-semibold">Jawaban Peserta: </span>
                    {String(selectedSession.answers?.[q.id] || '(Kosong)')}
                  </div>
                  <div className="text-slate-600">
                    <span className="font-semibold">Pedoman Penskoran: </span>
                    {privateKeys[q.id]?.rubric || '-'}
                  </div>
                </div>
              ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Total Skor Uraian (Baru)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={essayScoresMap.total ?? 0}
                onChange={(e) => setEssayScoresMap({ total: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Audit Koreksi
              </label>
              <input
                type="text"
                value={feedbackNote}
                onChange={(e) => setFeedbackNote(e.target.value)}
                placeholder="Alasan penyesuaian skor atau catatan untuk peserta"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveEssayGrading}
            className="px-5 py-2.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg"
          >
            {saving ? 'Menyimpan...' : 'Simpan Nilai & Catat Jejak Audit'}
          </button>
        </div>
      )}

      {/* Analisis Butir Soal */}
      {itemAnalysisRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
            <BarChart3 className="w-4 h-4 text-[#1D4ED8]" />
            <span>Analisis Butir Soal (Tingkat Kesukaran Empiris)</span>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4">No</th>
                <th className="py-2.5 px-4">Butir Soal</th>
                <th className="py-2.5 px-4">Jenis</th>
                <th className="py-2.5 px-4">Benar / Peserta</th>
                <th className="py-2.5 px-4">Indeks P</th>
                <th className="py-2.5 px-4">Kategori</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemAnalysisRows.map((r) => (
                <tr key={r.order}>
                  <td className="py-2.5 px-4 font-mono">{r.order}</td>
                  <td className="py-2.5 px-4 max-w-md truncate">{r.stem}</td>
                  <td className="py-2.5 px-4 font-mono">{r.questionType}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {r.correctCount} / {r.attempts}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">{r.p}</td>
                  <td className="py-2.5 px-4 font-semibold">{r.category}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Jejak Audit Koreksi */}
      {gradingLogs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
            <History className="w-4 h-4 text-[#C9972C]" />
            <span>Jejak Audit Penilaian Uraian</span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {gradingLogs.map((g) => (
              <div key={g.id} className="py-2 flex justify-between gap-4">
                <span>
                  <span className="font-semibold">{g.graderName}</span> mengubah skor uraian dari{' '}
                  <span className="font-mono">{g.previousScore}</span> menjadi{' '}
                  <span className="font-mono font-bold">{g.score}</span> ({g.feedback})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
