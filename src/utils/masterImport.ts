import * as XLSX from 'xlsx';
import { SchoolClass, Student, Teacher } from '../types/sipena';

export interface TeacherImportRowData {
  fullName: string;
  nip: string;
  email: string;
  subjectNames: string[];
  active: boolean;
}

export interface TeacherImportPreviewRow {
  rowNumber: number;
  status: 'new' | 'duplicate' | 'invalid';
  reason: string;
  matchedTeacherId?: string;
  data: TeacherImportRowData;
}

export interface StudentImportRowData {
  participantNumber: string;
  nisn: string;
  nis: string;
  fullName: string;
  className: string;
  classId?: string;
  gender: 'L' | 'P';
  active: boolean;
}

export interface StudentImportPreviewRow {
  rowNumber: number;
  status: 'new' | 'duplicate' | 'invalid';
  reason: string;
  matchedStudentId?: string;
  isNewClass: boolean;
  data: StudentImportRowData;
}

const TEACHER_HEADERS = [
  'Nama Lengkap (Wajib)',
  'NIP / NUPTK',
  'Email',
  'Mata Pelajaran (Pisah Koma)',
  'Status Aktif (Ya/Tidak)',
];

const STUDENT_HEADERS = [
  'No. Peserta CBT (Wajib)',
  'NISN',
  'NIS',
  'Nama Lengkap (Wajib)',
  'Kelas (Wajib)',
  'Jenis Kelamin (L/P)',
  'Status Aktif (Ya/Tidak)',
];

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeRowRecord(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    const nk = normalizeKey(k);
    if (!nk) continue;
    out[nk] = String(v ?? '').trim();
  }
  return out;
}

function pickField(norm: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = norm[normalizeKey(alias)];
    if (val !== undefined && val !== '') return val;
  }
  return '';
}

function parseBoolStatus(raw: string): boolean {
  if (!raw) return true;
  const v = raw.trim().toLowerCase();
  if (['tidak', 'nonaktif', 'no', 'false', '0', 'n'].includes(v)) return false;
  return true;
}

function parseGender(raw: string): 'L' | 'P' {
  const v = raw.trim().toLowerCase();
  if (v === 'p' || v.startsWith('perempuan') || v === 'pr' || v === 'f' || v === 'female') {
    return 'P';
  }
  return 'L';
}

function sanitizeSheetCell(val: string): string {
  // Neutralize Excel formula injection on export
  if (/^[=+\-@]/.test(val)) return `'${val}`;
  return val;
}

function triggerDownloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function buildTeacherTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.aoa_to_sheet([TEACHER_HEADERS]);
  wsData['!cols'] = [{ wch: 32 }, { wch: 22 }, { wch: 28 }, { wch: 32 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Guru');

  const guideRows = [
    ['PETUNJUK PENGISIAN TEMPLATE DATA GURU — SIPENA CBT SMP NEGERI 2 DARMARAJA'],
    ['Kolom', 'Keterangan', 'Contoh Format (Isikan pada Sheet "Data Guru")'],
    ['Nama Lengkap (Wajib)', 'Nama lengkap guru beserta gelar akademik.', 'Drs. Budi Hartono, M.Pd.'],
    ['NIP / NUPTK', 'Nomor Induk Pegawai atau NUPTK (boleh dikosongkan).', '197805122005011004'],
    ['Email', 'Alamat email aktif akun guru (opsional).', 'budi.guru@smpn2darmaraja.sch.id'],
    ['Mata Pelajaran (Pisah Koma)', 'Satu atau beberapa mata pelajaran dipisah tanda koma.', 'IPA, Informatika'],
    ['Status Aktif (Ya/Tidak)', 'Isi "Ya" jika aktif mengajar atau "Tidak" jika nonaktif.', 'Ya'],
    ['Catatan Penting', 'Jangan mengubah nama kolom pada baris pertama sheet "Data Guru".', ''],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 28 }, { wch: 52 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');
  return wb;
}

export function downloadTeacherTemplateXlsx() {
  const wb = buildTeacherTemplateWorkbook();
  XLSX.writeFile(wb, 'Template_Import_Data_Guru_SIPENA.xlsx');
}

export function downloadTeacherTemplateCsv() {
  const csv = `${TEACHER_HEADERS.join(',')}\n`;
  triggerDownloadBlob(
    new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
    'Template_Import_Data_Guru_SIPENA.csv'
  );
}

export function buildStudentTemplateWorkbook(classes: SchoolClass[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.aoa_to_sheet([STUDENT_HEADERS]);
  wsData['!cols'] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 16 },
    { wch: 32 },
    { wch: 18 },
    { wch: 20 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Peserta');

  const classListText =
    classes.length > 0 ? classes.map((c) => sanitizeSheetCell(c.name)).join(', ') : 'VII-A, VII-B, VIII-A, IX-A';
  const guideRows = [
    ['PETUNJUK PENGISIAN TEMPLATE DATA PESERTA DIDIK — SIPENA CBT SMP NEGERI 2 DARMARAJA'],
    ['Kolom', 'Keterangan', 'Contoh Format (Isikan pada Sheet "Data Peserta")'],
    ['No. Peserta CBT (Wajib)', 'Nomor unik peserta yang dipakai saat login CBT LAN.', '26-07-001'],
    ['NISN', 'Nomor Induk Siswa Nasional (10 digit, opsional).', '0123456789'],
    ['NIS', 'Nomor Induk Siswa sekolah (opsional).', '262707001'],
    ['Nama Lengkap (Wajib)', 'Nama lengkap peserta didik sesuai dapodik.', 'Siti Nurhaliza'],
    ['Kelas (Wajib)', `Rombel terdaftar saat ini: ${classListText}`, 'VII-A'],
    ['Jenis Kelamin (L/P)', 'Isi "L" untuk Laki-laki atau "P" untuk Perempuan.', 'P'],
    ['Status Aktif (Ya/Tidak)', 'Isi "Ya" jika aktif mengikuti asesmen atau "Tidak".', 'Ya'],
    ['Catatan Penting', 'Jangan mengubah nama kolom pada baris pertama sheet "Data Peserta".', ''],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 26 }, { wch: 56 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');
  return wb;
}

export function downloadStudentTemplateXlsx(classes: SchoolClass[]) {
  const wb = buildStudentTemplateWorkbook(classes);
  XLSX.writeFile(wb, 'Template_Import_Data_Peserta_SIPENA.xlsx');
}

export function downloadStudentTemplateCsv() {
  const csv = `${STUDENT_HEADERS.join(',')}\n`;
  triggerDownloadBlob(
    new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
    'Template_Import_Data_Peserta_SIPENA.csv'
  );
}

function readTabularRows(buffer: ArrayBuffer): Record<string, unknown>[] {
  const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const preferredSheet =
    wb.SheetNames.find((n) => !n.toLowerCase().includes('petunjuk')) || wb.SheetNames[0];
  if (!preferredSheet) return [];
  const sheet = wb.Sheets[preferredSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

export function parseTeacherImportBuffer(
  buffer: ArrayBuffer,
  existingTeachers: Teacher[]
): TeacherImportPreviewRow[] {
  const rawRows = readTabularRows(buffer);
  const seenKeys = new Set<string>();

  return rawRows
    .map((raw, idx): TeacherImportPreviewRow | null => {
      const norm = normalizeRowRecord(raw);
      const fullName = pickField(norm, ['nama lengkap', 'nama guru', 'nama', 'fullname', 'full_name', 'namalengkap']);
      const nip = pickField(norm, ['nip', 'nip nuptk', 'nuptk']);
      const email = pickField(norm, ['email', 'surel']);
      const subjectsRaw = pickField(norm, ['mata pelajaran', 'mapel', 'matapelajaran', 'subjectnames']);
      const activeRaw = pickField(norm, ['status aktif', 'aktif', 'active']);

      // Ignore completely blank trailing rows
      if (!fullName && !nip && !email && !subjectsRaw) {
        return null;
      }

      const subjectNames = subjectsRaw
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const data: TeacherImportRowData = {
        fullName: fullName.slice(0, 160),
        nip: nip.slice(0, 40),
        email: email.slice(0, 160),
        subjectNames,
        active: parseBoolStatus(activeRaw),
      };

      if (!data.fullName) {
        return {
          rowNumber: idx + 2,
          status: 'invalid',
          reason: 'Nama lengkap guru wajib diisi.',
          data,
        };
      }

      const dedupeKey = data.nip
        ? `nip:${data.nip.toLowerCase()}`
        : data.email
        ? `email:${data.email.toLowerCase()}`
        : `name:${data.fullName.toLowerCase()}`;

      if (seenKeys.has(dedupeKey)) {
        return {
          rowNumber: idx + 2,
          status: 'invalid',
          reason: 'Baris duplikat di dalam file unggahan.',
          data,
        };
      }
      seenKeys.add(dedupeKey);

      const matched = existingTeachers.find(
        (t) =>
          !t.deleted &&
          ((data.nip && t.nip && t.nip.trim().toLowerCase() === data.nip.toLowerCase()) ||
            (data.email && t.email && t.email.trim().toLowerCase() === data.email.toLowerCase()) ||
            t.fullName.trim().toLowerCase() === data.fullName.toLowerCase())
      );

      if (matched) {
        return {
          rowNumber: idx + 2,
          status: 'duplicate',
          reason: `Sudah terdaftar (${matched.fullName}).`,
          matchedTeacherId: matched.id,
          data,
        };
      }

      return {
        rowNumber: idx + 2,
        status: 'new',
        reason: 'Siap diimpor.',
        data,
      };
    })
    .filter((item): item is TeacherImportPreviewRow => item !== null);
}

export function parseStudentImportBuffer(
  buffer: ArrayBuffer,
  existingStudents: Student[],
  classes: SchoolClass[]
): StudentImportPreviewRow[] {
  const rawRows = readTabularRows(buffer);
  const seenParticipantNumbers = new Set<string>();
  const classByName = new Map(classes.map((c) => [c.name.trim().toLowerCase(), c]));

  return rawRows
    .map((raw, idx): StudentImportPreviewRow | null => {
      const norm = normalizeRowRecord(raw);
      const participantNumber = pickField(norm, [
        'no peserta cbt',
        'no peserta',
        'nomor peserta',
        'participantnumber',
        'nomorpeserta',
        'nopeserta',
      ]);
      const nisn = pickField(norm, ['nisn']);
      const nis = pickField(norm, ['nis']);
      const fullName = pickField(norm, [
        'nama lengkap',
        'nama siswa',
        'nama peserta',
        'nama',
        'fullname',
        'full_name',
        'namalengkap',
      ]);
      const className = pickField(norm, ['kelas', 'rombel', 'classname']);
      const genderRaw = pickField(norm, ['jenis kelamin', 'jk', 'lp', 'gender', 'jeniskelamin']);
      const activeRaw = pickField(norm, ['status aktif', 'aktif', 'active']);

      if (!participantNumber && !fullName && !nisn && !className) {
        return null;
      }

      const matchedClass = className ? classByName.get(className.trim().toLowerCase()) : undefined;
      const data: StudentImportRowData = {
        participantNumber: participantNumber.slice(0, 40),
        nisn: nisn.slice(0, 32),
        nis: nis.slice(0, 32),
        fullName: fullName.slice(0, 160),
        className: (matchedClass?.name || className).slice(0, 64),
        classId: matchedClass?.id || '',
        gender: parseGender(genderRaw),
        active: parseBoolStatus(activeRaw),
      };

      const missing: string[] = [];
      if (!data.participantNumber) missing.push('No. Peserta CBT');
      if (!data.fullName) missing.push('Nama Lengkap');
      if (!data.className) missing.push('Kelas');
      if (missing.length > 0) {
        return {
          rowNumber: idx + 2,
          status: 'invalid',
          reason: `Kolom wajib kosong: ${missing.join(', ')}.`,
          isNewClass: false,
          data,
        };
      }

      const partKey = data.participantNumber.toLowerCase();
      if (seenParticipantNumbers.has(partKey)) {
        return {
          rowNumber: idx + 2,
          status: 'invalid',
          reason: `No. Peserta "${data.participantNumber}" ganda di dalam file.`,
          isNewClass: !matchedClass && classes.length > 0,
          data,
        };
      }
      seenParticipantNumbers.add(partKey);

      const matched = existingStudents.find(
        (s) =>
          !s.deleted &&
          (s.participantNumber.trim().toLowerCase() === partKey ||
            (data.nisn && s.nisn && s.nisn.trim().toLowerCase() === data.nisn.toLowerCase()))
      );

      const isNewClass = !matchedClass && classes.length > 0;

      if (matched) {
        return {
          rowNumber: idx + 2,
          status: 'duplicate',
          reason: `Sudah terdaftar (${matched.participantNumber} · ${matched.fullName}).`,
          matchedStudentId: matched.id,
          isNewClass,
          data,
        };
      }

      return {
        rowNumber: idx + 2,
        status: 'new',
        reason: isNewClass ? `Siap diimpor (Kelas "${data.className}" belum ada di daftar).` : 'Siap diimpor.',
        isNewClass,
        data,
      };
    })
    .filter((item): item is StudentImportPreviewRow => item !== null);
}
