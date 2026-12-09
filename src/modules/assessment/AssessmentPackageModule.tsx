import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Copy, Eye, FolderKanban, Lock, Plus, Trash2 } from 'lucide-react';
import { saveAssessmentPackage } from '../../services/firestoreData';
import {
  AcademicYear,
  AssessmentPackage,
  PackageQuestionItem,
  QuestionWithKey,
  Semester,
  Subject,
} from '../../types/sipena';

interface AssessmentPackageModuleProps {
  currentUserUid: string;
  subjects: Subject[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  questions: QuestionWithKey[];
  packages: AssessmentPackage[];
  onReload: () => Promise<void>;
}

export const AssessmentPackageModule: React.FC<AssessmentPackageModuleProps> = ({
  currentUserUid,
  subjects,
  academicYears,
  semesters,
  questions,
  packages,
  onReload,
}) => {
  const approvedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'approved'),
    [questions]
  );

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [subjectName, setSubjectName] = useState(subjects[0]?.name || 'Matematika');
  const [gradeLevel, setGradeLevel] = useState('VII');
  const [semesterName, setSemesterName] = useState(semesters[0]?.name || 'Ganjil');
  const [academicYearName, setAcademicYearName] = useState(academicYears[0]?.name || '2026/2027');
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [instructions, setInstructions] = useState(
    'Bacalah setiap soal dengan teliti sebelum menjawab. Kerjakan secara mandiri dan jujur.'
  );
  const [selectedItems, setSelectedItems] = useState<PackageQuestionItem[]>([]);
  const [version, setVersion] = useState(1);

  const [previewPkg, setPreviewPkg] = useState<AssessmentPackage | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const availableQuestions = useMemo(() => {
    const chosenIds = new Set(selectedItems.map((i) => i.questionId));
    return approvedQuestions.filter(
      (q) => !chosenIds.has(q.id) && (subjectName === 'ALL' || q.subjectName === subjectName)
    );
  }, [approvedQuestions, selectedItems, subjectName]);

  const totalWeight = useMemo(
    () => selectedItems.reduce((sum, item) => sum + (Number(item.weight) || 0), 0),
    [selectedItems]
  );

  const addQuestionToPackage = (q: QuestionWithKey) => {
    setSelectedItems((prev) => [
      ...prev,
      {
        questionId: q.id,
        order: prev.length + 1,
        weight: q.weight,
        questionType: q.questionType,
        stem: q.stem,
        options: q.options || [],
        matchingPairs: q.matchingPairs || [],
        scoringMethod: q.scoringMethod || 'standard',
        snapshotKey: q.keyData
          ? {
              answerKey: q.keyData.answerKey,
              complexKeys: q.keyData.complexKeys,
              acceptedAnswers: q.keyData.acceptedAnswers,
              matchingKeys: q.keyData.matchingKeys,
              explanation: q.keyData.explanation,
              rubric: q.keyData.rubric,
            }
          : undefined,
      },
    ]);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= selectedItems.length) return;
    const copy = [...selectedItems];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setSelectedItems(copy.map((it, idx) => ({ ...it, order: idx + 1 })));
  };

  const handleSave = async (targetStatus: 'draft' | 'published') => {
    if (!title.trim() || selectedItems.length === 0) {
      setMessage('Nama paket dan minimal 1 butir soal wajib dipilih.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await saveAssessmentPackage(
        {
          title: title.trim(),
          subjectName,
          gradeLevel,
          semesterName,
          academicYearName,
          durationMinutes: Number(durationMinutes) || 60,
          instructions,
          questionItems: selectedItems.map((it, idx) => ({ ...it, order: idx + 1 })),
          totalWeight,
          version,
          status: targetStatus,
          ownerId: currentUserUid,
          deleted: false,
        },
        editingId
      );
      setEditingId(undefined);
      setTitle('');
      setSelectedItems([]);
      setVersion(1);
      await onReload();
      setMessage(
        targetStatus === 'published'
          ? 'Paket asesmen berhasil diterbitkan dengan snapshot soal terkunci.'
          : 'Draf paket asesmen disimpan.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewVersion = (pkg: AssessmentPackage) => {
    setEditingId(undefined);
    setTitle(pkg.title);
    setSubjectName(pkg.subjectName);
    setGradeLevel(pkg.gradeLevel);
    setSemesterName(pkg.semesterName);
    setAcademicYearName(pkg.academicYearName);
    setDurationMinutes(pkg.durationMinutes);
    setInstructions(pkg.instructions);
    setSelectedItems(pkg.questionItems || []);
    setVersion((pkg.version || 1) + 1);
    setMessage(`Menyusun versi baru v${(pkg.version || 1) + 1} dari paket "${pkg.title}".`);
  };

  const handleDuplicate = async (pkg: AssessmentPackage) => {
    setBusy(true);
    try {
      await saveAssessmentPackage({
        ...pkg,
        title: `${pkg.title} (Salinan)`,
        version: 1,
        status: 'draft',
        ownerId: currentUserUid,
      });
      await onReload();
      setMessage('Paket berhasil diduplikasi sebagai draf.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A] font-medium">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Penyusun Paket */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[#1D4ED8]" />
              <span>Penyusun Paket Asesmen (Versi v{version})</span>
            </h2>
            <span className="text-xs font-mono text-slate-600 tabular-nums">
              {selectedItems.length} Soal · Total Bobot {totalWeight}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Paket Asesmen</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mis. Asesmen Sumatif Tengah Semester IPA VII"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Durasi (menit)</label>
              <input
                type="number"
                min={10}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <option value="ALL">Semua Mapel</option>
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <input
                type="text"
                value={semesterName}
                onChange={(e) => setSemesterName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Petunjuk Pengerjaan</label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          {/* Butir Soal Terpilih */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Komposisi Soal dalam Paket ({selectedItems.length})
            </h3>
            {selectedItems.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                Pilih butir soal yang disetujui dari daftar Bank Soal di sebelah kanan.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {selectedItems.map((item, idx) => (
                  <div key={item.questionId} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono font-bold text-[#0B1F3A] mr-2">#{idx + 1}</span>
                      <span className="font-mono text-slate-500 mr-2">[{item.questionType}]</span>
                      <span className="text-slate-800 line-clamp-1">{item.stem}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={item.weight}
                        onChange={(e) => {
                          const w = Number(e.target.value) || 1;
                          setSelectedItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, weight: w } : x))
                          );
                        }}
                        className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-center"
                        title="Bobot soal"
                      />
                      <button type="button" onClick={() => moveItem(idx, -1)} className="p-1 text-slate-500 hover:text-[#0B1F3A]">
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => moveItem(idx, 1)} className="p-1 text-slate-500 hover:text-[#0B1F3A]">
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItems((prev) =>
                            prev.filter((_, i) => i !== idx).map((x, i) => ({ ...x, order: i + 1 }))
                          )
                        }
                        className="p-1 text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSave('draft')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
            >
              Simpan Draf
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSave('published')}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#E5C158]" />
              <span>Terbitkan Paket (Kunci Versi)</span>
            </button>
          </div>
        </div>

        {/* Pilihan Soal dari Bank Soal */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-[#0B1F3A]">
            Bank Soal Disetujui ({availableQuestions.length})
          </h3>
          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {availableQuestions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tidak ada soal disetujui yang tersedia untuk mapel ini.
              </div>
            ) : (
              availableQuestions.map((q) => (
                <div key={q.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0B1F3A] line-clamp-2">{q.stem}</div>
                    <div className="text-slate-500 mt-1">
                      {q.subjectName} · {q.questionType} · Bobot {q.weight}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addQuestionToPackage(q)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1D4ED8] text-white font-semibold shrink-0 flex items-center gap-1 hover:bg-[#1E40AF]"
                  >
                    <Plus className="w-3 h-3" /> Tambah
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pratinjau Paket */}
      {previewPkg && (
        <div className="bg-white border border-[#1D4ED8] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A]">
                Pratinjau Paket: {previewPkg.title} (v{previewPkg.version})
              </h3>
              <p className="text-xs text-slate-500">
                {previewPkg.subjectName} · Kelas {previewPkg.gradeLevel} · {previewPkg.durationMinutes} menit
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewPkg(null)}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Tutup
            </button>
          </div>
          <ol className="space-y-3 text-sm list-decimal pl-5">
            {previewPkg.questionItems.map((it) => (
              <li key={it.questionId} className="text-slate-800">
                <div className="font-medium">{it.stem}</div>
                <div className="text-xs text-slate-500">
                  Jenis: {it.questionType} · Bobot: {it.weight}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Daftar Paket Tersimpan */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 text-sm font-bold text-[#0B1F3A]">
          Daftar Paket Asesmen ({packages.length})
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Judul Paket</th>
              <th className="py-3 px-4 font-semibold">Mapel / Kelas</th>
              <th className="py-3 px-4 font-semibold">Versi</th>
              <th className="py-3 px-4 font-semibold">Soal / Bobot</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {packages.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                  Belum ada paket asesmen tersimpan.
                </td>
              </tr>
            ) : (
              packages.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-medium">{p.title}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {p.subjectName} · Kelas {p.gradeLevel}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">v{p.version}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">
                    {p.questionItems?.length || 0} soal · {p.totalWeight} poin
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {p.status === 'published' ? (
                      <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Terbit
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Draf</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewPkg(p)}
                      className="text-[#1D4ED8] font-medium hover:underline inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> Pratinjau
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(p)}
                      className="text-slate-600 font-medium hover:text-[#0B1F3A] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplikasi
                    </button>
                    {p.status === 'published' ? (
                      <button
                        type="button"
                        onClick={() => handleCreateNewVersion(p)}
                        className="text-[#0B1F3A] font-semibold hover:underline"
                      >
                        Buat v{(p.version || 1) + 1}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(p.id);
                          setTitle(p.title);
                          setSubjectName(p.subjectName);
                          setGradeLevel(p.gradeLevel);
                          setDurationMinutes(p.durationMinutes);
                          setInstructions(p.instructions);
                          setSelectedItems(p.questionItems || []);
                          setVersion(p.version || 1);
                        }}
                        className="text-[#0B1F3A] font-semibold hover:underline"
                      >
                        Sunting Draf
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
