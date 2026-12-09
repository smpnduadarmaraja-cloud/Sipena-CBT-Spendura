import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BackupLog,
  Exam,
  ExamSession,
  PublishedExamQuestion,
  QuestionKey,
  Student,
  StudentAnswerValue,
  Teacher,
} from '../../src/types/sipena.ts';

export interface LanUserCredential {
  uid: string;
  username: string;
  displayName: string;
  role: 'admin' | 'wakakur' | 'guru' | 'peserta';
  passwordHash: string;
  salt: string;
  active: boolean;
}

export interface LanExamBundle {
  exam: Exam;
  tokenCode: string;
  questions: PublishedExamQuestion[];
  privateKeys: Record<string, QuestionKey>;
  syncedAt: string;
}

export interface LanAnswerHistoryEntry {
  sessionId: string;
  questionId: string;
  idempotencyKey: string;
  answer: StudentAnswerValue;
  savedAtMs: number;
}

export interface LanSyncEvent {
  id: string;
  entityType: string;
  entityId: string;
  direction: 'cloud_to_lan' | 'lan_to_cloud';
  status: 'synced' | 'pending' | 'conflict';
  message: string;
  createdAt: string;
}

export interface LanStoreData {
  adminPasscodeHash?: { hash: string; salt: string };
  users: Record<string, LanUserCredential>;
  teachers: Record<string, Teacher>;
  students: Record<string, Student>;
  exams: Record<string, LanExamBundle>;
  sessions: Record<string, ExamSession>;
  idempotencyIndex: Record<string, number>;
  answerHistory: LanAnswerHistoryEntry[];
  syncEvents: LanSyncEvent[];
  backups: BackupLog[];
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const STORE_PATH = path.join(DATA_DIR, 'lan-store.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

let writeChain: Promise<void> = Promise.resolve();

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function defaultStore(): LanStoreData {
  return {
    users: {},
    teachers: {},
    students: {},
    exams: {},
    sessions: {},
    idempotencyIndex: {},
    answerHistory: [],
    syncEvents: [],
    backups: [],
    updatedAt: new Date().toISOString(),
  };
}

export function readLanStore(): LanStoreData {
  ensureDirs();
  if (!fs.existsSync(STORE_PATH)) {
    const initial = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as LanStoreData;
    return {
      ...defaultStore(),
      ...parsed,
    };
  } catch {
    return defaultStore();
  }
}

export async function runStoreTransaction<T>(
  mutator: (store: LanStoreData) => T | Promise<T>
): Promise<T> {
  const txPromise = writeChain.then(async () => {
    ensureDirs();
    const current = readLanStore();
    const cloned = JSON.parse(JSON.stringify(current)) as LanStoreData;
    const result = await mutator(cloned);
    cloned.updatedAt = new Date().toISOString();
    const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(cloned, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
    return result;
  });
  writeChain = txPromise.then(
    () => undefined,
    () => undefined
  );
  return txPromise;
}

export function createLanBackup(actorUid: string, backupType: 'auto' | 'manual' | 'sync', notes: string): BackupLog {
  ensureDirs();
  const data = readLanStore();
  const serialized = JSON.stringify(data, null, 2);
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(BACKUP_DIR, `sipena-backup-${stamp}.json`);
  fs.writeFileSync(filePath, serialized, 'utf-8');

  const recordCount =
    Object.keys(data.students).length +
    Object.keys(data.exams).length +
    Object.keys(data.sessions).length;

  const log: BackupLog = {
    id: `bak-${crypto.randomUUID().slice(0, 8)}`,
    backupType,
    recordCount,
    checksum,
    status: 'success',
    notes: `${notes} (${path.basename(filePath)})`,
    createdBy: actorUid,
    createdAt: new Date().toISOString(),
  };

  return log;
}

export function restoreLanBackupFromPayload(payload: LanStoreData): { recordCount: number; checksum: string } {
  ensureDirs();
  const normalized: LanStoreData = {
    ...defaultStore(),
    ...payload,
    updatedAt: new Date().toISOString(),
  };
  const serialized = JSON.stringify(normalized, null, 2);
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex');
  const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
  return {
    recordCount:
      Object.keys(normalized.students).length +
      Object.keys(normalized.exams).length +
      Object.keys(normalized.sessions).length,
    checksum,
  };
}
