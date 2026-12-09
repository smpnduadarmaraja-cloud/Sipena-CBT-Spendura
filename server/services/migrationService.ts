import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import {
  MigrationFieldMap,
  QuestionType,
  QuestionWithKey,
  Student,
} from '../../src/types/sipena.ts';

export interface LegacyAnalysisReport {
  sourceName: string;
  sourceFormat: 'json' | 'csv' | 'xlsx' | 'sql_dump' | 'html_localstorage';
  detectedTechnology: string;
  detectedEntities: {
    questions: number;
    students: number;
    results: number;
  };
  fieldMappings: MigrationFieldMap[];
  validationIssues: string[];
  parsedQuestions: QuestionWithKey[];
  parsedStudents: Student[];
  parsedResults: Array<{
    participantNumber: string;
    studentName: string;
    examTitle: string;
    legacyScore: number;
  }>;
}

function normalizeQuestionType(raw: unknown): QuestionType {
  const val = String(raw || '').toLowerCase().trim();
  if (val.includes('kompleks') || val === 'pg_kompleks' || val === 'multiple_response') return 'pg_kompleks';
  if (val.includes('benar') || val === 'true_false' || val === 'bs') return 'benar_salah';
  if (val.includes('jodoh') || val === 'matching') return 'menjodohkan';
  if (val.includes('isian') || val === 'short_answer') return 'isian_singkat';
  if (val.includes('uraian') || val === 'essay' || val === 'esai') return 'uraian';
  return 'pg';
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function analyzeLegacySource(
  fileName: string,
  buffer: Buffer,
  ownerId: string
): LegacyAnalysisReport {
  const lower = fileName.toLowerCase();
  const validationIssues: string[] = [];
  const parsedQuestions: QuestionWithKey[] = [];
  const parsedStudents: Student[] = [];
  const parsedResults: Array<{
    participantNumber: string;
    studentName: string;
    examTitle: string;
    legacyScore: number;
  }> = [];

  let sourceFormat: LegacyAnalysisReport['sourceFormat'] = 'json';
  let detectedTechnology = 'JSON Export Aplikasi Lama';
  let rows: Record<string, unknown>[] = [];

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    sourceFormat = 'xlsx';
    detectedTechnology = 'Microsoft Excel Workbook (.xlsx)';
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (firstSheet) {
      rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet]);
    }
  } else if (lower.endsWith('.csv')) {
    sourceFormat = 'csv';
    detectedTechnology = 'CSV Tabular Export';
    const text = buffer.toString('utf-8');
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length >= 2) {
      const headers = splitCsvLine(lines[0]);
      rows = lines.slice(1).map((line) => {
        const vals = splitCsvLine(line);
        const obj: Record<string, unknown> = {};
        headers.forEach((h, i) => {
          obj[h] = vals[i] ?? '';
        });
        return obj;
      });
    }
  } else if (lower.endsWith('.sql')) {
    sourceFormat = 'sql_dump';
    detectedTechnology = 'SQL Dump (MySQL / PostgreSQL)';
    const sqlText = buffer.toString('utf-8');
    const insertMatches = Array.from(
      sqlText.matchAll(/INSERT\s+INTO\s+[`"]?(\w+)[`"]?\s*\(([^)]+)\)\s*VALUES\s*\(([^;]+)\);/gi)
    );
    for (const m of insertMatches) {
      const table = m[1].toLowerCase();
      const cols = m[2].split(',').map((c) => c.trim().replace(/[`"]/g, ''));
      const vals = splitCsvLine(m[3].replace(/'/g, '"'));
      const obj: Record<string, unknown> = { __table: table };
      cols.forEach((c, idx) => {
        obj[c] = vals[idx] ?? '';
      });
      rows.push(obj);
    }
    if (rows.length === 0) {
      validationIssues.push('File SQL tidak berisi pernyataan INSERT INTO standar yang dapat dipetakan otomatis.');
    }
  } else {
    const rawText = buffer.toString('utf-8').trim();
    if (rawText.includes('<html') || rawText.includes('localStorage')) {
      sourceFormat = 'html_localstorage';
      detectedTechnology = 'Aplikasi HTML + LocalStorage/IndexedDB';
      const jsonBlock = rawText.match(/\{[\s\S]*\}/);
      if (jsonBlock) {
        try {
          const parsed = JSON.parse(jsonBlock[0]) as Record<string, unknown>;
          if (Array.isArray(parsed.questions)) rows.push(...(parsed.questions as Record<string, unknown>[]));
          if (Array.isArray(parsed.students)) rows.push(...(parsed.students as Record<string, unknown>[]));
        } catch {
          validationIssues.push('HTML terdeteksi, namun ekspor JSON dari LocalStorage perlu diekspor melalui utilitas ekspor JSON.');
        }
      }
    } else {
      sourceFormat = 'json';
      const parsed = JSON.parse(rawText) as unknown;
      if (Array.isArray(parsed)) {
        rows = parsed as Record<string, unknown>[];
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.questions)) rows.push(...(obj.questions as Record<string, unknown>[]));
        if (Array.isArray(obj.soal)) rows.push(...(obj.soal as Record<string, unknown>[]));
        if (Array.isArray(obj.students)) rows.push(...(obj.students as Record<string, unknown>[]));
        if (Array.isArray(obj.peserta)) rows.push(...(obj.peserta as Record<string, unknown>[]));
        if (Array.isArray(obj.results)) rows.push(...(obj.results as Record<string, unknown>[]));
        if (Array.isArray(obj.nilai)) rows.push(...(obj.nilai as Record<string, unknown>[]));
        if (rows.length === 0) rows = [obj];
      }
    }
  }

  // Classify rows into questions, students, and legacy results (never altering legacy keys/scores)
  for (const row of rows) {
    const hasQuestion =
      row.stem !== undefined ||
      row.soal !== undefined ||
      row.pertanyaan !== undefined ||
      row.question !== undefined;
    const hasStudent =
      row.participantNumber !== undefined ||
      row.nomor_peserta !== undefined ||
      row.nisn !== undefined ||
      row.nama_siswa !== undefined;
    const hasScore = row.legacyScore !== undefined || row.nilai !== undefined || row.score !== undefined;

    if (hasQuestion) {
      const id = `mig-q-${crypto.randomUUID().slice(0, 8)}`;
      const stem = String(row.stem ?? row.soal ?? row.pertanyaan ?? row.question ?? '').trim();
      const key = String(row.answerKey ?? row.kunci ?? row.kunci_jawaban ?? row.key ?? '').trim();
      const options = [
        { label: 'A', text: String(row.opsi_a ?? row.optionA ?? row.a ?? '') },
        { label: 'B', text: String(row.opsi_b ?? row.optionB ?? row.b ?? '') },
        { label: 'C', text: String(row.opsi_c ?? row.optionC ?? row.c ?? '') },
        { label: 'D', text: String(row.opsi_d ?? row.optionD ?? row.d ?? '') },
      ].filter((o) => o.text.length > 0);

      if (!stem) {
        validationIssues.push('Terdapat baris soal tanpa teks pertanyaan.');
      } else {
        const qType = normalizeQuestionType(row.questionType ?? row.jenis ?? row.type);
        if ((qType === 'pg' || qType === 'benar_salah') && !key) {
          validationIssues.push(`Soal "${stem.slice(0, 40)}..." tidak memiliki kunci jawaban.`);
        }
        parsedQuestions.push({
          id,
          subjectName: String(row.subjectName ?? row.mapel ?? row.mata_pelajaran ?? 'Umum'),
          gradeLevel: String(row.gradeLevel ?? row.kelas ?? 'VII'),
          topic: String(row.topic ?? row.materi ?? 'Migrasi Aplikasi Lama'),
          questionType: qType,
          difficulty: 'sedang',
          stem,
          options: Array.isArray(row.options) ? (row.options as { label: string; text: string }[]) : options,
          weight: Number(row.weight ?? row.bobot ?? 2) || 2,
          scoringMethod: 'standard',
          status: 'approved',
          sourceType: 'migration',
          ownerId,
          deleted: false,
          keyData: {
            questionId: id,
            answerKey: key,
            explanation: String(row.explanation ?? row.pembahasan ?? ''),
            rubric: String(row.rubric ?? row.pedoman ?? 'Sesuai kunci aplikasi lama (preserved).'),
            ownerId,
          },
        });
      }
    }

    if (hasStudent && !hasScore) {
      const participantNumber = String(
        row.participantNumber ?? row.nomor_peserta ?? row.nisn ?? `P-${crypto.randomUUID().slice(0, 5)}`
      );
      const fullName = String(row.fullName ?? row.nama_siswa ?? row.nama ?? '').trim();
      const className = String(row.className ?? row.kelas ?? 'VII-A');
      if (fullName) {
        parsedStudents.push({
          id: `mig-s-${crypto.randomUUID().slice(0, 8)}`,
          participantNumber,
          nisn: String(row.nisn ?? ''),
          nis: String(row.nis ?? ''),
          fullName,
          className,
          active: true,
          deleted: false,
        });
      }
    }

    if (hasScore) {
      parsedResults.push({
        participantNumber: String(row.participantNumber ?? row.nomor_peserta ?? '-'),
        studentName: String(row.studentName ?? row.nama_siswa ?? row.nama ?? 'Peserta'),
        examTitle: String(row.examTitle ?? row.ujian ?? 'Ujian Aplikasi Lama'),
        legacyScore: Number(row.legacyScore ?? row.nilai ?? row.score ?? 0),
      });
    }
  }

  const fieldMappings: MigrationFieldMap[] = [
    {
      sourceName: fileName,
      oldField: 'soal / pertanyaan / stem',
      newTable: 'questions',
      newField: 'stem',
      dataType: 'TEXT',
      conversionRule: 'Trim whitespace, pertahankan teks asli',
      validationStatus: parsedQuestions.length > 0 ? 'valid' : 'warning',
    },
    {
      sourceName: fileName,
      oldField: 'kunci / kunci_jawaban / answerKey',
      newTable: 'question_keys',
      newField: 'answer_key',
      dataType: 'TEXT',
      conversionRule: 'Salin identik tanpa mengubah kunci lama',
      validationStatus: parsedQuestions.every((q) => q.keyData?.answerKey || q.questionType === 'uraian')
        ? 'valid'
        : 'warning',
    },
    {
      sourceName: fileName,
      oldField: 'nomor_peserta / nisn / nama_siswa',
      newTable: 'students',
      newField: 'participant_number, full_name',
      dataType: 'VARCHAR',
      conversionRule: 'Normalisasi spasi, deteksi duplikasi nomor peserta',
      validationStatus: parsedStudents.length > 0 ? 'valid' : 'unmapped',
    },
    {
      sourceName: fileName,
      oldField: 'nilai / score',
      newTable: 'exam_scores',
      newField: 'final_grade',
      dataType: 'NUMERIC(5,2)',
      conversionRule: 'Pertahankan nilai historis apa adanya',
      validationStatus: parsedResults.length > 0 ? 'valid' : 'unmapped',
    },
  ];

  return {
    sourceName: fileName,
    sourceFormat,
    detectedTechnology,
    detectedEntities: {
      questions: parsedQuestions.length,
      students: parsedStudents.length,
      results: parsedResults.length,
    },
    fieldMappings,
    validationIssues,
    parsedQuestions,
    parsedStudents,
    parsedResults,
  };
}
