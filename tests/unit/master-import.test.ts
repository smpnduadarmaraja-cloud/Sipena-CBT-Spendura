import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildStudentTemplateWorkbook,
  buildTeacherTemplateWorkbook,
  parseStudentImportBuffer,
  parseTeacherImportBuffer,
} from '../../src/utils/masterImport.ts';
import { SchoolClass, Student, Teacher } from '../../src/types/sipena.ts';

function workbookToArrayBuffer(wb: XLSX.WorkBook): ArrayBuffer {
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return out;
}

export function runMasterImportUnitTests() {
  // 1. Teacher Template round-trip + validation + duplicate detection
  const existingTeachers: Teacher[] = [
    {
      id: 'tch-existing-1',
      fullName: 'Dewi Kartika, S.Pd.',
      nip: '198201012010012001',
      email: 'dewi@smpn2darmaraja.sch.id',
      subjectNames: ['Bahasa Indonesia'],
      active: true,
      deleted: false,
    },
  ];

  const teacherWb = buildTeacherTemplateWorkbook();
  assert.ok(teacherWb.SheetNames.includes('Data Guru'));
  assert.ok(teacherWb.SheetNames.includes('Petunjuk Pengisian'));

  // Append rows to sheet 'Data Guru'
  XLSX.utils.sheet_add_aoa(
    teacherWb.Sheets['Data Guru'],
    [
      ['Rudi Hermawan, S.Si.', '198803152015021002', 'rudi@smpn2darmaraja.sch.id', 'IPA, Informatika', 'Ya'],
      ['Dewi Kartika, S.Pd.', '198201012010012001', '', 'Bahasa Indonesia', 'Ya'],
      ['', '199001012020011001', '', 'Matematika', 'Ya'],
    ],
    { origin: -1 }
  );

  const teacherParsed = parseTeacherImportBuffer(workbookToArrayBuffer(teacherWb), existingTeachers);
  assert.equal(teacherParsed.length, 3);
  assert.equal(teacherParsed[0].status, 'new');
  assert.deepEqual(teacherParsed[0].data.subjectNames, ['IPA', 'Informatika']);
  assert.equal(teacherParsed[1].status, 'duplicate');
  assert.equal(teacherParsed[1].matchedTeacherId, 'tch-existing-1');
  assert.equal(teacherParsed[2].status, 'invalid');

  // 2. Student Template round-trip + validation + duplicate + gender normalization
  const classes: SchoolClass[] = [
    { id: 'cls-7a', name: 'VII-A', gradeLevel: 'VII', deleted: false },
    { id: 'cls-8a', name: 'VIII-A', gradeLevel: 'VIII', deleted: false },
  ];
  const existingStudents: Student[] = [
    {
      id: 'stu-existing-1',
      participantNumber: '26-07-001',
      nisn: '0123456789',
      fullName: 'Nadia Putri',
      classId: 'cls-7a',
      className: 'VII-A',
      gender: 'P',
      active: true,
      deleted: false,
    },
  ];

  const studentWb = buildStudentTemplateWorkbook(classes);
  assert.ok(studentWb.SheetNames.includes('Data Peserta'));
  assert.ok(studentWb.SheetNames.includes('Petunjuk Pengisian'));

  XLSX.utils.sheet_add_aoa(
    studentWb.Sheets['Data Peserta'],
    [
      ['26-08-012', '0112233445', '260012', 'Bagas Pratama', 'viii-a', 'Laki-laki', 'Ya'],
      ['26-07-001', '0123456789', '', 'Nadia Putri', 'VII-A', 'Perempuan', 'Ya'],
      ['', '0998877665', '', 'Tanpa Nomor', 'VII-A', 'P', 'Ya'],
    ],
    { origin: -1 }
  );

  const studentParsed = parseStudentImportBuffer(
    workbookToArrayBuffer(studentWb),
    existingStudents,
    classes
  );
  assert.equal(studentParsed.length, 3);
  assert.equal(studentParsed[0].status, 'new');
  assert.equal(studentParsed[0].data.classId, 'cls-8a');
  assert.equal(studentParsed[0].data.className, 'VIII-A');
  assert.equal(studentParsed[0].data.gender, 'L');
  assert.equal(studentParsed[1].status, 'duplicate');
  assert.equal(studentParsed[1].matchedStudentId, 'stu-existing-1');
  assert.equal(studentParsed[2].status, 'invalid');

  // 3. CSV UTF-8 buffer parsing test
  const csvSample = [
    'No. Peserta CBT (Wajib),NISN,NIS,Nama Lengkap (Wajib),Kelas (Wajib),Jenis Kelamin (L/P),Status Aktif (Ya/Tidak)',
    '26-07-099,0133445566,260099,Citra Lestari,VII-A,Perempuan,Ya',
  ].join('\n');
  const csvBuf = new TextEncoder().encode(csvSample).buffer;
  const csvParsed = parseStudentImportBuffer(csvBuf, existingStudents, classes);
  assert.equal(csvParsed.length, 1);
  assert.equal(csvParsed[0].status, 'new');
  assert.equal(csvParsed[0].data.gender, 'P');

  return { passed: true, checks: 16 };
}
