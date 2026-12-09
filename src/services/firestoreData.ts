import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AcademicYear,
  AppSettings,
  AssessmentPackage,
  BackupLog,
  EssayGradingRecord,
  Exam,
  ExamSession,
  MigrationBatch,
  PublishedExamQuestion,
  Question,
  QuestionKey,
  QuestionWithKey,
  SchoolClass,
  SchoolProfile,
  Semester,
  Student,
  Subject,
  Teacher,
  UserAccount,
  UserRole,
} from '../types/sipena';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

// --- User Profile & Bootstrap ---
export async function syncSignedInUser(
  uid: string,
  email: string,
  displayName: string
): Promise<UserAccount> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const isBootstrapAdmin = email === 'smpnduadarmaraja@gmail.com';
    if (snap.exists()) {
      const data = snap.data() as UserAccount;
      return {
        ...data,
        role: isBootstrapAdmin ? 'admin' : data.role,
      };
    }

    const role: UserRole = isBootstrapAdmin ? 'admin' : 'peserta';
    const newAccount: UserAccount = {
      uid,
      email,
      displayName: (displayName || email.split('@')[0] || 'Pengguna').slice(0, 150),
      role,
      nipOrNisn: '',
      active: true,
    };

    await setDoc(ref, {
      ...newAccount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newAccount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listUsers(): Promise<UserAccount[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs.map((d) => d.data() as UserAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserRole(uid: string, role: UserRole, active: boolean) {
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = snap.data() as UserAccount;
    await setDoc(ref, {
      uid: existing.uid,
      email: existing.email,
      displayName: existing.displayName,
      role,
      nipOrNisn: existing.nipOrNisn || '',
      active,
      createdAt: (snap.data() as any).createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// --- School Profile & Explicit Seed ---
export async function getSchoolProfile(): Promise<SchoolProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'school_profiles', 'smpn2-darmaraja'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<SchoolProfile, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'school_profiles/smpn2-darmaraja');
  }
}

export async function saveSchoolProfile(profile: Omit<SchoolProfile, 'id'>) {
  try {
    await setDoc(doc(db, 'school_profiles', 'smpn2-darmaraja'), {
      name: profile.name,
      npsn: profile.npsn || '',
      address: profile.address,
      village: profile.village || 'Neglasari',
      district: profile.district || 'Darmaraja',
      regency: profile.regency || 'Kabupaten Sumedang',
      province: profile.province || 'Jawa Barat',
      principalName: profile.principalName || '',
      principalNip: profile.principalNip || '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'school_profiles/smpn2-darmaraja');
  }
}

export async function initializeSchoolDefaults(actorUid: string) {
  try {
    const existingProfile = await getDoc(doc(db, 'school_profiles', 'smpn2-darmaraja'));
    if (!existingProfile.exists()) {
      await saveSchoolProfile({
        name: 'SMP NEGERI 2 DARMARAJA',
        npsn: '',
        address: 'Jalan Pataruman, Desa Neglasari, Kecamatan Darmaraja, Kabupaten Sumedang, Provinsi Jawa Barat',
        village: 'Neglasari',
        district: 'Darmaraja',
        regency: 'Kabupaten Sumedang',
        province: 'Jawa Barat',
        principalName: '',
        principalNip: '',
      });
    }

    const yearsSnap = await getDocs(query(collection(db, 'academic_years'), limit(5)));
    if (yearsSnap.empty) {
      await setDoc(doc(db, 'academic_years', 'ta-2026-2027'), {
        name: '2026/2027',
        isActive: true,
        startDate: '2026-07-13',
        endDate: '2027-06-20',
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'semesters', 'sem-ganjil-2026'), {
        academicYearId: 'ta-2026-2027',
        name: 'Ganjil',
        isActive: true,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const subjSnap = await getDocs(query(collection(db, 'subjects'), limit(5)));
    if (subjSnap.empty) {
      const defaultSubjects = [
        { id: 'subj-bind', code: 'BIND', name: 'Bahasa Indonesia', gradeLevel: 'VII-IX' },
        { id: 'subj-mat', code: 'MAT', name: 'Matematika', gradeLevel: 'VII-IX' },
        { id: 'subj-ipa', code: 'IPA', name: 'Ilmu Pengetahuan Alam', gradeLevel: 'VII-IX' },
        { id: 'subj-ips', code: 'IPS', name: 'Ilmu Pengetahuan Sosial', gradeLevel: 'VII-IX' },
        { id: 'subj-bing', code: 'BING', name: 'Bahasa Inggris', gradeLevel: 'VII-IX' },
        { id: 'subj-ppkn', code: 'PPKN', name: 'Pendidikan Pancasila', gradeLevel: 'VII-IX' },
        { id: 'subj-inf', code: 'INF', name: 'Informatika', gradeLevel: 'VII-IX' },
      ];
      const batch = writeBatch(db);
      for (const s of defaultSubjects) {
        batch.set(doc(db, 'subjects', s.id), {
          code: s.code,
          name: s.name,
          gradeLevel: s.gradeLevel,
          deleted: false,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const clsSnap = await getDocs(query(collection(db, 'classes'), limit(5)));
    if (clsSnap.empty) {
      const defaultClasses: Array<{ id: string; name: string; gradeLevel: 'VII' | 'VIII' | 'IX' }> = [
        { id: 'cls-7a', name: 'VII-A', gradeLevel: 'VII' },
        { id: 'cls-7b', name: 'VII-B', gradeLevel: 'VII' },
        { id: 'cls-8a', name: 'VIII-A', gradeLevel: 'VIII' },
        { id: 'cls-8b', name: 'VIII-B', gradeLevel: 'VIII' },
        { id: 'cls-9a', name: 'IX-A', gradeLevel: 'IX' },
        { id: 'cls-9b', name: 'IX-B', gradeLevel: 'IX' },
      ];
      const batch = writeBatch(db);
      for (const c of defaultClasses) {
        batch.set(doc(db, 'classes', c.id), {
          name: c.name,
          gradeLevel: c.gradeLevel,
          academicYearId: 'ta-2026-2027',
          homeroomTeacherName: '',
          deleted: false,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'school_defaults');
  }
}

// --- Master Data Queries & Mutations ---
export async function listAcademicYears(): Promise<AcademicYear[]> {
  try {
    const snap = await getDocs(query(collection(db, 'academic_years'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicYear, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'academic_years');
  }
}

export async function saveAcademicYear(item: Omit<AcademicYear, 'id'>, id?: string) {
  const docId = id || makeSafeId('ta');
  try {
    await setDoc(doc(db, 'academic_years', docId), {
      name: item.name,
      isActive: item.isActive,
      startDate: item.startDate || '',
      endDate: item.endDate || '',
      createdBy: item.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `academic_years/${docId}`);
  }
}

export async function listSemesters(): Promise<Semester[]> {
  try {
    const snap = await getDocs(query(collection(db, 'semesters'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Semester, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'semesters');
  }
}

export async function saveSemester(item: Omit<Semester, 'id'>, id?: string) {
  const docId = id || makeSafeId('sem');
  try {
    await setDoc(doc(db, 'semesters', docId), {
      academicYearId: item.academicYearId,
      name: item.name,
      isActive: item.isActive,
      createdBy: item.createdBy || auth.currentUser?.uid || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `semesters/${docId}`);
  }
}

export async function listClasses(): Promise<SchoolClass[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'classes'), where('deleted', '==', false), limit(100))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classes');
  }
}

export async function saveSchoolClass(item: Omit<SchoolClass, 'id'>, id?: string) {
  const docId = id || makeSafeId('cls');
  try {
    await setDoc(doc(db, 'classes', docId), {
      name: item.name,
      gradeLevel: item.gradeLevel,
      academicYearId: item.academicYearId || 'ta-2026-2027',
      homeroomTeacherName: item.homeroomTeacherName || '',
      deleted: Boolean(item.deleted),
      createdBy: auth.currentUser?.uid || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classes/${docId}`);
  }
}

export async function listSubjects(): Promise<Subject[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'subjects'), where('deleted', '==', false), limit(100))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subjects');
  }
}

export async function saveSubject(item: Omit<Subject, 'id'>, id?: string) {
  const docId = id || makeSafeId('subj');
  try {
    await setDoc(doc(db, 'subjects', docId), {
      code: item.code,
      name: item.name,
      gradeLevel: item.gradeLevel || 'VII-IX',
      deleted: Boolean(item.deleted),
      createdBy: auth.currentUser?.uid || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subjects/${docId}`);
  }
}

export async function listTeachers(): Promise<Teacher[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'teachers'), where('deleted', '==', false), limit(200))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Teacher, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teachers');
  }
}

export async function saveTeacher(item: Omit<Teacher, 'id'>, id?: string) {
  const docId = id || makeSafeId('tch');
  try {
    await setDoc(doc(db, 'teachers', docId), {
      userId: item.userId || '',
      nip: item.nip || '',
      fullName: item.fullName,
      email: item.email || '',
      subjectNames: item.subjectNames || [],
      active: item.active,
      deleted: Boolean(item.deleted),
      createdBy: auth.currentUser?.uid || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `teachers/${docId}`);
  }
}

export async function saveTeachersBatch(
  entries: Array<{ id?: string; data: Omit<Teacher, 'id'> }>
): Promise<string[]> {
  const ids: string[] = [];
  const chunkSize = 350;
  try {
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const docId = entry.id || makeSafeId('tch');
        ids.push(docId);
        batch.set(doc(db, 'teachers', docId), {
          userId: entry.data.userId || '',
          nip: entry.data.nip || '',
          fullName: entry.data.fullName,
          email: entry.data.email || '',
          subjectNames: entry.data.subjectNames || [],
          active: entry.data.active,
          deleted: Boolean(entry.data.deleted),
          createdBy: auth.currentUser?.uid || 'system',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return ids;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'teachers/batch');
  }
}

export async function listStudents(): Promise<Student[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'students'), where('deleted', '==', false), limit(500))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'students');
  }
}

export async function saveStudent(item: Omit<Student, 'id'>, id?: string) {
  const docId = id || makeSafeId('stu');
  try {
    await setDoc(doc(db, 'students', docId), {
      userId: item.userId || '',
      nis: item.nis || '',
      nisn: item.nisn || '',
      participantNumber: item.participantNumber,
      fullName: item.fullName,
      classId: item.classId || '',
      className: item.className,
      gender: item.gender || 'L',
      active: item.active,
      deleted: Boolean(item.deleted),
      createdBy: auth.currentUser?.uid || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `students/${docId}`);
  }
}

export async function saveStudentsBatch(
  entries: Array<{ id?: string; data: Omit<Student, 'id'> }>
): Promise<Student[]> {
  const saved: Student[] = [];
  const chunkSize = 350;
  try {
    for (let i = 0; i < entries.length; i += chunkSize) {
      const slice = entries.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of slice) {
        const docId = entry.id || makeSafeId('stu');
        saved.push({ id: docId, ...entry.data });
        batch.set(doc(db, 'students', docId), {
          userId: entry.data.userId || '',
          nis: entry.data.nis || '',
          nisn: entry.data.nisn || '',
          participantNumber: entry.data.participantNumber,
          fullName: entry.data.fullName,
          classId: entry.data.classId || '',
          className: entry.data.className,
          gender: entry.data.gender || 'L',
          active: entry.data.active,
          deleted: Boolean(entry.data.deleted),
          createdBy: auth.currentUser?.uid || 'system',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return saved;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students/batch');
  }
}

// --- Question Bank (Staff Only) + Isolated Question Keys ---
export async function listQuestionsWithKeys(): Promise<QuestionWithKey[]> {
  try {
    const [qSnap, kSnap] = await Promise.all([
      getDocs(query(collection(db, 'questions'), where('deleted', '==', false), limit(300))),
      getDocs(query(collection(db, 'question_keys'), limit(300))),
    ]);
    const keyMap = new Map<string, QuestionKey>();
    kSnap.docs.forEach((d) => {
      keyMap.set(d.id, d.data() as QuestionKey);
    });
    return qSnap.docs.map((d) => {
      const q = { id: d.id, ...(d.data() as Omit<Question, 'id'>) };
      return { ...q, keyData: keyMap.get(d.id) };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'questions');
  }
}

export async function saveQuestionWithKey(
  q: Omit<Question, 'id'>,
  key: Omit<QuestionKey, 'questionId' | 'ownerId'>,
  existingId?: string
): Promise<string> {
  const qId = existingId || makeSafeId('q');
  const ownerId = q.ownerId || auth.currentUser?.uid || 'system';
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'questions', qId), {
      subjectId: q.subjectId || '',
      subjectName: q.subjectName,
      gradeLevel: q.gradeLevel || 'VII',
      topic: q.topic || '',
      chapter: q.chapter || '',
      learningObjective: q.learningObjective || '',
      questionType: q.questionType,
      difficulty: q.difficulty || 'sedang',
      stem: q.stem,
      options: q.options || [],
      matchingPairs: q.matchingPairs || [],
      weight: Number(q.weight) || 2,
      scoringMethod: q.scoringMethod || 'standard',
      status: q.status,
      sourceType: q.sourceType,
      ownerId,
      ownerName: q.ownerName || auth.currentUser?.displayName || 'Guru',
      deleted: Boolean(q.deleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'question_keys', qId), {
      questionId: qId,
      answerKey: key.answerKey || '',
      complexKeys: key.complexKeys || [],
      acceptedAnswers: key.acceptedAnswers || [],
      matchingKeys: key.matchingKeys || [],
      explanation: key.explanation || '',
      rubric: key.rubric || '',
      ownerId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return qId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `questions/${qId}`);
  }
}

export async function softDeleteQuestion(questionId: string) {
  try {
    const snap = await getDoc(doc(db, 'questions', questionId));
    if (!snap.exists()) return;
    const data = snap.data() as Question;
    await setDoc(doc(db, 'questions', questionId), {
      ...data,
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `questions/${questionId}`);
  }
}

// --- Assessment Packages ---
export async function listAssessmentPackages(): Promise<AssessmentPackage[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'assessment_packages'), where('deleted', '==', false), limit(150))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AssessmentPackage, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assessment_packages');
  }
}

export async function saveAssessmentPackage(
  pkg: Omit<AssessmentPackage, 'id'>,
  existingId?: string
): Promise<string> {
  const pkgId = existingId || makeSafeId('pkg');
  try {
    await setDoc(doc(db, 'assessment_packages', pkgId), {
      title: pkg.title,
      subjectName: pkg.subjectName,
      gradeLevel: pkg.gradeLevel || 'VII',
      semesterName: pkg.semesterName || 'Ganjil',
      academicYearName: pkg.academicYearName || '2026/2027',
      durationMinutes: Number(pkg.durationMinutes) || 60,
      instructions: pkg.instructions || '',
      questionItems: pkg.questionItems || [],
      totalWeight: Number(pkg.totalWeight) || 0,
      version: Number(pkg.version) || 1,
      status: pkg.status,
      ownerId: pkg.ownerId || auth.currentUser?.uid || 'system',
      deleted: Boolean(pkg.deleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return pkgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `assessment_packages/${pkgId}`);
  }
}

// --- Exams & Immutable Question Snapshots ---
export async function listExams(isStaffView: boolean): Promise<Exam[]> {
  try {
    const qRef = isStaffView
      ? query(collection(db, 'exams'), limit(150))
      : query(collection(db, 'exams'), where('status', '==', 'active'), limit(50));
    const snap = await getDocs(qRef);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Exam, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'exams');
  }
}

export async function publishExamWithSnapshot(
  examData: Omit<Exam, 'id'>,
  tokenCode: string,
  pkg: AssessmentPackage,
  keysMap: Map<string, QuestionKey>
): Promise<{ examId: string; publishedQuestions: PublishedExamQuestion[]; privateKeys: Record<string, QuestionKey> }> {
  const examId = makeSafeId('exm');
  const ownerId = examData.ownerId || auth.currentUser?.uid || 'system';
  const cleanToken = tokenCode.trim().toUpperCase() || 'SIPENA';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'exams', examId), {
      packageId: pkg.id,
      packageVersion: pkg.version,
      title: examData.title,
      subjectName: examData.subjectName,
      gradeLevel: examData.gradeLevel,
      targetClasses: examData.targetClasses || [],
      startTime: examData.startTime,
      endTime: examData.endTime,
      durationMinutes: Number(examData.durationMinutes) || pkg.durationMinutes,
      shuffleQuestions: examData.shuffleQuestions,
      shuffleOptions: examData.shuffleOptions,
      tokenRequired: examData.tokenRequired,
      status: examData.status,
      ownerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Store isolated token doc keyed by {examId}_{code}
    batch.set(doc(db, 'exam_tokens', `${examId}_${cleanToken}`), {
      examId,
      code: cleanToken,
      isActive: true,
      ownerId,
      createdAt: serverTimestamp(),
    });

    const publishedQuestions: PublishedExamQuestion[] = [];
    const privateKeys: Record<string, QuestionKey> = {};

    for (let i = 0; i < pkg.questionItems.length; i += 1) {
      const item = pkg.questionItems[i];
      const qSnapId = `sq-${i + 1}-${item.questionId.slice(-8)}`;
      const matchingLeft = (item.matchingPairs || []).map((p) => ({ id: p.id, text: p.leftText }));
      const matchingRight = (item.matchingPairs || []).map((p) => p.rightText);

      const pubQ: PublishedExamQuestion = {
        id: qSnapId,
        examId,
        order: i + 1,
        questionType: item.questionType,
        stem: item.stem,
        options: item.options || [],
        matchingLeft,
        matchingRight,
        weight: item.weight,
        scoringMethod: item.scoringMethod,
      };
      publishedQuestions.push(pubQ);

      batch.set(doc(db, 'exams', examId, 'published_questions', qSnapId), {
        examId,
        order: pubQ.order,
        questionType: pubQ.questionType,
        stem: pubQ.stem,
        options: pubQ.options,
        matchingLeft: pubQ.matchingLeft,
        matchingRight: pubQ.matchingRight,
        weight: pubQ.weight,
        scoringMethod: pubQ.scoringMethod,
      });

      const foundKey = keysMap.get(item.questionId) || item.snapshotKey;
      const keyObj: QuestionKey = {
        questionId: qSnapId,
        answerKey: foundKey?.answerKey || '',
        complexKeys: foundKey?.complexKeys || [],
        acceptedAnswers: foundKey?.acceptedAnswers || [],
        matchingKeys:
          foundKey?.matchingKeys ||
          (item.matchingPairs || []).map((p) => ({ leftId: p.id, rightText: p.rightText })),
        explanation: foundKey?.explanation || '',
        rubric: foundKey?.rubric || '',
        ownerId,
      };
      privateKeys[qSnapId] = keyObj;

      batch.set(doc(db, 'exams', examId, 'private_keys', qSnapId), {
        ...keyObj,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { examId, publishedQuestions, privateKeys };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `exams/${examId}`);
  }
}

export async function updateExamStatus(examId: string, status: Exam['status']) {
  try {
    const ref = doc(db, 'exams', examId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, { status, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `exams/${examId}`);
  }
}

export async function verifyExamTokenInFirestore(examId: string, code: string): Promise<boolean> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return false;
  try {
    const snap = await getDoc(doc(db, 'exam_tokens', `${examId}_${cleanCode}`));
    return snap.exists() && Boolean((snap.data() as { isActive?: boolean }).isActive);
  } catch {
    return false;
  }
}

export async function listPublishedExamQuestions(examId: string): Promise<PublishedExamQuestion[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'exams', examId, 'published_questions'), limit(200))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PublishedExamQuestion, 'id'>) }))
      .sort((a, b) => a.order - b.order);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `exams/${examId}/published_questions`);
  }
}

export async function listExamPrivateKeys(examId: string): Promise<Record<string, QuestionKey>> {
  try {
    const snap = await getDocs(query(collection(db, 'exams', examId, 'private_keys'), limit(200)));
    const map: Record<string, QuestionKey> = {};
    snap.docs.forEach((d) => {
      map[d.id] = d.data() as QuestionKey;
    });
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `exams/${examId}/private_keys`);
  }
}

// --- Exam Sessions & Essay Grading ---
export async function listExamSessions(uidFilter?: string): Promise<ExamSession[]> {
  try {
    const qRef = uidFilter
      ? query(collection(db, 'exam_sessions'), where('studentUid', '==', uidFilter), limit(100))
      : query(collection(db, 'exam_sessions'), limit(300));
    const snap = await getDocs(qRef);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSession, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'exam_sessions');
  }
}

export async function saveExamSessionDoc(session: ExamSession) {
  try {
    await setDoc(doc(db, 'exam_sessions', session.id), {
      examId: session.examId,
      examTitle: session.examTitle,
      studentId: session.studentId || '',
      studentUid: session.studentUid,
      participantNumber: session.participantNumber || '',
      studentName: session.studentName,
      className: session.className,
      status: session.status,
      startedAtMs: session.startedAtMs,
      serverDeadlineMs: session.serverDeadlineMs,
      submittedAtMs: session.submittedAtMs || 0,
      questionOrder: session.questionOrder,
      answers: session.answers,
      flaggedQuestions: session.flaggedQuestions,
      objectiveScore: session.objectiveScore,
      essayScore: session.essayScore,
      totalScore: session.totalScore,
      maxScore: session.maxScore,
      finalGrade: session.finalGrade,
      gradingStatus: session.gradingStatus,
      lastSyncedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `exam_sessions/${session.id}`);
  }
}

export async function recordEssayGrading(
  session: ExamSession,
  questionId: string,
  newQuestionScore: number,
  maxQuestionScore: number,
  previousQuestionScore: number,
  newTotalEssayScore: number,
  feedback: string
) {
  const graderUid = auth.currentUser?.uid || 'staff';
  const graderName = auth.currentUser?.displayName || 'Guru';
  const gradingId = makeSafeId('egr');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'essay_gradings', gradingId), {
      sessionId: session.id,
      examId: session.examId,
      questionId,
      score: newQuestionScore,
      maxScore: maxQuestionScore,
      previousScore: previousQuestionScore,
      feedback,
      gradedBy: graderUid,
      graderName,
      createdAt: serverTimestamp(),
    });

    const totalScore = Number((session.objectiveScore + newTotalEssayScore).toFixed(2));
    const finalGrade =
      session.maxScore > 0 ? Number(((totalScore / session.maxScore) * 100).toFixed(2)) : 0;

    batch.update(doc(db, 'exam_sessions', session.id), {
      essayScore: newTotalEssayScore,
      totalScore,
      finalGrade,
      gradingStatus: 'completed',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `essay_gradings/${gradingId}`);
  }
}

export async function listEssayGradings(examId?: string): Promise<EssayGradingRecord[]> {
  try {
    const qRef = examId
      ? query(collection(db, 'essay_gradings'), where('examId', '==', examId), limit(200))
      : query(collection(db, 'essay_gradings'), limit(200));
    const snap = await getDocs(qRef);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EssayGradingRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'essay_gradings');
  }
}

// --- Migration, Backups, Activity Logs & Settings ---
export async function listMigrationBatches(): Promise<MigrationBatch[]> {
  try {
    const snap = await getDocs(query(collection(db, 'migration_batches'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MigrationBatch, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'migration_batches');
  }
}

export async function saveMigrationBatch(batchItem: Omit<MigrationBatch, 'id'>, id?: string) {
  const docId = id || makeSafeId('mig');
  try {
    await setDoc(doc(db, 'migration_batches', docId), {
      sourceName: batchItem.sourceName,
      sourceFormat: batchItem.sourceFormat,
      status: batchItem.status,
      summary: batchItem.summary,
      importedQuestions: batchItem.importedQuestions,
      importedStudents: batchItem.importedStudents,
      importedResults: batchItem.importedResults,
      createdBy: batchItem.createdBy,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `migration_batches/${docId}`);
  }
}

export async function listBackupLogs(): Promise<BackupLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'backup_logs'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BackupLog, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'backup_logs');
  }
}

export async function saveBackupLog(log: Omit<BackupLog, 'id'>) {
  const docId = makeSafeId('bak');
  try {
    await setDoc(doc(db, 'backup_logs', docId), {
      backupType: log.backupType,
      recordCount: log.recordCount,
      checksum: log.checksum,
      status: log.status,
      notes: log.notes,
      createdBy: log.createdBy,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `backup_logs/${docId}`);
  }
}

export async function logActivity(action: string, targetCollection: string, targetId: string, summary: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = makeSafeId('act');
  try {
    await setDoc(doc(db, 'activity_logs', logId), {
      actorUid: uid,
      actorEmail: auth.currentUser?.email || '',
      action,
      targetCollection,
      targetId,
      summary: summary.slice(0, 480),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log
  }
}

export async function getAppSettings(): Promise<AppSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'lan-config'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<AppSettings, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_settings/lan-config');
  }
}

export async function saveAppSettings(settings: Omit<AppSettings, 'id'>) {
  try {
    await setDoc(doc(db, 'app_settings', 'lan-config'), {
      schoolServerIp: settings.schoolServerIp,
      lanPort: Number(settings.lanPort) || 3000,
      hybridSyncEnabled: Boolean(settings.hybridSyncEnabled),
      autoBackupMinutes: Number(settings.autoBackupMinutes) || 60,
      updatedBy: auth.currentUser?.uid || 'admin',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/lan-config');
  }
}
