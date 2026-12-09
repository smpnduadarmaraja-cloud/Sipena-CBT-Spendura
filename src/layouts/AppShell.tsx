import React from 'react';
import {
  ArchiveRestore,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MonitorCheck,
  Server,
  Sparkles,
} from 'lucide-react';
import { UserRole } from '../types/sipena';

export type NavSectionId =
  | 'dashboard'
  | 'master-data'
  | 'ai-builder'
  | 'question-bank'
  | 'packages'
  | 'cbt-exams'
  | 'grading-analytics'
  | 'reports'
  | 'migration'
  | 'settings';

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dasbor Utama', icon: LayoutDashboard, roles: ['admin', 'wakakur', 'guru', 'peserta'] },
  { id: 'master-data', label: 'Data Master', icon: Database, roles: ['admin', 'wakakur'] },
  { id: 'ai-builder', label: 'Penyusun Soal AI', icon: Sparkles, roles: ['admin', 'wakakur', 'guru'] },
  { id: 'question-bank', label: 'Bank Soal', icon: BookOpen, roles: ['admin', 'wakakur', 'guru'] },
  { id: 'packages', label: 'Paket Asesmen', icon: FolderKanban, roles: ['admin', 'wakakur', 'guru'] },
  { id: 'cbt-exams', label: 'Ujian & CBT', icon: MonitorCheck, roles: ['admin', 'wakakur', 'guru', 'peserta'] },
  { id: 'grading-analytics', label: 'Penilaian & Analisis', icon: ClipboardCheck, roles: ['admin', 'wakakur', 'guru'] },
  { id: 'reports', label: 'Laporan Resmi', icon: FileSpreadsheet, roles: ['admin', 'wakakur', 'guru'] },
  { id: 'migration', label: 'Migrasi Aplikasi Lama', icon: ArchiveRestore, roles: ['admin', 'wakakur'] },
  { id: 'settings', label: 'Server Lokal & Backup', icon: Server, roles: ['admin', 'wakakur'] },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  wakakur: 'Wakasek Kurikulum',
  guru: 'Guru Mata Pelajaran',
  peserta: 'Peserta Didik',
};

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  actualRole: UserRole;
  activeViewRole: UserRole;
  onChangeViewRole?: (role: UserRole) => void;
  displayName: string;
  authMode: 'cloud' | 'lan';
  onLogout: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  actualRole,
  activeViewRole,
  onChangeViewRole,
  displayName,
  authMode,
  onLogout,
  children,
}) => {
  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(activeViewRole));
  const currentTitle = NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'SIPENA CBT';

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] text-[#0B1F3A]">
      {/* Sidebar */}
      <aside className="no-print w-64 shrink-0 bg-[#0B1F3A] text-white flex flex-col justify-between border-r border-[#16345E]">
        <div>
          <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white p-1 shrink-0">
              <img
                src="/src/assets/images/emblem_sipena_cbt_1796799456403.jpg"
                alt="SIPENA CBT"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight truncate">SIPENA CBT</div>
              <div className="text-[11px] text-[#E5C158] truncate">SMPN 2 Darmaraja</div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                    active
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          {actualRole === 'admin' && onChangeViewRole && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Pratinjau Peran (Admin)
              </label>
              <select
                value={activeViewRole}
                onChange={(e) => onChangeViewRole(e.target.value as UserRole)}
                className="w-full bg-[#132E52] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                <option value="admin">Administrator</option>
                <option value="wakakur">Wakasek Kurikulum</option>
                <option value="guru">Guru</option>
                <option value="peserta">Peserta Didik</option>
              </select>
            </div>
          )}

          <div className="text-xs">
            <div className="font-semibold text-white truncate">{displayName}</div>
            <div className="text-slate-400 truncate">
              {ROLE_LABELS[activeViewRole]} · {authMode === 'cloud' ? 'Cloud' : 'LAN Lokal'}
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              SMP Negeri 2 Darmaraja
            </span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <h1 className="text-base font-bold text-[#0B1F3A] truncate">{currentTitle}</h1>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs text-slate-600">
            <span className="hidden sm:inline whitespace-nowrap">
              {ROLE_LABELS[activeViewRole]}
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">·</span>
            <span className="whitespace-nowrap font-medium text-[#1D4ED8]">
              {authMode === 'cloud' ? 'Sinkron Cloud Aktif' : 'Mode Server Lokal LAN'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
