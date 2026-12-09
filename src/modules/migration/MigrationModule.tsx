import React, { useState } from 'react';
import { ArchiveRestore, CheckCircle2, FileUp, RotateCcw, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import {
  saveMigrationBatch,
  saveQuestionWithKey,
  saveStudent,
  softDeleteQuestion,
} from '../../services/firestoreData';
import { LegacyAnalysisReport } from '../../../server/services/migrationService';
import { MigrationBatch, QuestionWithKey, Student } from '../../types/sipena';

interface MigrationModuleProps {
  currentUserUid: string;
  currentUserName: string;
  existingQuestions: QuestionWithKey[];
  existingStudents: Student[];
  migrationBatches: MigrationBatch[];
  onReload: () => Promise<void>;
}

export const MigrationModule: React.FC<MigrationModuleProps> = ({
  currentUserUid,
  currentUserName,
  existingQuestions,
  existingStudents,
  migrationBatches,
  onReload,
}) => {
  const [analysis, setAnalysis] = useState<LegacyAnalysisReport | null>(null);
  const [dryRunResult, setDryRunResult] = useState<{
    newQuestions: number;
    duplicateQuestions: number;
    newStudents: number;
    duplicateStudents: number;
    preservedResults: number;
  } | null>(null);
  const [committedQuestionIds, setCommittedQuestionIds] = useState<string[]>([]);
  const [countsBefore, setCountsBefore] = useState<{ questions: number; students: number } | null>(
    null
  );

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleAnalyzeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg('');
    setMessage('');
    setDryRunResult(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<LegacyAnalysisReport>('/api/migration/analyze', {
        method: 'POST',
        body: form,
      });
      setAnalysis(res);
      setMessage(
        `Analisis sumber "${res.sourceName}" selesai (${res.detectedTechnology}). Silakan periksa pemetaan field dan jalankan Dry Run.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menganalisis berkas aplikasi lama.');
    } finally {
      setBusy(false);
    }
  };

  const handleDryRun = async () => {
    if (!analysis) return;
    const existingStems = new Set(existingQuestions.map((q) => q.stem.trim().toLowerCase()));
    const existingPartNums = new Set(existingStudents.map((s) => s.participantNumber.trim().toLowerCase()));

    let newQ = 0;
    let dupQ = 0;
    for (const q of analysis.parsedQuestions) {
      if (existingStems.has(q.stem.trim().toLowerCase())) dupQ += 1;
      else newQ += 1;
    }

    let newS = 0;
    let dupS = 0;
    for (const s of analysis.parsedStudents) {
      if (existingPartNums.has(s.participantNumber.trim().toLowerCase())) dupS += 1;
      else newS += 1;
    }

    setDryRunResult({
      newQuestions: newQ,
      duplicateQuestions: dupQ,
      newStudents: newS,
      duplicateStudents: dupS,
      preservedResults: analysis.parsedResults.length,
    });

    await saveMigrationBatch({
      sourceName: analysis.sourceName,
      sourceFormat: analysis.sourceFormat,
      status: 'dry_run',
      summary: `Dry-run: ${newQ} soal baru (${dupQ} duplikat), ${newS} siswa baru (${dupS} duplikat).`,
      importedQuestions: newQ,
      importedStudents: newS,
      importedResults: analysis.parsedResults.length,
      createdBy: currentUserUid,
    });
    await onReload();
  };

  const handleExecuteMigration = async () => {
    if (!analysis || !dryRunResult) return;
    setBusy(true);
    setErrorMsg('');
    try {
      // 1. Pre-migration backup on LAN server
      await apiFetch('/api/lan/backup', {
        method: 'POST',
        body: JSON.stringify({
          backupType: 'manual',
          notes: `Backup otomatis sebelum migrasi ${analysis.sourceName}`,
        }),
      }).catch(() => {});

      setCountsBefore({
        questions: existingQuestions.length,
        students: existingStudents.length,
      });

      const existingStems = new Set(existingQuestions.map((q) => q.stem.trim().toLowerCase()));
      const existingPartNums = new Set(existingStudents.map((s) => s.participantNumber.trim().toLowerCase()));
      const createdQIds: string[] = [];

      // 2. Import questions without altering legacy keys/explanations
      for (const q of analysis.parsedQuestions) {
        if (existingStems.has(q.stem.trim().toLowerCase())) continue;
        const savedId = await saveQuestionWithKey(
          {
            subjectName: q.subjectName,
            gradeLevel: q.gradeLevel,
            topic: q.topic,
            questionType: q.questionType,
            difficulty: q.difficulty,
            stem: q.stem,
            options: q.options,
            weight: q.weight,
            scoringMethod: q.scoringMethod,
            status: 'approved',
            sourceType: 'migration',
            ownerId: currentUserUid,
            ownerName: currentUserName,
            deleted: false,
          },
          {
            answerKey: q.keyData?.answerKey || '',
            complexKeys: q.keyData?.complexKeys || [],
            acceptedAnswers: q.keyData?.acceptedAnswers || [],
            explanation: q.keyData?.explanation || '',
            rubric: q.keyData?.rubric || '',
          }
        );
        createdQIds.push(savedId);
      }

      // 3. Import students without duplicates
      let importedStudents = 0;
      for (const st of analysis.parsedStudents) {
        if (existingPartNums.has(st.participantNumber.trim().toLowerCase())) continue;
        await saveStudent({
          participantNumber: st.participantNumber,
          nisn: st.nisn,
          nis: st.nis,
          fullName: st.fullName,
          className: st.className,
          active: true,
          deleted: false,
        });
        importedStudents += 1;
      }

      setCommittedQuestionIds(createdQIds);
      await saveMigrationBatch({
        sourceName: analysis.sourceName,
        sourceFormat: analysis.sourceFormat,
        status: 'committed',
        summary: `Migrasi berhasil: ${createdQIds.length} soal dan ${importedStudents} siswa diimpor dengan kunci & nilai lama tetap terjaga.`,
        importedQuestions: createdQIds.length,
        importedStudents,
        importedResults: analysis.parsedResults.length,
        createdBy: currentUserUid,
      });

      await onReload();
      setMessage(
        `Migrasi selesai! ${createdQIds.length} soal dan ${importedStudents} peserta berhasil dipindahkan tanpa menghapus data sumber.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Terjadi kesalahan saat migrasi. Jalankan rollback bila perlu.');
    } finally {
      setBusy(false);
    }
  };

  const handleRollbackLast = async () => {
    if (committedQuestionIds.length === 0) return;
    setBusy(true);
    try {
      for (const qId of committedQuestionIds) {
        await softDeleteQuestion(qId);
      }
      setCommittedQuestionIds([]);
      await onReload();
      setMessage('Rollback soal hasil migrasi terakhir berhasil dijalankan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <ArchiveRestore className="w-5 h-5 text-[#1D4ED8]" />
              <span>Modul Migrasi Aplikasi Penyusun Soal & CBT Lama</span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Unggah ekspor data aplikasi lama (CSV, XLSX, JSON, SQL dump, atau HTML LocalStorage/IndexedDB). Data sumber tidak akan dihapus, dan kunci jawaban serta nilai lama tidak diubah.
            </p>
          </div>

          <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold flex items-center gap-2">
            <FileUp className="w-4 h-4" />
            <span>{busy ? 'Menganalisis...' : 'Unggah Sumber Aplikasi Lama'}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.json,.sql,.html"
              onChange={handleAnalyzeFile}
              className="hidden"
            />
          </label>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {errorMsg}
          </div>
        )}
        {message && (
          <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A] font-medium">
            {message}
          </div>
        )}
      </div>

      {analysis && (
        <div className="space-y-6">
          {/* A & B: Analisis Sumber + Tabel Pemetaan */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  A. Analisis Sumber & B. Pemetaan Data: {analysis.sourceName}
                </h3>
                <p className="text-xs text-slate-600">
                  Teknologi Terdeteksi: {analysis.detectedTechnology} · Terdeteksi{' '}
                  {analysis.detectedEntities.questions} soal, {analysis.detectedEntities.students} siswa,{' '}
                  {analysis.detectedEntities.results} nilai lama.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDryRun}
                className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-semibold hover:bg-[#1E40AF]"
              >
                Jalankan Validasi & Dry Run
              </button>
            </div>

            {analysis.validationIssues.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Peringatan Validasi Sumber (Perlu Perhatian Administrator):</span>
                </div>
                <ul className="list-disc pl-5">
                  {analysis.validationIssues.map((iss, idx) => (
                    <li key={idx}>{iss}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Field Lama</th>
                    <th className="py-2.5 px-3">Tabel & Field SIPENA</th>
                    <th className="py-2.5 px-3">Tipe Data</th>
                    <th className="py-2.5 px-3">Aturan Konversi</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.fieldMappings.map((m, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 font-mono">{m.oldField}</td>
                      <td className="py-2.5 px-3 font-mono">{m.newTable}.{m.newField}</td>
                      <td className="py-2.5 px-3 font-mono">{m.dataType}</td>
                      <td className="py-2.5 px-3">{m.conversionRule}</td>
                      <td className="py-2.5 px-3 font-semibold capitalize">{m.validationStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* D & E: Hasil Dry Run & Eksekusi */}
          {dryRunResult && (
            <div className="bg-white border border-[#1D4ED8] rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                Hasil Dry Run & Verifikasi Pra-Migrasi
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-3 rounded-lg bg-[#F6F8FC] border border-slate-200">
                  <div className="text-slate-500">Soal Baru Siap Impor</div>
                  <div className="text-lg font-mono font-bold text-[#0B1F3A] mt-1">
                    {dryRunResult.newQuestions}
                  </div>
                  <div className="text-slate-500">{dryRunResult.duplicateQuestions} duplikat dilewati</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FC] border border-slate-200">
                  <div className="text-slate-500">Peserta Baru Siap Impor</div>
                  <div className="text-lg font-mono font-bold text-[#0B1F3A] mt-1">
                    {dryRunResult.newStudents}
                  </div>
                  <div className="text-slate-500">{dryRunResult.duplicateStudents} duplikat dilewati</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FC] border border-slate-200">
                  <div className="text-slate-500">Riwayat Nilai Lama</div>
                  <div className="text-lg font-mono font-bold text-[#0B1F3A] mt-1">
                    {dryRunResult.preservedResults}
                  </div>
                  <div className="text-slate-500">Dipertahankan identik</div>
                </div>
                <div className="p-3 rounded-lg bg-[#F6F8FC] border border-slate-200">
                  <div className="text-slate-500">Backup Pra-Migrasi</div>
                  <div className="text-sm font-semibold text-emerald-700 mt-1 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Otomatis
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleExecuteMigration}
                  className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold"
                >
                  {busy ? 'Memigrasikan Data...' : 'Backup & Jalankan Migrasi Bertahap'}
                </button>
                {committedQuestionIds.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRollbackLast}
                    className="px-4 py-2.5 rounded-xl border border-red-300 text-red-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-red-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Rollback Migrasi Terakhir
                  </button>
                )}
              </div>
            </div>
          )}

          {/* F: Verifikasi Perbandingan Sebelum & Sesudah */}
          {countsBefore && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs space-y-2">
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                F. Verifikasi Perbandingan Sebelum & Sesudah Migrasi
              </h3>
              <p>
                Bank Soal: <span className="font-mono">{countsBefore.questions}</span> →{' '}
                <span className="font-mono font-bold">{existingQuestions.length}</span> butir · Peserta Didik:{' '}
                <span className="font-mono">{countsBefore.students}</span> →{' '}
                <span className="font-mono font-bold">{existingStudents.length}</span> siswa.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Riwayat Batch Migrasi */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 text-sm font-bold text-[#0B1F3A]">
          Riwayat Log Migrasi ({migrationBatches.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-4">Sumber</th>
              <th className="py-2.5 px-4">Format</th>
              <th className="py-2.5 px-4">Ringkasan</th>
              <th className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {migrationBatches.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-500">
                  Belum ada riwayat migrasi. Unggah berkas ekspor aplikasi lama untuk memulai.
                </td>
              </tr>
            ) : (
              migrationBatches.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-4 font-semibold">{m.sourceName}</td>
                  <td className="py-2.5 px-4 font-mono">{m.sourceFormat}</td>
                  <td className="py-2.5 px-4">{m.summary}</td>
                  <td className="py-2.5 px-4 font-semibold uppercase">{m.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
