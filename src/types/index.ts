export type SheetCategory = 'school_custom' | 'moet_2025' | 'unt_standard';

export type QuestionSectionType = 'mcq' | 'true_false' | 'short_answer';

export interface Point2D {
  x: number;
  y: number;
}

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Defines a bubble grid region in normalized template coordinates [0..1, 0..1]
 * relative to the 4 outer fiducial markers (or section fiducials).
 */
export interface McqBlockSpec {
  startQuestion: number; // 1-based
  count: number;
  options: string[]; // ['A','B','C','D']
  /** Top-left bubble center (col 0, row 0) in normalized [0..1] sheet space */
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
  radius: number;
}

export interface TrueFalseQuestionSpec {
  questionNumber: number; // 1-based
  subItems: ('a' | 'b' | 'c' | 'd')[];
  /** Top-left bubble center (Đúng of item a) in normalized [0..1] sheet space */
  originX: number;
  originY: number;
  stepX: number; // distance from Đúng to Sai
  stepY: number; // distance between a, b, c, d
  radius: number;
}

export interface ShortAnswerQuestionSpec {
  questionNumber: number; // 1-based
  /** Top-left of the 4-column grid (col 0, row '-' at index 0) */
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
  radius: number;
  /** Row 0: '-' at col 0; Row 1: ',' at cols 1,2; Rows 2..11: '0'..'9' at cols 0..3 */
  minusCols: number[];
  commaCols: number[];
  digitCols: number[];
}

export interface DigitGridSpec {
  digits: number;
  /** Top-left bubble center (col 0, digit 0) */
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
  radius: number;
}

export interface SheetTemplate {
  id: string;
  name: string;
  shortName: string;
  schoolOrSource: string;
  description: string;
  category: SheetCategory;
  featured?: boolean;
  /** Aspect ratio width/height of the anchor bounding box */
  anchorAspectRatio: number;
  /** Expected fiducial marker layout description */
  fiducialMode: 'lhc_multi_anchor' | 'four_corners';
  sbdGrid?: DigitGridSpec;
  examCodeGrid?: DigitGridSpec;
  hasHandwrittenExamCode?: boolean;
  part1: {
    enabled: boolean;
    totalQuestions: number;
    defaultPointsPerQuestion: number;
    blocks: McqBlockSpec[];
  };
  part2: {
    enabled: boolean;
    totalQuestions: number;
    /** MOET 2025 progressive scoring: 1->0.1, 2->0.25, 3->0.5, 4->1.0 */
    progressivePoints: [number, number, number, number];
    questions: TrueFalseQuestionSpec[];
  };
  part3: {
    enabled: boolean;
    totalQuestions: number;
    defaultPointsPerQuestion: number;
    questions: ShortAnswerQuestionSpec[];
  };
}

export interface ScoringConfig {
  part1PointsPerQuestion: number;
  part1ActiveCount: number;
  part2ProgressivePoints: [number, number, number, number];
  part2ActiveCount: number;
  part3PointsPerQuestion: number;
  part3ActiveCount: number;
  maxScore: number;
}

export type TrueFalseValue = 'T' | 'F' | '';

export interface AnswerKey {
  examCode: string; // e.g., "440", "101"
  /** Part I: questionNumber (1..N) -> 'A'|'B'|'C'|'D' */
  part1: Record<number, string>;
  /** Part II: questionNumber (1..N) -> { a: 'T'|'F', b: ..., c: ..., d: ... } */
  part2: Record<number, Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>>;
  /** Part III: questionNumber (1..N) -> string e.g. "7,25", "-1,5", "88" */
  part3: Record<number, string>;
}

export interface StudentRosterEntry {
  sbd: string;
  fullName: string;
  className?: string;
}

export interface Exam {
  id: string;
  name: string;
  subject: string;
  className: string;
  date: string;
  templateId: string;
  scoring: ScoringConfig;
  answerKeys: AnswerKey[];
  roster?: StudentRosterEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface BubbleOverlayItem {
  x: number; // normalized [0..1] of captured image
  y: number;
  r: number;
  status: 'correct' | 'wrong' | 'expected' | 'blank' | 'duplicate' | 'sbd';
  label?: string;
}

export interface Part1ItemResult {
  question: number;
  selected: string; // '' if blank, 'MULTI' if double-marked
  correct: string;
  isCorrect: boolean;
  points: number;
}

export interface Part2ItemResult {
  question: number;
  selected: Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>;
  correct: Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>;
  correctSubCount: number;
  points: number;
}

export interface Part3ItemResult {
  question: number;
  selected: string;
  correct: string;
  isCorrect: boolean;
  points: number;
}

export interface GradedPaper {
  id: string;
  examId: string;
  studentSbd: string;
  studentName?: string;
  examCode: string;
  score: number;
  maxScore: number;
  part1Score: number;
  part2Score: number;
  part3Score: number;
  part1CorrectCount: number;
  part2CorrectSubCount: number;
  part3CorrectCount: number;
  part1Details: Part1ItemResult[];
  part2Details: Part2ItemResult[];
  part3Details: Part3ItemResult[];
  imageUri?: string;
  imageWidth?: number;
  imageHeight?: number;
  overlays: BubbleOverlayItem[];
  confidence: number; // 0..1
  gradedAt: string;
}
