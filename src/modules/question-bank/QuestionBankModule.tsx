import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, Eye, FileSpreadsheet, Plus, Search, Trash2, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  saveQuestionWithKey,
  softDeleteQuestion,
} from '../../services/firestoreData';
import {
  DifficultyLevel,
  QuestionType,
  QuestionWithKey,
  ScoringMethod,
  Subject,
  UserRole,
} from '../../types/sipena';

interface QuestionBankModuleProps {
  currentUserUid: string;
  currentUserName: string;
  role: UserRole;
  subjects: Subject[];
  questions: QuestionWithKey[];
  onReload: () => Promise<void>;
}

export const QuestionBankModule: React.FC<QuestionBankModuleProps> = ({
  currentUserUid,
  currentUserName,
  role,
  subjects,
  questions,
  onReload,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [showForm, setShowForm] = useState(false);
  const [previewItem, setPreviewItem] = useState<QuestionWithKey | null>(null);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [subjectName, setSubjectName] = useState(subjects[0]?.name || 'Matematika');
  const [gradeLevel, setGradeLevel] = useState('VII');
  const [topic, setTopic] = useState('');
  const [questionType, setQuestionType] = useState<QuestionType>('pg');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('sedang');
  const [stem, setStem] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [answerKey, setAnswerKey] = useState('A');
  const [acceptedAnswersText, setAcceptedAnswersText] = useState('');
  const [scoringMethod, setScoringMethod] = useState<ScoringMethod>('standard');
  const [weight, setWeight] = useState(2);
  const [explanation, setExplanation] = useState('');
  const [rubric, setRubric] = useState('');
  const [status, setStatus] = useState<'draft' | 'approved'>('approved');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const filtered = useMemo(() => {
    return questions.filter((q) => {
      if (filterSubject !== 'ALL' && q.subjectName !== filterSubject) return false;
      if (filterType !== 'ALL' && q.questionType !== filterType) return false;
      if (filterStatus !== 'ALL' && q.status !== filterStatus) return false;
      if (
        searchTerm &&
        !q.stem.toLowerCase().includes(searchTerm.toLowerCase()) &&
        !q.topic.toLowerCase().includes(searchTerm.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [questions, filterSubject, filterType, filterStatus, searchTerm]);

  const resetForm = () => {
    setEditingId(undefined);
    setTopic('');
    setStem('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setAnswerKey('A');
    setAcceptedAnswersText('');
    setExplanation('');
    setRubric('');
    setWeight(2);
    setStatus('approved');
  };

  const openEdit = (q: QuestionWithKey) => {
    setEditingId(q.id);
    setSubjectName(q.subjectName);
    setGradeLevel(q.gradeLevel || 'VII');
    setTopic(q.topic || '');
    setQuestionType(q.questionType);
    setDifficulty(q.difficulty || 'sedang');
    setStem(q.stem);
    setOptA(q.options?.[0]?.text || '');
    setOptB(q.options?.[1]?.text || '');
    setOptC(q.options?.[2]?.text || '');
    setOptD(q.options?.[3]?.text || '');
    setAnswerKey(
      q.questionType === 'pg_kompleks'
        ? (q.keyData?.complexKeys || []).join(', ')
        : q.keyData?.answerKey || ''
    );
    setAcceptedAnswersText((q.keyData?.acceptedAnswers || []).join('; '));
    setScoringMethod(q.scoringMethod || 'standard');
    setWeight(q.weight || 2);
    setExplanation(q.keyData?.explanation || '');
    setRubric(q.keyData?.rubric || '');
    setStatus(q.status === 'draft' ? 'draft' : 'approved');
    setShowForm(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      const options =
        questionType === 'pg' || questionType === 'pg_kompleks'
          ? [
              { label: 'A', text: optA },
              { label: 'B', text: optB },
              { label: 'C', text: optC },
              { label: 'D', text: optD },
            ].filter((o) => o.text.trim().length > 0)
          : questionType === 'benar_salah'
          ? [
              { label: 'Benar', text: 'Benar' },
              { label: 'Salah', text: 'Salah' },
            ]
          : [];

      const complexKeys =
        questionType === 'pg_kompleks'
          ? answerKey
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : [];

      const acceptedAnswers =
        questionType === 'isian_singkat'
          ? acceptedAnswersText
              .split(';')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      await saveQuestionWithKey(
        {
          subjectName,
          gradeLevel,
          topic: topic || 'Umum',
          questionType,
          difficulty,
          stem,
          options,
          weight: Number(weight) || 2,
          scoringMethod,
          status,
          sourceType: 'manual',
          ownerId: currentUserUid,
          ownerName: currentUserName,
          deleted: false,
        },
        {
          answerKey: answerKey.trim(),
          complexKeys,
          acceptedAnswers,
          explanation,
          rubric,
        },
        editingId
      );

      resetForm();
      setShowForm(false);
      await onReload();
      setFeedback('Butir soal berhasil disimpan ke Bank Soal.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (q: QuestionWithKey) => {
    setBusy(true);
    try {
      await saveQuestionWithKey(
        {
          subjectName: q.subjectName,
          gradeLevel: q.gradeLevel,
          topic: q.topic,
          questionType: q.questionType,
          difficulty: q.difficulty,
          stem: `${q.stem} (Salinan)`,
          options: q.options || [],
          matchingPairs: q.matchingPairs || [],
          weight: q.weight,
          scoringMethod: q.scoringMethod,
          status: 'draft',
          sourceType: 'manual',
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
      await onReload();
      setFeedback('Soal berhasil diduplikasi sebagai draf.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setFeedback('');
    try {
      let rows: Record<string, unknown>[] = [];
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : parsed.questions || [];
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.SheetNames[0];
        if (sheet) rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet]);
      }

      let imported = 0;
      for (const r of rows.slice(0, 100)) {
        const stemVal = String(r.stem ?? r.soal ?? r.pertanyaan ?? '').trim();
        if (!stemVal) continue;
        const opts = [
          { label: 'A', text: String(r.opsi_a ?? r.A ?? r.optionA ?? '') },
          { label: 'B', text: String(r.opsi_b ?? r.B ?? r.optionB ?? '') },
          { label: 'C', text: String(r.opsi_c ?? r.C ?? r.optionC ?? '') },
          { label: 'D', text: String(r.opsi_d ?? r.D ?? r.optionD ?? '') },
        ].filter((o) => o.text.length > 0);

        await saveQuestionWithKey(
          {
            subjectName: String(r.subjectName ?? r.mapel ?? subjectName),
            gradeLevel: String(r.gradeLevel ?? r.kelas ?? 'VII'),
            topic: String(r.topic ?? r.materi ?? 'Impor'),
            questionType: (String(r.questionType ?? r.jenis ?? 'pg') as QuestionType) || 'pg',
            difficulty: 'sedang',
            stem: stemVal,
            options: opts,
            weight: Number(r.weight ?? r.bobot ?? 2) || 2,
            scoringMethod: 'standard',
            status: 'approved',
            sourceType: 'import',
            ownerId: currentUserUid,
            ownerName: currentUserName,
            deleted: false,
          },
          {
            answerKey: String(r.answerKey ?? r.kunci ?? 'A'),
            explanation: String(r.explanation ?? r.pembahasan ?? ''),
            rubric: String(r.rubric ?? ''),
          }
        );
        imported += 1;
      }
      await onReload();
      setFeedback(`Berhasil mengimpor ${imported} butir soal dari ${file.name}.`);
    } catch (err: any) {
      setFeedback(err?.message || 'Gagal mengimpor berkas soal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari pertanyaan atau materi..."
              className="pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white w-64"
            />
          </div>

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Mapel</option>
            {Array.from(new Set(questions.map((q) => q.subjectName))).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Jenis</option>
            <option value="pg">Pilihan Ganda</option>
            <option value="pg_kompleks">PG Kompleks</option>
            <option value="benar_salah">Benar-Salah</option>
            <option value="menjodohkan">Menjodohkan</option>
            <option value="isian_singkat">Isian Singkat</option>
            <option value="uraian">Uraian</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="approved">Disetujui</option>
            <option value="draft">Draf</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="cursor-pointer px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-2 whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Impor Excel / JSON</span>
            <input
              type="file"
              accept=".xlsx,.xls,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((v) => !v);
            }}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#16345E] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Soal Manual</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A]">
          {feedback}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSaveManual} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              {editingId ? 'Sunting Butir Soal' : 'Tambah Butir Soal Manual'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Tutup
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
              <input
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="VII">VII</option>
                <option value="VIII">VIII</option>
                <option value="IX">IX</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Soal</label>
              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value as QuestionType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="pg">Pilihan Ganda</option>
                <option value="pg_kompleks">PG Kompleks</option>
                <option value="benar_salah">Benar - Salah</option>
                <option value="isian_singkat">Isian Singkat</option>
                <option value="uraian">Uraian</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Materi / Topik</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Topik materi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Teks Soal</label>
            <textarea
              rows={3}
              required
              value={stem}
              onChange={(e) => setStem(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {(questionType === 'pg' || questionType === 'pg_kompleks') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Pilihan A" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input type="text" required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Pilihan B" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input type="text" value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Pilihan C" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              <input type="text" value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Pilihan D" className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {questionType === 'pg_kompleks' ? 'Kunci (mis. A, C)' : 'Kunci Jawaban'}
              </label>
              <input
                type="text"
                value={answerKey}
                onChange={(e) => setAnswerKey(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Metode Skor</label>
              <select
                value={scoringMethod}
                onChange={(e) => setScoringMethod(e.target.value as ScoringMethod)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="standard">Standar</option>
                <option value="all_correct">Semua Benar</option>
                <option value="partial">Parsial</option>
                <option value="custom">Khusus Guru</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bobot</label>
              <input
                type="number"
                min={1}
                max={100}
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'approved')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="approved">Disetujui</option>
                <option value="draft">Draf</option>
              </select>
            </div>
          </div>

          {questionType === 'isian_singkat' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alternatif Jawaban Diterima (pisahkan dengan titik koma ;)
              </label>
              <input
                type="text"
                value={acceptedAnswersText}
                onChange={(e) => setAcceptedAnswersText(e.target.value)}
                placeholder="fotosintesis; foto sintesis"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Pembahasan singkat"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={rubric}
              onChange={(e) => setRubric(e.target.value)}
              placeholder="Pedoman penskoran"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg"
          >
            {busy ? 'Menyimpan...' : 'Simpan Soal'}
          </button>
        </form>
      )}

      {previewItem && (
        <div className="bg-white border border-[#1D4ED8] rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Pratinjau Butir Soal · {previewItem.subjectName}
            </h3>
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Tutup Pratinjau
            </button>
          </div>
          <p className="text-sm text-[#0B1F3A] whitespace-pre-wrap">{previewItem.stem}</p>
          {previewItem.options?.length > 0 && (
            <ul className="space-y-1 text-sm text-slate-700">
              {previewItem.options.map((o) => (
                <li key={o.label}>
                  <span className="font-mono font-bold mr-2">{o.label}.</span>
                  {o.text}
                </li>
              ))}
            </ul>
          )}
          <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
            <div>
              <span className="font-semibold">Kunci: </span>
              <span className="font-mono">
                {previewItem.questionType === 'pg_kompleks'
                  ? (previewItem.keyData?.complexKeys || []).join(', ')
                  : previewItem.keyData?.answerKey || '-'}
              </span>
            </div>
            <div>
              <span className="font-semibold">Pembahasan: </span>
              {previewItem.keyData?.explanation || '-'}
            </div>
          </div>
        </div>
      )}

      {/* Tabel Bank Soal */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Soal & Materi</th>
              <th className="py-3 px-4 font-semibold">Mapel / Kelas</th>
              <th className="py-3 px-4 font-semibold">Jenis</th>
              <th className="py-3 px-4 font-semibold">Bobot</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                  <FileSpreadsheet className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  Belum ada butir soal sesuai filter. Gunakan Penyusun Soal AI atau Tambah Soal Manual.
                </td>
              </tr>
            ) : (
              filtered.map((q) => {
                const canModify = role === 'admin' || role === 'wakakur' || q.ownerId === currentUserUid;
                return (
                  <tr key={q.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-medium text-[#0B1F3A] line-clamp-2">{q.stem}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {q.topic || 'Umum'} · {q.sourceType.toUpperCase()} · {q.ownerName || 'Guru'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium">{q.subjectName}</div>
                      <div className="text-slate-500">Kelas {q.gradeLevel}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono">{q.questionType}</td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums">{q.weight}</td>
                    <td className="py-3 px-4 text-xs">
                      {q.status === 'approved' ? (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Disetujui
                        </span>
                      ) : (
                        <span className="text-amber-700 font-semibold">Draf</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(q)}
                        className="text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" /> Pratinjau
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(q)}
                        className="text-xs font-medium text-slate-600 hover:text-[#0B1F3A] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" /> Duplikasi
                      </button>
                      {canModify && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(q)}
                            className="text-xs font-medium text-[#0B1F3A] hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await softDeleteQuestion(q.id);
                              await onReload();
                            }}
                            className="text-xs text-red-600 hover:text-red-800 inline-flex items-center"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
