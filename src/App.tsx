import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell, NavSectionId } from './layouts/AppShell';
import { AiQuestionBuilderModule } from './modules/ai-question-builder/AiQuestionBuilderModule';
import { AssessmentPackageModule } from './modules/assessment/AssessmentPackageModule';
import { CbtModule } from './modules/cbt/CbtModule';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { GradingAnalyticsModule } from './modules/grading/GradingAnalyticsModule';
import { MasterDataModule } from './modules/master-data/MasterDataModule';
import { MigrationModule } from './modules/migration/MigrationModule';
import { QuestionBankModule } from './modules/question-bank/QuestionBankModule';
import { ReportsModule } from './modules/reports/ReportsModule';
import { SettingsBackupModule } from './modules/settings/SettingsBackupModule';
import { LanSessionActor, LoginView } from './pages/LoginView';
import { apiFetch, setApiAuthContext } from './services/apiClient';
import { auth } from './services/firebase';
import {
  getAppSettings,
  getSchoolProfile,
  initializeSchoolDefaults,
  listAcademicYears,
  listAssessmentPackages,
  listBackupLogs,
  listClasses,
  listExamSessions,
  listExams,
  listMigrationBatches,
  listQuestionsWithKeys,
  listSemesters,
  listStudents,
  listSubjects,
  listTeachers,
  listUsers,
  syncSignedInUser,
} from './services/firestoreData';
import {
  AcademicYear,
  AppSettings,
  AssessmentPackage,
  BackupLog,
  Exam,
  ExamSession,
  MigrationBatch,
  QuestionWithKey,
  SchoolClass,
  SchoolProfile,
  Semester,
  Student,
  Subject,
  Teacher,
  UserAccount,
  UserRole,
} from './types/sipena';

