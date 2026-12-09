export type UserRole = 'admin' | 'wakakur' | 'guru' | 'peserta';

export type QuestionType =
  | 'pg'
  | 'pg_kompleks'
  | 'benar_salah'
  | 'menjodohkan'
  | 'isian_singkat'
  | 'uraian';

export type DifficultyLevel = 'mudah' | 'sedang' | 'sukar';

export type ScoringMethod = 'standard' | 'all_correct' | 'partial' | 'custom';

export interface SchoolProfile {
  id: string;
  name: string;
  npsn?: string;
  address: string;
  village: string;
  district: string;
  regency: string;
  province: string;
  principalName?: string;
  principalNip?: string;
}

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  nipOrNisn?: string;
  active: boolean;
}

export interface AcademicYear {
  id: string;
  name: string;
  isActive: boolean;
  startDate?: string;
  endDate?: string;
  createdBy: string;
}

export interface Semester {
  id: string;
  academicYearId: string;
  name: string;
  isActive: boolean;
  createdBy?: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: 'VII' | 'VIII' | 'IX';
  academicYearId?: string;
  homeroomTeacherName?: string;
  deleted: boolean;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  gradeLevel?: string;
  deleted: boolean;
}

export interface Teacher {
  id: string;
  userId?: string;
  nip?: string;
  fullName: string;
  email?: string;
  subjectNames: string[];
  active: boolean;
  deleted: boolean;
}

export interface Student {
  id: string;
  userId?: string;
  nis?: string;
  nisn?: string;
  participantNumber: string;
  fullName: string;
  classId?: string;
  className: string;
  gender?: 'L' | 'P';
  active: boolean;
  deleted: boolean;
}

export interface QuestionOption {
  label: string; // 'A', 'B', 'C', 'D', 'E' or 'Benar', 'Salah'
  text: string;
}

export interface MatchingPair {
  id: string;
  leftText: string;
  rightText: string;
}

export interface Question {
  id: string;
  subjectId?: string;
  subjectName: string;
  gradeLevel: string;
  topic: string;
  chapter?: string;
  learningObjective?: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  stem: string;
  options: QuestionOption[];
  matchingPairs?: MatchingPair[];
  weight: number;
  scoringMethod: ScoringMethod;
  status: 'draft' | 'approved' | 'archived';
  sourceType: 'manual' | 'ai' | 'import' | 'migration';
  ownerId: string;
  ownerName?: string;
  deleted: boolean;
}

export interface QuestionKey {
  questionId: string;
  answerKey: string;
  complexKeys?: string[];
  acceptedAnswers?: string[];
  matchingKeys?: Array<{ leftId: string; rightText: string }>;
  explanation: string;
  rubric: string;
  ownerId: string;
}

export interface QuestionWithKey extends Question {
  keyData?: QuestionKey;
}

export interface BlueprintRow {
  number: number;
  learningObjective: string;
  topic: string;
  cognitiveLevel: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
}

export interface AiGeneratedItem {
  tempId: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  learningObjective: string;
  topic: string;
  stem: string;
  options: QuestionOption[];
  matchingPairs?: MatchingPair[];
  answerKey: string;
  complexKeys?: string[];
  acceptedAnswers?: string[];
  explanation: string;
  rubric: string;
  weight: number;
  scoringMethod: ScoringMethod;
  alignmentNote: string;
  approved?: boolean;
}

export interface PackageQuestionItem {
  questionId: string;
  order: number;
  weight: number;
  questionType: QuestionType;
  stem: string;
  options: QuestionOption[];
  matchingPairs?: MatchingPair[];
  scoringMethod: ScoringMethod;
  // Snapshot of key stored separately on exam publish
  snapshotKey?: Omit<QuestionKey, 'questionId' | 'ownerId'>;
}

export interface AssessmentPackage {
  id: string;
  title: string;
  subjectName: string;
  gradeLevel: string;
  semesterName: string;
  academicYearName: string;
  durationMinutes: number;
  instructions: string;
  questionItems: PackageQuestionItem[];
  totalWeight: number;
  version: number;
  status: 'draft' | 'published' | 'archived';
  ownerId: string;
  deleted: boolean;
}

export interface Exam {
  id: string;
  packageId: string;
  packageVersion: number;
  title: string;
  subjectName: string;
  gradeLevel: string;
  targetClasses: string[];
  startTime: string;
  endTime: string;
  durationMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  tokenRequired: boolean;
  status: 'scheduled' | 'active' | 'closed';
  ownerId: string;
}

export interface PublishedExamQuestion {
  id: string;
  examId: string;
  order: number;
  questionType: QuestionType;
  stem: string;
  options: QuestionOption[];
  matchingLeft?: Array<{ id: string; text: string }>;
  matchingRight?: string[];
  weight: number;
  scoringMethod: ScoringMethod;
}

export type StudentAnswerValue = string | string[] | Record<string, string>;

export interface ExamSession {
  id: string;
  examId: string;
  examTitle: string;
  studentId?: string;
  studentUid: string;
  participantNumber?: string;
  studentName: string;
  className: string;
  status: 'in_progress' | 'submitted' | 'locked';
  startedAtMs: number;
  serverDeadlineMs: number;
  submittedAtMs?: number;
  questionOrder: string[];
  answers: Record<string, StudentAnswerValue>;
  flaggedQuestions: string[];
  objectiveScore: number;
  essayScore: number;
  totalScore: number;
  maxScore: number;
  finalGrade: number;
  gradingStatus: 'pending' | 'auto_graded' | 'completed';
  lastSyncedAt?: string;
}

export interface EssayGradingRecord {
  id: string;
  sessionId: string;
  examId: string;
  questionId: string;
  score: number;
  maxScore: number;
  previousScore: number;
  feedback: string;
  gradedBy: string;
  graderName: string;
  createdAt?: string;
}

export interface MigrationFieldMap {
  sourceName: string;
  oldField: string;
  newTable: string;
  newField: string;
  dataType: string;
  conversionRule: string;
  validationStatus: 'valid' | 'warning' | 'unmapped';
}

export interface MigrationBatch {
  id: string;
  sourceName: string;
  sourceFormat: string;
  status: 'analyzed' | 'dry_run' | 'committed' | 'rolled_back';
  summary: string;
  importedQuestions: number;
  importedStudents: number;
  importedResults: number;
  createdBy: string;
}

export interface BackupLog {
  id: string;
  backupType: 'auto' | 'manual' | 'sync';
  recordCount: number;
  checksum: string;
  status: 'success' | 'conflict' | 'failed';
  notes: string;
  createdBy: string;
  createdAt?: string;
}

export interface AppSettings {
  id: string;
  schoolServerIp: string;
  lanPort: number;
  hybridSyncEnabled: boolean;
  autoBackupMinutes: number;
  updatedBy?: string;
}
