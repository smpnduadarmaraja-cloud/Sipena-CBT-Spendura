import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Upload,
  Users,
} from 'lucide-react';
import {
  getSchoolProfile,
  logActivity,
  makeSafeId,
  saveAcademicYear,
  saveSchoolClass,
  saveSchoolProfile,
  saveSemester,
  saveStudent,
  saveStudentsBatch,
  saveSubject,
  saveTeacher,
  saveTeachersBatch,
  updateUserRole,
} from '../../services/firestoreData';
import { apiFetch } from '../../services/apiClient';
import {
  downloadStudentTemplateCsv,
  downloadStudentTemplateXlsx,
  downloadTeacherTemplateCsv,
  downloadTeacherTemplateXlsx,
  parseStudentImportBuffer,
  parseTeacherImportBuffer,
  StudentImportPreviewRow,
  TeacherImportPreviewRow,
} from '../../utils/masterImport';
import {
  AcademicYear,
  SchoolClass,
  SchoolProfile,
  Semester,
  Student,
  Subject,
  Teacher,
  UserAccount,
  UserRole,
} from '../../types/sipena';

interface MasterDataModuleProps {
  authMode?: 'cloud' | 'lan';
  currentUserUid: string;
  schoolProfile: SchoolProfile | null;
  academicYears: AcademicYear[];
  semesters: Semester[];
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  users: UserAccount[];
  onReload: () => Promise<void>;
}