function SipenaRoot() {
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'cloud' | 'lan'>('cloud');
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [lanActor, setLanActor] = useState<LanSessionActor | null>(null);
  const [initialLanExamId, setInitialLanExamId] = useState<string | undefined>(undefined);

  const [activeViewRole, setActiveViewRole] = useState<UserRole>('peserta');
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');

  // Shared Domain State
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile | null>(null);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [questions, setQuestions] = useState<QuestionWithKey[]>([]);
  const [packages, setPackages] = useState<AssessmentPackage[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [migrationBatches, setMigrationBatches] = useState<MigrationBatch[]>([]);
  const [backupLogs, setBackupLogs] = useState<BackupLog[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);

  const [initializingData, setInitializingData] = useState(false);

  const loadCloudData = useCallback(async (acct: UserAccount) => {
    const isStaff = acct.role !== 'peserta';
    const isWakakurOrAdmin = acct.role === 'admin' || acct.role === 'wakakur';

    const [profile, exList, sessList] = await Promise.all([
      getSchoolProfile().catch(() => null),
      listExams(isStaff).catch(() => []),
      listExamSessions(isStaff ? undefined : acct.uid).catch(() => []),
    ]);

    setSchoolProfile(profile);
    setExams(exList);
    setSessions(sessList);

    if (isStaff) {
      const [years, sems, cls, subjs, tchs, stus, qs, pkgs, settings] = await Promise.all([
        listAcademicYears().catch(() => []),
        listSemesters().catch(() => []),
        listClasses().catch(() => []),
        listSubjects().catch(() => []),
        listTeachers().catch(() => []),
        listStudents().catch(() => []),
        listQuestionsWithKeys().catch(() => []),
        listAssessmentPackages().catch(() => []),
        getAppSettings().catch(() => null),
      ]);
      setAcademicYears(years);
      setSemesters(sems);
      setClasses(cls);
      setSubjects(subjs);
      setTeachers(tchs);
      setStudents(stus);
      setQuestions(qs);
      setPackages(pkgs);
      setAppSettings(settings);
    }

    if (isWakakurOrAdmin) {
      const [userList, migList, bakList] = await Promise.all([
        listUsers().catch(() => []),
        listMigrationBatches().catch(() => []),
        listBackupLogs().catch(() => []),
      ]);
      setUsers(userList);
      setMigrationBatches(migList);
      setBackupLogs(bakList);
    }
  }, []);

  const loadLanData = useCallback(async (actor: LanSessionActor) => {
    try {
      const activeRes = await apiFetch<{ exams: Exam[] }>('/api/lan/exams/active');
      setExams(activeRes.exams || []);
      if (actor.role !== 'peserta') {
        const sessRes = await apiFetch<{
          sessions: ExamSession[];
          backups: BackupLog[];
          students?: Student[];
          teachers?: Teacher[];
        }>('/api/lan/sessions');
        setSessions(sessRes.sessions || []);
        setBackupLogs(sessRes.backups || []);
        if (Array.isArray(sessRes.students)) setStudents(sessRes.students);
        if (Array.isArray(sessRes.teachers)) setTeachers(sessRes.teachers);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthReady(true);
        if (authMode === 'cloud') {
          setUserAccount(null);
          setApiAuthContext(null, null);
        }
        return;
      }

      try {
        const idToken = await fbUser.getIdToken();
        const acct = await syncSignedInUser(
          fbUser.uid,
          fbUser.email || '',
          fbUser.displayName || 'Pengguna'
        );
        setAuthMode('cloud');
        setUserAccount(acct);
        setActiveViewRole(acct.role);
        setApiAuthContext(idToken, acct.role);
        setActiveSection(acct.role === 'peserta' ? 'cbt-exams' : 'dashboard');
        await loadCloudData(acct);
      } catch (err) {
        console.error('Auth sync failed:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [authMode, loadCloudData]);

  const handleLanAuthenticated = async (
    token: string,
    actor: LanSessionActor,
    selectedExamId?: string
  ) => {
    setAuthMode('lan');
    setLanActor(actor);
    setActiveViewRole(actor.role);
    setInitialLanExamId(selectedExamId);
    setApiAuthContext(token, actor.role);
    setActiveSection(actor.role === 'peserta' ? 'cbt-exams' : 'dashboard');
    await loadLanData(actor);
  };

  const handleLogout = async () => {
    setApiAuthContext(null, null);
    if (authMode === 'cloud' && auth.currentUser) {
      await signOut(auth);
    }
    setUserAccount(null);
    setLanActor(null);
    setActiveSection('dashboard');
  };

  const handleReload = async () => {
    if (authMode === 'cloud' && userAccount) {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) setApiAuthContext(idToken, userAccount.role);
      await loadCloudData(userAccount);
    } else if (lanActor) {
      await loadLanData(lanActor);
    }
  };

  const handleInitializeSchoolData = async () => {
    if (!userAccount) return;
    setInitializingData(true);
    try {
      await initializeSchoolDefaults(userAccount.uid);
      await handleReload();
    } finally {
      setInitializingData(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] text-sm font-medium text-[#0B1F3A]">
        Memuat sistem SIPENA CBT SMP Negeri 2 Darmaraja...
      </div>
    );
  }

  const isAuthenticated = Boolean(userAccount || lanActor);
  if (!isAuthenticated) {
    return <LoginView onLanAuthenticated={handleLanAuthenticated} />;
  }

  const actualRole: UserRole = userAccount?.role || lanActor?.role || 'peserta';
  const currentUid = userAccount?.uid || lanActor?.uid || 'guest';
  const currentName = userAccount?.displayName || lanActor?.displayName || 'Pengguna';

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      actualRole={actualRole}
      activeViewRole={activeViewRole}
      onChangeViewRole={(r) => {
        setActiveViewRole(r);
        setActiveSection(r === 'peserta' ? 'cbt-exams' : 'dashboard');
      }}
      displayName={currentName}
      authMode={authMode}
      onLogout={handleLogout}
    >
      {activeSection === 'dashboard' && (
        <DashboardModule
          role={activeViewRole}
          displayName={currentName}
          students={students}
          teachers={teachers}
          questions={questions}
          packages={packages}
          exams={exams}
          sessions={sessions}
          onNavigate={setActiveSection}
          onInitializeSchoolData={
            actualRole === 'admin' && authMode === 'cloud' ? handleInitializeSchoolData : undefined
          }
          initializingData={initializingData}
        />
      )}

      {activeSection === 'master-data' && (actualRole === 'admin' || actualRole === 'wakakur') && (
        <MasterDataModule
          authMode={authMode}
          currentUserUid={currentUid}
          schoolProfile={schoolProfile}
          academicYears={academicYears}
          semesters={semesters}
          classes={classes}
          subjects={subjects}
          teachers={teachers}
          students={students}
          users={users}
          onReload={handleReload}
        />
      )}

      {activeSection === 'ai-builder' && actualRole !== 'peserta' && (
        <AiQuestionBuilderModule
          currentUserUid={currentUid}
          currentUserName={currentName}
          subjects={subjects}
          academicYears={academicYears}
          semesters={semesters}
          onQuestionSaved={handleReload}
          onGoToQuestionBank={() => setActiveSection('question-bank')}
        />
      )}

      {activeSection === 'question-bank' && actualRole !== 'peserta' && (
        <QuestionBankModule
          currentUserUid={currentUid}
          currentUserName={currentName}
          role={actualRole}
          subjects={subjects}
          questions={questions}
          onReload={handleReload}
        />
      )}

      {activeSection === 'packages' && actualRole !== 'peserta' && (
        <AssessmentPackageModule
          currentUserUid={currentUid}
          subjects={subjects}
          academicYears={academicYears}
          semesters={semesters}
          questions={questions}
          packages={packages}
          onReload={handleReload}
        />
      )}

      {activeSection === 'cbt-exams' && (
        <CbtModule
          role={activeViewRole}
          authMode={authMode}
          currentUserUid={currentUid}
          currentUserName={currentName}
          participantNumber={lanActor?.participantNumber}
          className={lanActor?.className}
          appSettings={appSettings}
          packages={packages}
          questions={questions}
          classes={classes}
          students={students}
          exams={exams}
          sessions={sessions}
          initialLanExamId={initialLanExamId}
          onReload={handleReload}
        />
      )}

      {activeSection === 'grading-analytics' && actualRole !== 'peserta' && (
        <GradingAnalyticsModule
          authMode={authMode}
          exams={exams}
          sessions={sessions}
          onReload={handleReload}
        />
      )}

      {activeSection === 'reports' && actualRole !== 'peserta' && (
        <ReportsModule
          exams={exams}
          students={students}
          classes={classes}
          sessions={sessions}
        />
      )}

      {activeSection === 'migration' && (actualRole === 'admin' || actualRole === 'wakakur') && (
        <MigrationModule
          currentUserUid={currentUid}
          currentUserName={currentName}
          existingQuestions={questions}
          existingStudents={students}
          migrationBatches={migrationBatches}
          onReload={handleReload}
        />
      )}

      {activeSection === 'settings' && (actualRole === 'admin' || actualRole === 'wakakur') && (
        <SettingsBackupModule
          currentUserUid={currentUid}
          appSettings={appSettings}
          backupLogs={backupLogs}
          onReload={handleReload}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SipenaRoot />
    </ErrorBoundary>
  );
}
