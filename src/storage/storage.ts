import AsyncStorage from '@react-native-async-storage/async-storage';
import { regradePaperFromDetails } from '@/omr/omrEngine';
import { Exam, GradedPaper, StudentRosterEntry } from '@/types';

const EXAMS_KEY = '@cham_bai_tu_dong/exams_v1';
const PAPERS_KEY = '@cham_bai_tu_dong/papers_v1';
const SETTINGS_KEY = '@cham_bai_tu_dong/settings_v1';

export interface AppSettings {
  autoCapture: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  defaultTemplateId: string;
  schoolName: string;
  teacherName: string;
  otaChannel: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoCapture: true,
  soundEnabled: true,
  hapticsEnabled: true,
  defaultTemplateId: 'lhc-thpt-40-8-6',
  schoolName: 'Trường THPT Lê Hoàng Chiếu',
  teacherName: '',
  otaChannel: 'production',
};

export async function loadExams(): Promise<Exam[]> {
  try {
    const raw = await AsyncStorage.getItem(EXAMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is Exam => Boolean(e && typeof e === 'object' && typeof e.id === 'string')
    );
  } catch {
    return [];
  }
}

export async function saveExams(exams: Exam[]): Promise<void> {
  await AsyncStorage.setItem(EXAMS_KEY, JSON.stringify(exams));
}

export async function upsertExam(exam: Exam): Promise<Exam[]> {
  const exams = await loadExams();
  const idx = exams.findIndex((e) => e.id === exam.id);
  const next = [...exams];
  if (idx >= 0) {
    next[idx] = { ...exam, updatedAt: new Date().toISOString() };
  } else {
    next.unshift(exam);
  }
  await saveExams(next);
  return next;
}

export async function deleteExam(examId: string): Promise<void> {
  const exams = await loadExams();
  await saveExams(exams.filter((e) => e.id !== examId));
  const papers = await loadAllPapers();
  await saveAllPapers(papers.filter((p) => p.examId !== examId));
}

export async function loadAllPapers(): Promise<GradedPaper[]> {
  try {
    const raw = await AsyncStorage.getItem(PAPERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is GradedPaper =>
        Boolean(p && typeof p === 'object' && typeof p.id === 'string' && typeof p.examId === 'string')
    );
  } catch {
    return [];
  }
}

export async function saveAllPapers(papers: GradedPaper[]): Promise<void> {
  await AsyncStorage.setItem(PAPERS_KEY, JSON.stringify(papers));
}

export async function loadPapersByExam(examId: string): Promise<GradedPaper[]> {
  const all = await loadAllPapers();
  return all.filter((p) => p.examId === examId);
}

export async function addGradedPaper(paper: GradedPaper): Promise<GradedPaper[]> {
  const all = await loadAllPapers();
  const normSbd = paper.studentSbd?.trim() || '';
  const previousSameStudent = normSbd
    ? all.find((p) => p.examId === paper.examId && (p.studentSbd?.trim() || '') === normSbd)
    : undefined;

  const normalizedPaper: GradedPaper = {
    ...paper,
    studentSbd: normSbd,
    studentName: paper.studentName || previousSameStudent?.studentName,
  };

  // Replace if same paper.id or same examId + same non-empty SBD exists (re-scan)
  const filtered = all.filter((p) => {
    if (p.id === normalizedPaper.id) return false;
    if (normSbd && p.examId === normalizedPaper.examId && (p.studentSbd?.trim() || '') === normSbd) {
      return false;
    }
    return true;
  });

  const next = [normalizedPaper, ...filtered];
  await saveAllPapers(next);
  return next;
}

export async function deleteGradedPaper(paperId: string): Promise<void> {
  const all = await loadAllPapers();
  await saveAllPapers(all.filter((p) => p.id !== paperId));
}

/**
 * Re-grades all saved papers belonging to `exam.id` against the latest
 * exam answerKeys & scoring config, persists them, and returns the updated exam papers.
 */
