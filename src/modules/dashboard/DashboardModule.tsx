import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, FolderKanban, MonitorCheck, Sparkles, Users } from 'lucide-react';
import { NavSectionId } from '../../layouts/AppShell';
import {
  AssessmentPackage,
  Exam,
  ExamSession,
  QuestionWithKey,
  Student,
  Teacher,
  UserRole,
} from '../../types/sipena';

interface DashboardModuleProps {
  role: UserRole;
  displayName: string;
  students: Student[];
  teachers: Teacher[];
  questions: QuestionWithKey[];
  packages: AssessmentPackage[];
  exams: Exam[];
  sessions: ExamSession[];
  onNavigate: (section: NavSectionId) => void;
  onInitializeSchoolData?: () => Promise<void>;
  initializingData?: boolean;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  role,
  displayName,
  students,
  teachers,
  questions,
  packages,
  exams,
  sessions,
  onNavigate,
  onInitializeSchoolData,
  initializingData,
}) => {
  const approvedQuestions = questions.filter((q) => q.status === 'approved').length;
  const activeExams = exams.filter((e) => e.status === 'active').length;
  const submittedSessions = sessions.filter((s) => s.status !== 'in_progress').length;
  const pendingEssays = sessions.filter((s) => s.gradingStatus === 'auto_graded').length;

  return (
    <div className="space-y-8">
      {/* Institutional Welcome Banner */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-7 border border-[#16345E] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#E5C158]">
            SMP NEGERI 2 DARMARAJA · SUMEDANG
          </p>
          <h2 className="text-2xl font-bold tracking-tight">
            Selamat Datang, {displayName}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            {role === 'peserta'
              ? 'Silakan buka menu Ujian & CBT untuk melihat jadwal ujian aktif, memasukkan token pengawas, dan mengerjakan asesmen dengan tenang.'
              : 'Seluruh alur penyusunan soal berbantuan AI, bank soal tervalidasi, paket asesmen terversi, dan mesin CBT terintegrasi dalam satu sistem.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {role === 'admin' && onInitializeSchoolData && (
            <button
              type="button"
              disabled={initializingData}
              onClick={onInitializeSchoolData}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-white border border-white/15 transition-colors whitespace-nowrap"
            >
              {initializingData ? 'Menyiapkan...' : 'Inisialisasi Data Sekolah Dasar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate(role === 'peserta' ? 'cbt-exams' : 'ai-builder')}
            className="px-5 py-2.5 rounded-xl bg-[#C9972C] hover:bg-[#B28422] text-white text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <span>{role === 'peserta' ? 'Buka Portal Ujian CBT' : 'Susun Soal dengan AI'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Role-Specific KPI Strip */}
      {role !== 'peserta' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Bank Soal Disetujui</span>
              <BookOpen className="w-4 h-4 text-[#1D4ED8]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">
              {approvedQuestions} <span className="text-sm font-normal text-slate-500">/ {questions.length}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Butir soal siap pakai dalam paket</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Paket Asesmen & Ujian</span>
              <FolderKanban className="w-4 h-4 text-[#1D4ED8]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">
              {packages.length} <span className="text-sm font-normal text-slate-500">paket · {activeExams} aktif</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Terpublikasi dengan snapshot terversi</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Peserta Didik & Guru</span>
              <Users className="w-4 h-4 text-[#1D4ED8]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">
              {students.length} <span className="text-sm font-normal text-slate-500">siswa · {teachers.length} guru</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Terdaftar pada tahun ajaran aktif</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Sesi CBT & Koreksi Uraian</span>
              <MonitorCheck className="w-4 h-4 text-[#C9972C]" />
            </div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">
              {submittedSessions} <span className="text-sm font-normal text-slate-500">selesai</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {pendingEssays > 0
                ? `${pendingEssays} sesi menunggu penilaian uraian`
                : 'Semua penilaian objektif otomatis selesai'}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Ujian Aktif Tersedia</div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">{activeExams}</div>
            <p className="mt-1 text-xs text-slate-500">Siap dikerjakan dengan token pengawas</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Ujian Telah Diselesaikan</div>
            <div className="mt-2 text-2xl font-bold tabular-nums text-[#0B1F3A]">{submittedSessions}</div>
            <p className="mt-1 text-xs text-slate-500">Jawaban tersimpan aman di server</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Status Koneksi Asesmen</div>
            <div className="mt-2 text-base font-semibold text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Siap Melaksanakan Ujian</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Waktu dihitung berdasarkan jam server</p>
          </div>
        </div>
      )}

      {/* Quick Workflow Cards for Staff */}
      {role !== 'peserta' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => onNavigate('ai-builder')}
            className="text-left bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-xl p-6 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold text-[#0B1F3A]">
              <Sparkles className="w-4 h-4 text-[#C9972C]" />
              <span>1. Penyusun Soal AI</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Unggah PDF, DOCX, PPTX, TXT, atau foto materi. Susun kisi-kisi, soal, kunci, dan rubrik lalu tinjau sebelum masuk Bank Soal.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('packages')}
            className="text-left bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-xl p-6 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold text-[#0B1F3A]">
              <FolderKanban className="w-4 h-4 text-[#1D4ED8]" />
              <span>2. Paket & Penerbitan CBT</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Susun paket soal berversi, atur bobot dan waktu, terbitkan jadwal ujian beserta token, dan sinkronkan ke server LAN sekolah.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-left bg-white border border-slate-200 hover:border-[#1D4ED8] rounded-xl p-6 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold text-[#0B1F3A]">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>3. Penilaian & Laporan Resmi</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Koreksi soal uraian dengan jejak audit, hitung analisis butir soal, dan ekspor PDF, DOCX, XLSX, atau cetak langsung.
            </p>
          </button>
        </div>
      )}
    </div>
  );
};
