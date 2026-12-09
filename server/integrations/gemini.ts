import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import {
  AiGeneratedItem,
  BlueprintRow,
  DifficultyLevel,
  QuestionType,
  ScoringMethod,
} from '../../src/types/sipena.ts';
import { ENV } from '../config/env.ts';

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  if (!ENV.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada Secrets / environment server.');
  }
  return new GoogleGenAI({
    apiKey: ENV.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ExtractedMaterialResult {
  fileName: string;
  mimeType: string;
  extractedText: string;
  inlineBinary?: {
    mimeType: string;
    base64: string;
  };
  detectedObjectives: string[];
}

export async function extractMaterialFromBuffer(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<ExtractedMaterialResult> {
  const lower = fileName.toLowerCase();

  // TXT / Markdown / CSV
  if (lower.endsWith('.txt') || lower.endsWith('.md') || mimeType.startsWith('text/')) {
    const text = buffer.toString('utf-8').slice(0, 40000);
    return {
      fileName,
      mimeType: mimeType || 'text/plain',
      extractedText: text,
      detectedObjectives: extractHeuristicObjectives(text),
    };
  }

  // DOCX via mammoth
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    const text = (result.value || '').slice(0, 40000);
    return {
      fileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extractedText: text,
      detectedObjectives: extractHeuristicObjectives(text),
    };
  }

  // PPTX via JSZip XML text extraction
  if (
    lower.endsWith('.pptx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/(\d+)/)?.[1] || 0);
        const nb = Number(b.match(/(\d+)/)?.[1] || 0);
        return na - nb;
      });
    const slideTexts: string[] = [];
    for (const slidePath of slideFiles.slice(0, 60)) {
      const xml = await zip.files[slidePath].async('string');
      const matches = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
        m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      );
      if (matches.length > 0) {
        slideTexts.push(`[${pathBase(slidePath)}] ${matches.join(' ')}`);
      }
    }
    const text = slideTexts.join('\n').slice(0, 40000);
    return {
      fileName,
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      extractedText: text,
      detectedObjectives: extractHeuristicObjectives(text),
    };
  }

  // PDF / JPG / PNG -> Pass inline binary directly to Gemini multimodal
  if (
    lower.endsWith('.pdf') ||
    mimeType === 'application/pdf' ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    mimeType.startsWith('image/')
  ) {
    const normalizedMime = lower.endsWith('.pdf')
      ? 'application/pdf'
      : lower.endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';

    return {
      fileName,
      mimeType: normalizedMime,
      extractedText: `[Dokumen biner multimodal siap dianalisis oleh Gemini: ${fileName} (${Math.round(
        buffer.length / 1024
      )} KB)]`,
      inlineBinary: {
        mimeType: normalizedMime,
        base64: buffer.toString('base64'),
      },
      detectedObjectives: [],
    };
  }

  throw new Error(
    'Format file tidak didukung. Gunakan PDF, DOCX, PPTX, TXT, JPG, atau PNG.'
  );
}

function pathBase(p: string): string {
  const parts = p.split('/');
  return parts[parts.length - 1] || p;
}

function extractHeuristicObjectives(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 15 && l.length < 220);
  const candidates = lines.filter((l) =>
    /tujuan|kompetensi|mampu|memahami|menjelaskan|menganalisis|menghitung|mengidentifikasi/i.test(l)
  );
  return candidates.slice(0, 5);
}

export interface GenerateQuestionsInput {
  subjectName: string;
  gradeLevel: string;
  semesterName: string;
  academicYearName: string;
  topic: string;
  chapter: string;
  learningObjective: string;
  questionCount: number;
  questionTypes: QuestionType[];
  difficulty: DifficultyLevel | 'campuran';
  timeAllocationMinutes: number;
  materialText?: string;
  inlineBinary?: {
    mimeType: string;
    base64: string;
  };
}