export async function regradeExamPapers(exam: Exam): Promise<GradedPaper[]> {
  const all = await loadAllPapers();
  let changed = false;
  const updatedAll = all.map((p) => {
    if (p.examId !== exam.id) return p;
    changed = true;
    return regradePaperFromDetails(p, exam);
  });
  if (changed) {
    await saveAllPapers(updatedAll);
  }
  return updatedAll.filter((p) => p.examId === exam.id);
}

/**
 * Finds student full name by SBD inside an exam's imported roster.
 */
export function lookupStudentBySbd(
  exam: Exam | null | undefined,
  sbd: string
): StudentRosterEntry | undefined {
  const clean = sbd.trim();
  if (!clean || !exam?.roster?.length) return undefined;
  return exam.roster.find((r) => r.sbd.trim() === clean);
}

/**
 * Parses pasted roster lines from Excel/CSV ("SBD, Họ và tên[, Lớp]" or tab/semicolon separated).
 */
export function parseRosterText(raw: string): StudentRosterEntry[] {
  const entries: StudentRosterEntry[] = [];
  const seen = new Set<string>();
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[\t,;]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const sbd = parts[0].replace(/\s+/g, '');
    // Skip header row like "SBD, Họ tên"
    if (!/\d/.test(sbd)) continue;
    if (seen.has(sbd)) continue;
    seen.add(sbd);
    entries.push({
      sbd,
      fullName: parts[1],
      className: parts[2] || undefined,
    });
  }
  return entries;
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_SETTINGS;
    }
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/**
 * Seeds a sample exam for Trường THPT Lê Hoàng Chiếu on first launch
 * so teachers can test grading immediately.
 */
export async function ensureSeedData(): Promise<Exam[]> {
  const existing = await loadExams();
  if (existing.length > 0) {
    // Auto-migrate unmodified legacy sample exam whose maxScore was 10 instead of 7 (3 + 2 + 2)
    let migrated = false;
    const next = existing.map((exam) => {
      if (
        exam.id === 'exam-lhc-sample-1' &&
        exam.scoring.part1ActiveCount === 12 &&
        exam.scoring.part1PointsPerQuestion === 0.25 &&
        exam.scoring.part2ActiveCount === 2 &&
        exam.scoring.part3ActiveCount === 4 &&
        exam.scoring.part3PointsPerQuestion === 0.5 &&
        exam.scoring.maxScore === 10
      ) {
        migrated = true;
        return {
          ...exam,
          scoring: { ...exam.scoring, maxScore: 7 },
        };
      }
      return exam;
    });
    if (migrated) {
      await saveExams(next);
    }
    return next;
  }

  const now = new Date().toISOString();
  const sampleExam: Exam = {
    id: 'exam-lhc-sample-1',
    name: 'Kiểm tra cuối kỳ I - Toán 11 (Mẫu)',
    subject: 'Toán học',
    className: '11A1',
    date: new Date().toLocaleDateString('vi-VN'),
    templateId: 'lhc-thpt-40-8-6',
    scoring: {
      part1PointsPerQuestion: 0.25,
      part1ActiveCount: 12,
      part2ProgressivePoints: [0.1, 0.25, 0.5, 1.0],
      part2ActiveCount: 2,
      part3PointsPerQuestion: 0.5,
      part3ActiveCount: 4,
      maxScore: 7,
    },
      answerKeys: [
      {
        examCode: '440',
        part1: {
          1: 'B',
          2: 'C',
          3: 'B',
          4: 'C',
          5: 'C',
          6: 'A',
          7: 'D',
          8: 'A',
          9: 'A',
          10: 'C',
          11: 'A',
          12: 'A',
        },
        part2: {
          1: { a: 'F', b: 'T', c: 'F', d: 'T' },
          2: { a: 'T', b: 'F', c: 'T', d: 'T' },
        },
        part3: {
          1: '7,25',
          2: '7',
          3: '0,6',
          4: '88',
        },
      },
    ],
    roster: [
      { sbd: '111203', fullName: 'Ng. Phan Hồng Thắm', className: '11A1' },
      { sbd: '114200', fullName: 'Nguyễn Thanh Thảo', className: '11A1' },
    ],
    createdAt: now,
    updatedAt: now,
  };

  await saveExams([sampleExam]);
  return [sampleExam];
}
