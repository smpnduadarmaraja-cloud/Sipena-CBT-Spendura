import React, { useState } from 'react';
import { Check, FileUp, Loader2, Save, Sparkles, Trash2 } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { logActivity, saveQuestionWithKey } from '../../services/firestoreData';
import {
  AcademicYear,
  AiGeneratedItem,
  BlueprintRow,
  DifficultyLevel,
  QuestionType,
  Semester,
  Subject,
} from '../../types/sipena';

interface AiQuestionBuilderModuleProps {
  currentUserUid: string;
  currentUserName: string;
  subjects: Subject[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  onQuestionSaved: () => Promise<void>;
  onGoToQuestionBank: () => void;
}

const QUESTION_TYPE_OPTIONS: Array<{ value: QuestionType; label: string }> = [
  { value: 'pg', label: 'Pilihan Ganda' },
  { value: 'pg_kompleks', label: 'Pilihan Ganda Kompleks' },
  { value: 'benar_salah', label: 'Benar - Salah' },
  { value: 'menjodohkan', label: 'Menjodohkan' },
  { value: 'isian_singkat', label: 'Isian Singkat' },
  { value: 'uraian', label: 'Uraian' },
];

export const AiQuestionBuilderModule: React.FC<AiQuestionBuilderModuleProps> = ({
  currentUserUid,
  currentUserName,
  subjects,
  academicYears,
  semesters,
  onQuestionSaved,
  onGoToQuestionBank,
}) => {
  const [subjectName, setSubjectName] = useState(subjects[0]?.name || 'Ilmu Pengetahuan Alam');
  const [gradeLevel, setGradeLevel] = useState('VII');
  const [semesterName, setSemesterName] = useState(semesters[0]?.name || 'Ganjil');
  const [academicYearName, setAcademicYearName] = useState(academicYears[0]?.name || '2026/2027');
  const [topic, setTopic] = useState('');
  const [chapter, setChapter] = useState('');
  const [learningObjective, setLearningObjective] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(['pg', 'pg_kompleks', 'uraian']);
  const [difficulty, setDifficulty] = useState<DifficultyLevel | 'campuran'>('sedang');
  const [timeAllocationMinutes, setTimeAllocationMinutes] = useState(60);

  const [materialText, setMaterialText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [inlineBinary, setInlineBinary] = useState<{ mimeType: string; base64: string } | undefined>(
    undefined
  );

  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [materialSummary, setMaterialSummary] = useState('');
  const [identifiedObjectives, setIdentifiedObjectives] = useState<string[]>([]);
  const [blueprint, setBlueprint] = useState<BlueprintRow[]>([]);
  const [draftItems, setDraftItems] = useState<AiGeneratedItem[]>([]);

  const handleToggleType = (t: QuestionType) => {
    setSelectedTypes((prev) =>
      prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiFetch<{
        fileName: string;
        extractedText: string;
        inlineBinary?: { mimeType: string; base64: string };
        detectedObjectives: string[];
      }>('/api/ai/parse-material', {
        method: 'POST',
        body: form,
      });
      setUploadedFileName(res.fileName);
      setMaterialText(res.extractedText || '');
      setInlineBinary(res.inlineBinary);
      if (res.detectedObjectives?.length > 0 && !learningObjective) {
        setLearningObjective(res.detectedObjectives[0]);
      }
      setStatusMsg(`Materi "${res.fileName}" berhasil dibaca dan siap dianalisis oleh AI.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses berkas materi.');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      setErrorMsg('Isi Materi Pokok terlebih dahulu.');
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch<{
        materialSummary: string;
        identifiedObjectives: string[];
        blueprint: BlueprintRow[];
        questions: AiGeneratedItem[];
      }>('/api/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({
          subjectName,
          gradeLevel,
          semesterName,
          academicYearName,
          topic,
          chapter,
          learningObjective,
          questionCount,
          questionTypes: selectedTypes,
          difficulty,
          timeAllocationMinutes,
          materialText,
          inlineBinary,
        }),
      });

      setMaterialSummary(res.materialSummary || '');
      setIdentifiedObjectives(res.identifiedObjectives || []);
      setBlueprint(res.blueprint || []);
      setDraftItems(res.questions || []);
      setStatusMsg(
        `Berhasil menyusun ${res.questions?.length || 0} draf soal dan kisi-kisi. Tinjau dan setujui butir soal sebelum disimpan ke Bank Soal.`
      );
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Layanan AI sedang tidak tersedia. Anda tetap dapat menyusun soal secara manual melalui Bank Soal.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const updateDraftItem = (tempId: string, patch: Partial<AiGeneratedItem>) => {
    setDraftItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)));
  };

  const handleApproveAndSaveOne = async (item: AiGeneratedItem) => {
    try {
      const qId = await saveQuestionWithKey(
        {
          subjectName,
          gradeLevel,
          topic: item.topic || topic,
          chapter,
          learningObjective: item.learningObjective,
          questionType: item.questionType,
          difficulty: item.difficulty,
          stem: item.stem,
          options: item.options || [],
          matchingPairs: item.matchingPairs || [],
          weight: Number(item.weight) || 2,
          scoringMethod: item.scoringMethod || 'standard',
          status: 'approved',
          sourceType: 'ai',
          ownerId: currentUserUid,
          ownerName: currentUserName,
          deleted: false,
        },
        {
          answerKey: item.answerKey,
          complexKeys: item.complexKeys || [],
          acceptedAnswers: item.acceptedAnswers || [],
          matchingKeys: (item.matchingPairs || []).map((p) => ({
            leftId: p.id,
            rightText: p.rightText,
          })),
          explanation: item.explanation,
          rubric: item.rubric,
        }
      );
      await logActivity('APPROVE_AI_QUESTION', 'questions', qId, `Menyetujui soal AI: ${item.stem.slice(0, 60)}`);
      updateDraftItem(item.tempId, { approved: true });
      await onQuestionSaved();
      setStatusMsg('Butir soal disetujui dan masuk ke Bank Soal.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan soal ke Bank Soal.');
    }
  };

  const handleApproveAllRemaining = async () => {
    const pending = draftItems.filter((it) => !it.approved);
    if (pending.length === 0) return;
    setSavingAll(true);
    try {
      for (const item of pending) {
        await handleApproveAndSaveOne(item);
      }
      setStatusMsg(`${pending.length} butir soal berhasil disetujui dan disimpan ke Bank Soal.`);
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Parameter Penyusunan */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C9972C]" />
              <span>Parameter Penyusun Soal AI</span>
            </h2>
            <button
              type="button"
              onClick={onGoToQuestionBank}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              Susun Manual di Bank Soal
            </button>
          </div>

          <div className="p-4 rounded-xl bg-[#F6F8FC] border border-dashed border-slate-300 space-y-2">
            <label className="block text-xs font-semibold text-[#0B1F3A]">
              Unggah Sumber Materi (PDF, DOCX, PPTX, TXT, JPG, PNG / Foto)
            </label>
            <div className="flex items-center gap-3">
              <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50">
                <FileUp className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>{uploading ? 'Membaca berkas...' : 'Pilih Berkas Materi'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,.txt,.md,.jpg,.jpeg,.png"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              {uploadedFileName && (
                <span className="text-xs text-emerald-700 font-medium truncate">
                  {uploadedFileName}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
              <select
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
                {subjects.length === 0 && (
                  <>
                    <option value="Ilmu Pengetahuan Alam">Ilmu Pengetahuan Alam</option>
                    <option value="Matematika">Matematika</option>
                    <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="VII">Kelas VII</option>
                <option value="VIII">Kelas VIII</option>
                <option value="IX">Kelas IX</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <input
                type="text"
                value={semesterName}
                onChange={(e) => setSemesterName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran</label>
              <input
                type="text"
                value={academicYearName}
                onChange={(e) => setAcademicYearName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Materi Pokok</label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Mis. Klasifikasi Makhluk Hidup"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bab</label>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Bab 2"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tujuan Pembelajaran
            </label>
            <textarea
              rows={2}
              value={learningObjective}
              onChange={(e) => setLearningObjective(e.target.value)}
              placeholder="Peserta didik mampu menganalisis dan mengklasifikasikan..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Teks Materi / Ringkasan Tambahan
            </label>
            <textarea
              rows={4}
              value={materialText}
              onChange={(e) => setMaterialText(e.target.value)}
              placeholder="Tempel ringkasan materi atau unggah dokumen di atas..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jenis Soal yang Dihasilkan
            </label>
            <div className="grid grid-cols-2 gap-2">
              {QUESTION_TYPE_OPTIONS.map((opt) => {
                const active = selectedTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleToggleType(opt.value)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors ${
                      active
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Soal</label>
              <input
                type="number"
                min={1}
                max={25}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kesulitan</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sukar">Sukar</option>
                <option value="campuran">Campuran</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alokasi (mnt)</label>
              <input
                type="number"
                min={10}
                max={240}
                value={timeAllocationMinutes}
                onChange={(e) => setTimeAllocationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {statusMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={generating}
            className="w-full py-3 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyusun Kisi-Kisi & Soal...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Susun Soal dengan Gemini AI</span>
              </>
            )}
          </button>
        </form>

        {/* Preview & Editor Hasil AI */}
        <div className="lg:col-span-7 space-y-6">
          {draftItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
              <img
                src="/src/assets/images/illustration_ai_builder_1796799457058.jpg"
                alt="Ilustrasi Penyusun Soal Terstruktur"
                referrerPolicy="no-referrer"
                className="w-64 h-48 object-cover rounded-xl mx-auto border border-slate-200"
              />
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Area Pratinjau & Kurasi Soal Guru
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Soal hasil penyusunan Gemini AI tidak langsung masuk ke Bank Soal sebelum diperiksa, disunting bila perlu, dan disetujui secara eksplisit oleh guru.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Ringkasan & Kisi-Kisi */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  Analisis Materi & Kisi-Kisi Asesmen
                </h3>
                {materialSummary && (
                  <p className="text-xs text-slate-700 leading-relaxed">{materialSummary}</p>
                )}
                {identifiedObjectives.length > 0 && (
                  <div className="text-xs text-slate-700">
                    <span className="font-semibold text-[#0B1F3A]">Tujuan Pembelajaran: </span>
                    {identifiedObjectives.join(' · ')}
                  </div>
                )}
                {blueprint.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2 px-3">No</th>
                          <th className="py-2 px-3">Tujuan Pembelajaran</th>
                          <th className="py-2 px-3">Level</th>
                          <th className="py-2 px-3">Jenis</th>
                          <th className="py-2 px-3">Kesulitan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {blueprint.map((b) => (
                          <tr key={b.number}>
                            <td className="py-2 px-3 font-mono">{b.number}</td>
                            <td className="py-2 px-3">{b.learningObjective}</td>
                            <td className="py-2 px-3">{b.cognitiveLevel}</td>
                            <td className="py-2 px-3">{b.questionType}</td>
                            <td className="py-2 px-3 capitalize">{b.difficulty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Daftar Draf Soal untuk Diedit & Disetujui */}
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  Draf Butir Soal ({draftItems.length})
                </h3>
                <button
                  type="button"
                  disabled={savingAll || draftItems.every((d) => d.approved)}
                  onClick={handleApproveAllRemaining}
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingAll ? 'Menyimpan...' : 'Setujui Semua & Simpan ke Bank Soal'}</span>
                </button>
              </div>

              <div className="space-y-4">
                {draftItems.map((item, idx) => (
                  <div
                    key={item.tempId}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="font-semibold text-[#0B1F3A]">
                        Butir #{idx + 1} · {item.questionType.toUpperCase()} · {item.difficulty} · Bobot{' '}
                        <span className="font-mono">{item.weight}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.approved ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Tersimpan di Bank Soal
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveAndSaveOne(item)}
                              className="px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-semibold hover:bg-[#1E40AF]"
                            >
                              Setujui & Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftItems((prev) => prev.filter((x) => x.tempId !== item.tempId))
                              }
                              className="p-1.5 text-slate-400 hover:text-red-600"
                              title="Hapus draf ini"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Pertanyaan (Dapat disunting langsung)
                      </label>
                      <textarea
                        rows={3}
                        disabled={item.approved}
                        value={item.stem}
                        onChange={(e) => updateDraftItem(item.tempId, { stem: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>

                    {item.options && item.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {item.options.map((opt, oIdx) => (
                          <div key={opt.label} className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#0B1F3A] w-6">
                              {opt.label}.
                            </span>
                            <input
                              type="text"
                              disabled={item.approved}
                              value={opt.text}
                              onChange={(e) => {
                                const nextOpts = [...item.options];
                                nextOpts[oIdx] = { ...opt, text: e.target.value };
                                updateDraftItem(item.tempId, { options: nextOpts });
                              }}
                              className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Kunci Jawaban</label>
                        <input
                          type="text"
                          disabled={item.approved}
                          value={
                            item.questionType === 'pg_kompleks'
                              ? (item.complexKeys || []).join(', ')
                              : item.answerKey
                          }
                          onChange={(e) => {
                            if (item.questionType === 'pg_kompleks') {
                              updateDraftItem(item.tempId, {
                                complexKeys: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              });
                            } else {
                              updateDraftItem(item.tempId, { answerKey: e.target.value });
                            }
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Bobot Skor</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          disabled={item.approved}
                          value={item.weight}
                          onChange={(e) =>
                            updateDraftItem(item.tempId, { weight: Number(e.target.value) || 1 })
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                        />
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1">
                      <div>
                        <span className="font-semibold text-slate-700">Pembahasan: </span>
                        {item.explanation}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700">Pedoman Penskoran: </span>
                        {item.rubric}
                      </div>
                      <div className="text-slate-500">
                        <span className="font-semibold">Kesesuaian: </span>
                        {item.alignmentNote}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