export interface GenerateQuestionsOutput {
  materialSummary: string;
  identifiedObjectives: string[];
  blueprint: BlueprintRow[];
  questions: AiGeneratedItem[];
}

export async function generateAssessmentWithGemini(
  input: GenerateQuestionsInput
): Promise<GenerateQuestionsOutput> {
  const ai = getAiClient();

  const clampedCount = Math.min(25, Math.max(1, Number(input.questionCount) || 5));
  const allowedTypes: QuestionType[] = input.questionTypes.length > 0 ? input.questionTypes : ['pg'];

  const promptText = `Anda adalah Ahli Evaluasi Pendidikan & Penyusun Soal Resmi SMP Negeri 2 Darmaraja (Kurikulum Merdeka / Kurikulum Nasional SMP).
Lakukan 9 tahap penyusunan asesmen secara ketat berdasarkan materi dan parameter berikut:
1. Baca sumber materi yang dilampirkan.
2. Analisis konsep kunci pada materi.
3. Identifikasi tujuan pembelajaran spesifik.
4. Susun kisi-kisi (assessment blueprint) untuk ${clampedCount} butir soal.
5. Hasilkan ${clampedCount} butir soal bermutu tinggi (HOTS/kontekstual jika tingkat kesulitan sedang/sukar).
6. Hasilkan kunci jawaban yang akurat.
7. Hasilkan pembahasan yang jelas untuk guru.
8. Hasilkan pedoman penskoran dan bobot yang adil.
9. Periksa kesesuaian setiap butir soal dengan tujuan pembelajaran.

Parameter Form:
- Mata Pelajaran: ${input.subjectName}
- Kelas: ${input.gradeLevel}
- Semester: ${input.semesterName}
- Tahun Pelajaran: ${input.academicYearName}
- Materi Pokok: ${input.topic}
- Bab: ${input.chapter || '-'}
- Tujuan Pembelajaran Utama: ${input.learningObjective || 'Identifikasi otomatis dari materi'}
- Jumlah Soal: ${clampedCount}
- Jenis Soal yang Diminta: ${allowedTypes.join(', ')}
- Tingkat Kesulitan: ${input.difficulty}
- Alokasi Waktu Asesmen: ${input.timeAllocationMinutes} menit

Aturan Format Setiap Jenis Soal:
- "pg": 4 pilihan berlabel A, B, C, D. answerKey harus salah satu dari "A","B","C","D".
- "pg_kompleks": 4-5 pilihan berlabel A, B, C, D (E). complexKeys berisi array label jawaban benar (misal ["A","C"]). scoringMethod "partial" atau "all_correct".
- "benar_salah": options berisi [{label:"Benar",text:"Benar"},{label:"Salah",text:"Salah"}]. answerKey = "Benar" atau "Salah".
- "menjodohkan": matchingPairs berisi 3-4 pasangan {id:"P1", leftText:"...", rightText:"..."}. answerKey berisi ringkasan pasangan.
- "isian_singkat": options kosong []. answerKey berisi jawaban utama, acceptedAnswers berisi variasi jawaban benar yang diterima.
- "uraian": options kosong []. answerKey berisi poin jawaban ideal, rubric berisi pedoman penskoran rinci per langkah.

Materi Teks Sumber:
${(input.materialText || 'Gunakan konteks kurikulum SMP sesuai mata pelajaran dan materi di atas.').slice(0, 30000)}
`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.inlineBinary?.base64) {
    parts.push({
      inlineData: {
        mimeType: input.inlineBinary.mimeType,
        data: input.inlineBinary.base64,
      },
    });
  }
  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: { parts },
    config: {
      systemInstruction:
        'Selalu gunakan Bahasa Indonesia baku yang baik dan benar sesuai kaidah penulisan soal SMP di Indonesia. Kembalikan hanya JSON sesuai skema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          materialSummary: { type: Type.STRING },
          identifiedObjectives: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          blueprint: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                learningObjective: { type: Type.STRING },
                topic: { type: Type.STRING },
                cognitiveLevel: { type: Type.STRING },
                questionType: { type: Type.STRING },
                difficulty: { type: Type.STRING },
              },
              required: ['number', 'learningObjective', 'topic', 'cognitiveLevel', 'questionType', 'difficulty'],
            },
          },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionType: { type: Type.STRING },
                difficulty: { type: Type.STRING },
                learningObjective: { type: Type.STRING },
                topic: { type: Type.STRING },
                stem: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ['label', 'text'],
                  },
                },
                matchingPairs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      leftText: { type: Type.STRING },
                      rightText: { type: Type.STRING },
                    },
                    required: ['id', 'leftText', 'rightText'],
                  },
                },
                answerKey: { type: Type.STRING },
                complexKeys: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                acceptedAnswers: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                explanation: { type: Type.STRING },
                rubric: { type: Type.STRING },
                weight: { type: Type.NUMBER },
                scoringMethod: { type: Type.STRING },
                alignmentNote: { type: Type.STRING },
              },
              required: [
                'questionType',
                'difficulty',
                'learningObjective',
                'topic',
                'stem',
                'options',
                'answerKey',
                'explanation',
                'rubric',
                'weight',
                'scoringMethod',
                'alignmentNote',
              ],
            },
          },
        },
        required: ['materialSummary', 'identifiedObjectives', 'blueprint', 'questions'],
      },
    },
  });

  const rawText = (response.text || '{}').trim();
  const parsed = JSON.parse(rawText) as {
    materialSummary?: string;
    identifiedObjectives?: string[];
    blueprint?: BlueprintRow[];
    questions?: Array<Partial<AiGeneratedItem>>;
  };

  const validTypes: QuestionType[] = [
    'pg',
    'pg_kompleks',
    'benar_salah',
    'menjodohkan',
    'isian_singkat',
    'uraian',
  ];
  const validDiffs: DifficultyLevel[] = ['mudah', 'sedang', 'sukar'];
  const validMethods: ScoringMethod[] = ['standard', 'all_correct', 'partial', 'custom'];

  const normalizedQuestions: AiGeneratedItem[] = (parsed.questions || []).map((q, idx) => {
    const qType = validTypes.includes(q.questionType as QuestionType)
      ? (q.questionType as QuestionType)
      : allowedTypes[idx % allowedTypes.length];
    const diff = validDiffs.includes(q.difficulty as DifficultyLevel)
      ? (q.difficulty as DifficultyLevel)
      : 'sedang';
    const method = validMethods.includes(q.scoringMethod as ScoringMethod)
      ? (q.scoringMethod as ScoringMethod)
      : qType === 'pg_kompleks'
      ? 'partial'
      : 'standard';

    return {
      tempId: `ai-${crypto.randomUUID().slice(0, 8)}`,
      questionType: qType,
      difficulty: diff,
      learningObjective: q.learningObjective || input.learningObjective || input.topic,
      topic: q.topic || input.topic,
      stem: q.stem || `Soal ${idx + 1}`,
      options: Array.isArray(q.options) ? q.options : [],
      matchingPairs: Array.isArray(q.matchingPairs) ? q.matchingPairs : [],
      answerKey: q.answerKey || '',
      complexKeys: Array.isArray(q.complexKeys) ? q.complexKeys : [],
      acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [],
      explanation: q.explanation || '',
      rubric: q.rubric || 'Skor penuh untuk jawaban benar dan lengkap.',
      weight: Number(q.weight) > 0 ? Number(q.weight) : qType === 'uraian' ? 10 : 2,
      scoringMethod: method,
      alignmentNote: q.alignmentNote || 'Sesuai tujuan pembelajaran.',
      approved: false,
    };
  });

  return {
    materialSummary: parsed.materialSummary || '',
    identifiedObjectives: parsed.identifiedObjectives || [],
    blueprint: parsed.blueprint || [],
    questions: normalizedQuestions,
  };
}