export const MasterDataModule: React.FC<MasterDataModuleProps> = ({
  authMode = 'cloud',
  currentUserUid,
  schoolProfile,
  academicYears,
  semesters,
  classes,
  subjects,
  teachers,
  students,
  users,
  onReload,
}) => {
  const [tab, setTab] = useState<'sekolah' | 'akademik' | 'guru' | 'siswa' | 'akses'>('sekolah');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  // School profile form
  const [schoolName, setSchoolName] = useState(schoolProfile?.name || 'SMP NEGERI 2 DARMARAJA');
  const [npsn, setNpsn] = useState(schoolProfile?.npsn || '');
  const [address, setAddress] = useState(
    schoolProfile?.address ||
      'Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat'
  );
  const [principalName, setPrincipalName] = useState(schoolProfile?.principalName || '');
  const [principalNip, setPrincipalNip] = useState(schoolProfile?.principalNip || '');

  // Academic inputs
  const [newYearName, setNewYearName] = useState('2026/2027');
  const [newSemName, setNewSemName] = useState('Genap');
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState<'VII' | 'VIII' | 'IX'>('VII');
  const [newSubjCode, setNewSubjCode] = useState('');
  const [newSubjName, setNewSubjName] = useState('');

  // Teacher inputs
  const [tName, setTName] = useState('');
  const [tNip, setTNip] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tSubjects, setTSubjects] = useState('');

  // Student inputs
  const [sPartNum, setSPartNum] = useState('');
  const [sNisn, setSNisn] = useState('');
  const [sName, setSName] = useState('');
  const [sClass, setSClass] = useState(classes[0]?.name || 'VII-A');
  const [sGender, setSGender] = useState<'L' | 'P'>('L');

  // Bulk Template Import state (Guru & Peserta)
  const [teacherImportRows, setTeacherImportRows] = useState<TeacherImportPreviewRow[]>([]);
  const [teacherFileName, setTeacherFileName] = useState('');
  const [overwriteTeachers, setOverwriteTeachers] = useState(false);

  const [studentImportRows, setStudentImportRows] = useState<StudentImportPreviewRow[]>([]);
  const [studentFileName, setStudentFileName] = useState('');
  const [overwriteStudents, setOverwriteStudents] = useState(false);

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await saveSchoolProfile({
        name: schoolName.trim(),
        npsn: npsn.trim(),
        address: address.trim(),
        village: 'Neglasari',
        district: 'Darmaraja',
        regency: 'Kabupaten Sumedang',
        province: 'Jawa Barat',
        principalName: principalName.trim(),
        principalNip: principalNip.trim(),
      });
      await getSchoolProfile();
      await onReload();
      setMessage('Profil resmi sekolah berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newYearName.trim()) return;
    setSaving(true);
    try {
      await saveAcademicYear({
        name: newYearName.trim(),
        isActive: true,
        createdBy: currentUserUid,
      });
      await onReload();
      setMessage('Tahun pelajaran berhasil ditambahkan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeYear = academicYears[0];
    if (!activeYear) {
      setMessage('Tambahkan tahun pelajaran terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      await saveSemester({
        academicYearId: activeYear.id,
        name: newSemName.trim(),
        isActive: true,
        createdBy: currentUserUid,
      });
      await onReload();
      setMessage('Semester berhasil ditambahkan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setSaving(true);
    try {
      await saveSchoolClass({
        name: newClassName.trim(),
        gradeLevel: newClassGrade,
        academicYearId: academicYears[0]?.id || 'ta-2026-2027',
        deleted: false,
      });
      setNewClassName('');
      await onReload();
      setMessage('Kelas berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjCode.trim() || !newSubjName.trim()) return;
    setSaving(true);
    try {
      await saveSubject({
        code: newSubjCode.trim().toUpperCase(),
        name: newSubjName.trim(),
        gradeLevel: 'VII-IX',
        deleted: false,
      });
      setNewSubjCode('');
      setNewSubjName('');
      await onReload();
      setMessage('Mata pelajaran berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    setSaving(true);
    try {
      await saveTeacher({
        fullName: tName.trim(),
        nip: tNip.trim(),
        email: tEmail.trim(),
        subjectNames: tSubjects
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        active: true,
        deleted: false,
      });
      setTName('');
      setTNip('');
      setTEmail('');
      setTSubjects('');
      await onReload();
      setMessage('Data guru berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sPartNum.trim() || !sName.trim()) return;
    setSaving(true);
    try {
      await saveStudent({
        participantNumber: sPartNum.trim(),
        nisn: sNisn.trim(),
        fullName: sName.trim(),
        className: sClass || 'VII-A',
        gender: sGender,
        active: true,
        deleted: false,
      });
      setSPartNum('');
      setSNisn('');
      setSName('');
      await onReload();
      setMessage('Data peserta didik berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncStudentsToLan = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await apiFetch<{ ok: boolean; count: number }>('/api/lan/sync-students', {
        method: 'POST',
        body: JSON.stringify({ students }),
      });
      setMessage(`${res.count} data peserta didik disinkronkan ke server LAN sekolah.`);
    } catch (err: any) {
      setMessage(err?.message || 'Gagal sinkronisasi ke server LAN.');
    } finally {
      setSaving(false);
    }
  };

  const handleTeacherFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage('');
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseTeacherImportBuffer(buf, teachers);
      setTeacherFileName(file.name);
      setTeacherImportRows(parsed);
      if (parsed.length === 0) {
        setMessage('File template guru tidak berisi baris data.');
      }
    } catch (err: any) {
      setMessage(err?.message || 'Gagal membaca file template data guru.');
    }
  };

  const handleCommitTeacherImport = async () => {
    const targetRows = teacherImportRows.filter(
      (r) => r.status === 'new' || (overwriteTeachers && r.status === 'duplicate')
    );
    if (targetRows.length === 0) {
      setMessage('Tidak ada baris data guru yang memenuhi syarat untuk diimpor.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const entries = targetRows.map((r) => ({
        id: r.status === 'duplicate' ? r.matchedTeacherId : makeSafeId('tch'),
        data: {
          fullName: r.data.fullName,
          nip: r.data.nip,
          email: r.data.email,
          subjectNames: r.data.subjectNames,
          active: r.data.active,
          deleted: false,
        },
      }));

      if (authMode === 'lan') {
        const lanPayload: Teacher[] = entries.map((item) => ({
          id: item.id!,
          ...item.data,
        }));
        await apiFetch('/api/lan/sync-teachers', {
          method: 'POST',
          body: JSON.stringify({ teachers: lanPayload }),
        });
      } else {
        await saveTeachersBatch(entries);
        await logActivity(
          'import_teachers',
          'teachers',
          'batch',
          `Impor massal ${entries.length} data guru dari template (${teacherFileName}).`
        );
      }

      setTeacherImportRows([]);
      setTeacherFileName('');
      await onReload();
      setMessage(`${entries.length} data guru berhasil diimpor ke sistem.`);
    } catch (err: any) {
      setMessage(err?.message || 'Gagal menyimpan hasil impor data guru.');
    } finally {
      setSaving(false);
    }
  };

  const handleStudentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage('');
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseStudentImportBuffer(buf, students, classes);
      setStudentFileName(file.name);
      setStudentImportRows(parsed);
      if (parsed.length === 0) {
        setMessage('File template peserta tidak berisi baris data.');
      }
    } catch (err: any) {
      setMessage(err?.message || 'Gagal membaca file template data peserta.');
    }
  };

  const handleCommitStudentImport = async () => {
    const targetRows = studentImportRows.filter(
      (r) => r.status === 'new' || (overwriteStudents && r.status === 'duplicate')
    );
    if (targetRows.length === 0) {
      setMessage('Tidak ada baris data peserta yang memenuhi syarat untuk diimpor.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const entries = targetRows.map((r) => ({
        id: r.status === 'duplicate' ? r.matchedStudentId : makeSafeId('stu'),
        data: {
          participantNumber: r.data.participantNumber,
          nisn: r.data.nisn,
          nis: r.data.nis,
          fullName: r.data.fullName,
          classId: r.data.classId || '',
          className: r.data.className,
          gender: r.data.gender,
          active: r.data.active,
          deleted: false,
        },
      }));

      let savedList: Student[] = [];
      if (authMode === 'lan') {
        savedList = entries.map((item) => ({ id: item.id!, ...item.data }));
        await apiFetch('/api/lan/sync-students', {
          method: 'POST',
          body: JSON.stringify({ students: savedList }),
        });
      } else {
        savedList = await saveStudentsBatch(entries);
        await logActivity(
          'import_students',
          'students',
          'batch',
          `Impor massal ${entries.length} data peserta didik dari template (${studentFileName}).`
        );
        // Best-effort auto-sync to local LAN store if active
        await apiFetch('/api/lan/sync-students', {
          method: 'POST',
          body: JSON.stringify({ students: savedList }),
        }).catch(() => undefined);
      }

      setStudentImportRows([]);
      setStudentFileName('');
      await onReload();
      setMessage(`${entries.length} data peserta didik berhasil diimpor.`);
    } catch (err: any) {
      setMessage(err?.message || 'Gagal menyimpan hasil impor data peserta didik.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {[
            { id: 'sekolah', label: 'Identitas Sekolah' },
            { id: 'akademik', label: 'Tahun, Kelas & Mapel' },
            { id: 'guru', label: `Guru (${teachers.length})` },
            { id: 'siswa', label: `Peserta Didik (${students.length})` },
            { id: 'akses', label: `Hak Akses (${users.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#0B1F3A] text-white'
                  : 'text-slate-700 hover:text-[#0B1F3A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleSyncStudentsToLan}
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sinkronkan Peserta ke Server LAN</span>
        </button>
      </div>

      {message && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#0B1F3A] font-medium">
          {message}
        </div>
      )}

      {tab === 'sekolah' && (
        <form onSubmit={handleSaveSchool} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="flex items-center gap-2.5 text-base font-bold text-[#0B1F3A]">
            <Building2 className="w-5 h-5 text-[#1D4ED8]" />
            <span>Identitas Resmi Sekolah</span>
          </div>
          <p className="text-xs text-slate-600">
            Data kepala sekolah dan NIP dibiarkan kosong sampai diisi resmi oleh Administrator untuk digunakan pada kop berita acara dan laporan.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah</label>
              <input
                type="text"
                required
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN</label>
              <input
                type="text"
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                placeholder="Isi NPSN resmi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
            <textarea
              rows={2}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kepala Sekolah (Opsional)</label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="Diisi oleh Administrator"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIP Kepala Sekolah (Opsional)</label>
              <input
                type="text"
                value={principalNip}
                onChange={(e) => setPrincipalNip(e.target.value)}
                placeholder="Diisi oleh Administrator"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#16345E] transition-colors"
          >
            {saving ? 'Menyimpan...' : 'Simpan Identitas Sekolah'}
          </button>
        </form>
      )}

      {tab === 'akademik' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tahun Pelajaran & Semester */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Tahun Pelajaran & Semester</h3>
            <form onSubmit={handleAddYear} className="flex gap-2">
              <input
                type="text"
                value={newYearName}
                onChange={(e) => setNewYearName(e.target.value)}
                placeholder="2026/2027"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                + Tahun
              </button>
            </form>
            <form onSubmit={handleAddSemester} className="flex gap-2">
              <input
                type="text"
                value={newSemName}
                onChange={(e) => setNewSemName(e.target.value)}
                placeholder="Ganjil / Genap"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3.5 py-2 bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                + Semester
              </button>
            </form>
            <div className="divide-y divide-slate-100 text-xs">
              {academicYears.map((y) => (
                <div key={y.id} className="py-2 flex justify-between">
                  <span className="font-semibold">{y.name}</span>
                  <span className="text-slate-500">{y.isActive ? 'Aktif' : 'Arsip'}</span>
                </div>
              ))}
              {semesters.map((s) => (
                <div key={s.id} className="py-2 flex justify-between">
                  <span>Semester {s.name}</span>
                  <span className="text-slate-500">{s.isActive ? 'Aktif' : 'Arsip'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Kelas & Mata Pelajaran */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Kelas & Mata Pelajaran</h3>
            <form onSubmit={handleAddClass} className="flex gap-2">
              <select
                value={newClassGrade}
                onChange={(e) => setNewClassGrade(e.target.value as 'VII' | 'VIII' | 'IX')}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="VII">VII</option>
                <option value="VIII">VIII</option>
                <option value="IX">IX</option>
              </select>
              <input
                type="text"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Nama kelas (mis. VII-C)"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                + Kelas
              </button>
            </form>

            <form onSubmit={handleAddSubject} className="flex gap-2">
              <input
                type="text"
                value={newSubjCode}
                onChange={(e) => setNewSubjCode(e.target.value)}
                placeholder="Kode (IPA)"
                className="w-24 px-3 py-2 text-sm border border-slate-300 rounded-lg uppercase"
              />
              <input
                type="text"
                value={newSubjName}
                onChange={(e) => setNewSubjName(e.target.value)}
                placeholder="Nama Mata Pelajaran"
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3.5 py-2 bg-[#1D4ED8] text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                + Mapel
              </button>
            </form>

            <div className="grid grid-cols-2 gap-4 text-xs pt-2 border-t border-slate-100">
              <div>
                <p className="font-semibold text-slate-700 mb-1.5">Daftar Kelas ({classes.length})</p>
                <ul className="space-y-1 text-slate-600">
                  {classes.map((c) => (
                    <li key={c.id}>{c.name} · Tingkat {c.gradeLevel}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-slate-700 mb-1.5">Daftar Mapel ({subjects.length})</p>
                <ul className="space-y-1 text-slate-600">
                  {subjects.map((s) => (
                    <li key={s.id}><span className="font-mono">{s.code}</span> · {s.name}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'guru' && (
        <div className="space-y-6">
          {/* Panel Template & Impor Massal Data Guru */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Template & Impor Massal Data Guru</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Unduh template resmi Excel atau CSV, isi daftar guru beserta mata pelajaran, lalu unggah untuk validasi & impor otomatis.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadTeacherTemplateXlsx}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>Template Guru (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={downloadTeacherTemplateCsv}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Template CSV (.csv)</span>
                </button>
                <label className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah File Guru</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleTeacherFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {teacherImportRows.length > 0 && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-[#0B1F3A]">Berkas: {teacherFileName}</span>
                    <span className="text-emerald-700 font-semibold">
                      Baru Valid: {teacherImportRows.filter((r) => r.status === 'new').length}
                    </span>
                    <span className="text-amber-700 font-semibold">
                      Duplikat: {teacherImportRows.filter((r) => r.status === 'duplicate').length}
                    </span>
                    <span className="text-red-700 font-semibold">
                      Tidak Valid: {teacherImportRows.filter((r) => r.status === 'invalid').length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 text-slate-700">
                      <input
                        type="checkbox"
                        checked={overwriteTeachers}
                        onChange={(e) => setOverwriteTeachers(e.target.checked)}
                      />
                      <span>Perbarui guru yang sudah terdaftar</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherImportRows([]);
                        setTeacherFileName('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCommitTeacherImport}
                      className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold disabled:opacity-50"
                    >
                      {saving ? 'Mengimpor...' : 'Impor Data Guru'}
                    </button>
                  </div>
                </div>

                <div className="max-h-60 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">Nama Guru</th>
                        <th className="py-2 px-3">NIP</th>
                        <th className="py-2 px-3">Mapel</th>
                        <th className="py-2 px-3">Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {teacherImportRows.slice(0, 50).map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="py-2 px-3 font-mono text-slate-500">{row.rowNumber}</td>
                          <td className="py-2 px-3 font-medium">{row.data.fullName || '-'}</td>
                          <td className="py-2 px-3 font-mono">{row.data.nip || '-'}</td>
                          <td className="py-2 px-3">{row.data.subjectNames.join(', ') || '-'}</td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                row.status === 'new'
                                  ? 'text-emerald-700'
                                  : row.status === 'duplicate'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {row.status === 'new' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              <span>{row.reason}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleAddTeacher} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#1D4ED8]" />
                <span>Tambah Data Guru Manual</span>
              </h3>
              <input
                type="text"
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="Nama lengkap guru beserta gelar"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={tNip}
                onChange={(e) => setTNip(e.target.value)}
                placeholder="NIP / NUPTK (opsional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="email"
                value={tEmail}
                onChange={(e) => setTEmail(e.target.value)}
                placeholder="Email akun guru (opsional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={tSubjects}
                onChange={(e) => setTSubjects(e.target.value)}
                placeholder="Mata pelajaran (pisahkan koma)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg"
              >
                Simpan Guru
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Nama Guru</th>
                    <th className="py-3 px-4 font-semibold">NIP</th>
                    <th className="py-3 px-4 font-semibold">Mata Pelajaran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teachers.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-xs text-slate-500">
                        Belum ada data guru terdaftar. Tambahkan manual atau gunakan Template Impor Guru di atas.
                      </td>
                    </tr>
                  ) : (
                    teachers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 font-medium">{t.fullName}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{t.nip || '-'}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {(t.subjectNames || []).join(', ') || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'siswa' && (
        <div className="space-y-6">
          {/* Panel Template & Impor Massal Data Peserta */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
                  <span>Template & Impor Massal Data Peserta Didik</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Unduh template Excel atau CSV untuk mengisi No. Peserta CBT, NISN, Nama, dan Kelas lalu unggah untuk impor massal sekaligus sinkronisasi LAN.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadStudentTemplateXlsx(classes)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>Template Peserta (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={downloadStudentTemplateCsv}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Template CSV (.csv)</span>
                </button>
                <label className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah File Peserta</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleStudentFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {studentImportRows.length > 0 && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-[#0B1F3A]">Berkas: {studentFileName}</span>
                    <span className="text-emerald-700 font-semibold">
                      Baru Valid: {studentImportRows.filter((r) => r.status === 'new').length}
                    </span>
                    <span className="text-amber-700 font-semibold">
                      Duplikat: {studentImportRows.filter((r) => r.status === 'duplicate').length}
                    </span>
                    <span className="text-red-700 font-semibold">
                      Tidak Valid: {studentImportRows.filter((r) => r.status === 'invalid').length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 text-slate-700">
                      <input
                        type="checkbox"
                        checked={overwriteStudents}
                        onChange={(e) => setOverwriteStudents(e.target.checked)}
                      />
                      <span>Perbarui peserta yang sudah terdaftar</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentImportRows([]);
                        setStudentFileName('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleCommitStudentImport}
                      className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold disabled:opacity-50"
                    >
                      {saving ? 'Mengimpor...' : 'Impor Data Peserta'}
                    </button>
                  </div>
                </div>

                <div className="max-h-60 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">No. Peserta</th>
                        <th className="py-2 px-3">Nama Lengkap</th>
                        <th className="py-2 px-3">Kelas</th>
                        <th className="py-2 px-3">L/P</th>
                        <th className="py-2 px-3">Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {studentImportRows.slice(0, 60).map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="py-2 px-3 font-mono text-slate-500">{row.rowNumber}</td>
                          <td className="py-2 px-3 font-mono">{row.data.participantNumber || '-'}</td>
                          <td className="py-2 px-3 font-medium">{row.data.fullName || '-'}</td>
                          <td className="py-2 px-3">{row.data.className || '-'}</td>
                          <td className="py-2 px-3 font-mono">{row.data.gender}</td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                row.status === 'new'
                                  ? 'text-emerald-700'
                                  : row.status === 'duplicate'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {row.status === 'new' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              <span>{row.reason}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleAddStudent} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#1D4ED8]" />
                <span>Tambah Peserta Didik Manual</span>
              </h3>
              <input
                type="text"
                required
                value={sPartNum}
                onChange={(e) => setSPartNum(e.target.value)}
                placeholder="Nomor Peserta CBT (mis. 26-07-001)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="text"
                value={sNisn}
                onChange={(e) => setSNisn(e.target.value)}
                placeholder="NISN (opsional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Nama lengkap peserta didik"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={sClass}
                  onChange={(e) => setSClass(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  {classes.length === 0 && <option value="VII-A">VII-A</option>}
                </select>
                <select
                  value={sGender}
                  onChange={(e) => setSGender(e.target.value as 'L' | 'P')}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg"
              >
                Simpan Peserta Didik
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">No. Peserta</th>
                    <th className="py-3 px-4 font-semibold">Nama Lengkap</th>
                    <th className="py-3 px-4 font-semibold">Kelas</th>
                    <th className="py-3 px-4 font-semibold">NISN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        Belum ada data peserta didik. Tambahkan manual atau gunakan Template Impor Peserta di atas.
                      </td>
                    </tr>
                  ) : (
                    students.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 font-mono text-xs">{s.participantNumber}</td>
                        <td className="py-2.5 px-4 font-medium">{s.fullName}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">{s.className}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{s.nisn || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'akses' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
            <Users className="w-4 h-4 text-[#1D4ED8]" />
            <span>Manajemen Peran Pengguna (Role-Based Access Control)</span>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Nama</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold">Peran</th>
                <th className="py-3 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-2.5 px-4 font-medium">{u.displayName}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{u.email}</td>
                  <td className="py-2.5 px-4">
                    <select
                      value={u.role}
                      disabled={u.email === 'smpnduadarmaraja@gmail.com'}
                      onChange={async (e) => {
                        await updateUserRole(u.uid, e.target.value as UserRole, u.active);
                        await onReload();
                      }}
                      className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="admin">Administrator</option>
                      <option value="wakakur">Wakasek Kurikulum</option>
                      <option value="guru">Guru</option>
                      <option value="peserta">Peserta Didik</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {u.active ? 'Aktif' : 'Nonaktif'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
