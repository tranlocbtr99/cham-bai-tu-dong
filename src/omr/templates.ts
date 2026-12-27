import { SheetTemplate, McqBlockSpec, TrueFalseQuestionSpec, ShortAnswerQuestionSpec } from '@/types';

/**
 * Helper to generate standard MCQ blocks evenly across normalized [0..1] sheet space.
 */
function buildMcqBlocks(
  blockCount: number,
  rowsPerBlock: number,
  startX: number,
  blockGapX: number,
  originY: number,
  stepX: number,
  stepY: number,
  radius: number
): McqBlockSpec[] {
  const blocks: McqBlockSpec[] = [];
  for (let b = 0; b < blockCount; b++) {
    blocks.push({
      startQuestion: b * rowsPerBlock + 1,
      count: rowsPerBlock,
      options: ['A', 'B', 'C', 'D'],
      originX: startX + b * blockGapX,
      originY,
      stepX,
      stepY,
      radius,
    });
  }
  return blocks;
}

/**
 * Helper to build Lê Hoàng Chiếu Part II (8 True/False questions in 4 boxes of 2 questions each).
 */
function buildLhcPart2Questions(): TrueFalseQuestionSpec[] {
  // Calibrated directly in p2H section-normalized [0..1] coordinates
  const boxStartX = [0.0933, 0.3333, 0.5733, 0.8133];
  const secondQOffset = 0.0958;
  const stepX = 0.0478;
  const originY = 0.3915;
  const stepY = 0.1271;
  const radius = 0.011;

  const questions: TrueFalseQuestionSpec[] = [];
  let qNum = 1;
  for (let box = 0; box < 4; box++) {
    for (let inner = 0; inner < 2; inner++) {
      questions.push({
        questionNumber: qNum++,
        subItems: ['a', 'b', 'c', 'd'],
        originX: boxStartX[box] + inner * secondQOffset,
        originY,
        stepX,
        stepY,
        radius,
      });
    }
  }
  return questions;
}

/**
 * Helper to build Lê Hoàng Chiếu Part III (6 Short Answer numeric grid questions).
 */
function buildLhcPart3Questions(): ShortAnswerQuestionSpec[] {
  // Calibrated across all real-world LHC photos in p3H section-normalized [0..1] coordinates
  const startX = 0.0772;
  const blockGapX = 0.1557;
  const originY = 0.1435;
  const stepX = 0.0314;
  const stepY = 0.0654;
  const radius = 0.010;

  const questions: ShortAnswerQuestionSpec[] = [];
  for (let i = 0; i < 6; i++) {
    questions.push({
      questionNumber: i + 1,
      originX: startX + i * blockGapX,
      originY,
      stepX,
      stepY,
      radius,
      minusCols: [0],
      commaCols: [1, 2],
      digitCols: [0, 1, 2, 3],
    });
  }
  return questions;
}

/**
 * Complete template library:
 * - Featured: Trường THPT Lê Hoàng Chiếu (custom sheet)
 * - MOET 2025 standard 3-part sheet
 * - Classic UnT Chấm Bài templates (18-4-6, 50 MCQ, 40 MCQ, 20 MCQ)
 */
export const SHEET_TEMPLATES: SheetTemplate[] = [
  {
    id: 'lhc-thpt-40-8-6',
    name: 'Mẫu THPT Lê Hoàng Chiếu (40-8-6)',
    shortName: 'THPT Lê Hoàng Chiếu',
    schoolOrSource: 'Trường THPT Lê Hoàng Chiếu - Vĩnh Long',
    description:
      'Mẫu phiếu riêng Trường THPT Lê Hoàng Chiếu: SBD 6 số (góc trên phải), Mã đề ghi tay, Phần I (40 câu ABCD), Phần II (8 câu Đúng/Sai), Phần III (6 câu trả lời ngắn).',
    category: 'school_custom',
    featured: true,
    anchorAspectRatio: 0.75,
    fiducialMode: 'lhc_multi_anchor',
    hasHandwrittenExamCode: true,
    sbdGrid: {
      digits: 6,
      // Calibrated across multiple real-world LHC photos in sbdH [0..1]
      originX: 0.820,
      originY: 0.204,
      stepX: 0.025,
      stepY: 0.047,
      radius: 0.0085,
    },
    part1: {
      enabled: true,
      totalQuestions: 40,
      defaultPointsPerQuestion: 0.25,
      // Calibrated directly in p1H [0..1] (p1Left, p1Right, p2Right, p2Left)
      blocks: [
        {
          startQuestion: 1,
          count: 10,
          options: ['A', 'B', 'C', 'D'],
          originX: 0.0905,
          originY: 0.1815,
          stepX: 0.0472,
          stepY: 0.0756,
          radius: 0.011,
        },
        {
          startQuestion: 11,
          count: 10,
          options: ['A', 'B', 'C', 'D'],
          originX: 0.3305,
          originY: 0.1815,
          stepX: 0.0472,
          stepY: 0.0756,
          radius: 0.011,
        },
        {
          startQuestion: 21,
          count: 10,
          options: ['A', 'B', 'C', 'D'],
          originX: 0.5705,
          originY: 0.1815,
          stepX: 0.0472,
          stepY: 0.0756,
          radius: 0.011,
        },
        {
          startQuestion: 31,
          count: 10,
          options: ['A', 'B', 'C', 'D'],
          originX: 0.8105,
          originY: 0.1815,
          stepX: 0.0472,
          stepY: 0.0756,
          radius: 0.011,
        },
      ],
    },
    part2: {
      enabled: true,
      totalQuestions: 8,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: buildLhcPart2Questions(),
    },
    part3: {
      enabled: true,
      totalQuestions: 6,
      defaultPointsPerQuestion: 0.5,
      questions: buildLhcPart3Questions(),
    },
  },
  {
    id: 'moet-2025-standard',
    name: 'Phiếu chuẩn Bộ GD&ĐT 2025 (40-8-6)',
    shortName: 'Chuẩn Bộ GD&ĐT 2025',
    schoolOrSource: 'Bộ Giáo dục & Đào tạo (CV 1239)',
    description:
      'Phiếu chuẩn thi tốt nghiệp THPT 2025 với 4 ô vuông định vị 4 góc: SBD 6 số, Mã đề 3 số, Phần I (40 câu), Phần II (8 câu Đ/S), Phần III (6 câu TLN).',
    category: 'moet_2025',
    anchorAspectRatio: 0.71,
    fiducialMode: 'four_corners',
    sbdGrid: {
      digits: 6,
      originX: 0.65,
      originY: 0.08,
      stepX: 0.026,
      stepY: 0.021,
      radius: 0.008,
    },
    examCodeGrid: {
      digits: 3,
      originX: 0.85,
      originY: 0.08,
      stepX: 0.026,
      stepY: 0.021,
      radius: 0.008,
    },
    part1: {
      enabled: true,
      totalQuestions: 40,
      defaultPointsPerQuestion: 0.25,
      blocks: buildMcqBlocks(4, 10, 0.08, 0.23, 0.34, 0.042, 0.022, 0.008),
    },
    part2: {
      enabled: true,
      totalQuestions: 8,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: buildLhcPart2Questions().map((q) => ({ ...q, originY: 0.61, stepY: 0.024 })),
    },
    part3: {
      enabled: true,
      totalQuestions: 6,
      defaultPointsPerQuestion: 0.5,
      questions: buildLhcPart3Questions().map((q) => ({ ...q, originY: 0.74, stepY: 0.019 })),
    },
  },
  {
    id: 'unt-mix-18-4-6',
    name: 'UnT Hỗn hợp 3 phần (18-4-6)',
    shortName: 'UnT 18-4-6',
    schoolOrSource: 'Hệ mẫu UnT Chấm Bài',
    description:
      'Phiếu kiểm tra 45 phút / học kỳ theo cấu trúc mới: 18 câu ABCD, 4 câu Đúng/Sai và 6 câu trả lời ngắn.',
    category: 'unt_standard',
    anchorAspectRatio: 0.72,
    fiducialMode: 'four_corners',
    sbdGrid: {
      digits: 6,
      originX: 0.62,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.022,
      radius: 0.0085,
    },
    examCodeGrid: {
      digits: 3,
      originX: 0.84,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.022,
      radius: 0.0085,
    },
    part1: {
      enabled: true,
      totalQuestions: 18,
      defaultPointsPerQuestion: 0.25,
      blocks: buildMcqBlocks(2, 9, 0.12, 0.42, 0.34, 0.055, 0.025, 0.009),
    },
    part2: {
      enabled: true,
      totalQuestions: 4,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: buildLhcPart2Questions()
        .slice(0, 4)
        .map((q, idx) => ({
          ...q,
          originX: 0.10 + idx * 0.22,
          originY: 0.60,
          stepY: 0.025,
        })),
    },
    part3: {
      enabled: true,
      totalQuestions: 6,
      defaultPointsPerQuestion: 0.5,
      questions: buildLhcPart3Questions().map((q) => ({ ...q, originY: 0.74, stepY: 0.019 })),
    },
  },
  {
    id: 'unt-mcq-50',
    name: 'UnT Trắc nghiệm 50 câu ABCD',
    shortName: 'UnT 50 câu',
    schoolOrSource: 'Hệ mẫu UnT Chấm Bài',
    description:
      'Phiếu trắc nghiệm truyền thống 50 câu 4 đáp án A-B-C-D (3 cột), SBD 6 số, Mã đề 3 số.',
    category: 'unt_standard',
    anchorAspectRatio: 0.71,
    fiducialMode: 'four_corners',
    sbdGrid: {
      digits: 6,
      originX: 0.62,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.021,
      radius: 0.0085,
    },
    examCodeGrid: {
      digits: 3,
      originX: 0.84,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.021,
      radius: 0.0085,
    },
    part1: {
      enabled: true,
      totalQuestions: 50,
      defaultPointsPerQuestion: 0.2,
      blocks: [
        ...buildMcqBlocks(2, 17, 0.09, 0.31, 0.35, 0.05, 0.034, 0.0095),
        {
          startQuestion: 35,
          count: 16,
          options: ['A', 'B', 'C', 'D'],
          originX: 0.71,
          originY: 0.35,
          stepX: 0.05,
          stepY: 0.034,
          radius: 0.0095,
        },
      ],
    },
    part2: {
      enabled: false,
      totalQuestions: 0,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: [],
    },
    part3: {
      enabled: false,
      totalQuestions: 0,
      defaultPointsPerQuestion: 0,
      questions: [],
    },
  },
  {
    id: 'unt-mcq-40',
    name: 'UnT Trắc nghiệm 40 câu ABCD',
    shortName: 'UnT 40 câu',
    schoolOrSource: 'Hệ mẫu UnT Chấm Bài',
    description:
      'Phiếu trắc nghiệm 40 câu 4 đáp án A-B-C-D (4 cột × 10 câu), phù hợp kiểm tra 45 phút.',
    category: 'unt_standard',
    anchorAspectRatio: 0.72,
    fiducialMode: 'four_corners',
    sbdGrid: {
      digits: 6,
      originX: 0.62,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.022,
      radius: 0.0085,
    },
    examCodeGrid: {
      digits: 3,
      originX: 0.84,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.022,
      radius: 0.0085,
    },
    part1: {
      enabled: true,
      totalQuestions: 40,
      defaultPointsPerQuestion: 0.25,
      blocks: buildMcqBlocks(4, 10, 0.08, 0.23, 0.42, 0.044, 0.046, 0.0095),
    },
    part2: {
      enabled: false,
      totalQuestions: 0,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: [],
    },
    part3: {
      enabled: false,
      totalQuestions: 0,
      defaultPointsPerQuestion: 0,
      questions: [],
    },
  },
  {
    id: 'unt-mcq-20',
    name: 'UnT Trắc nghiệm 20 câu ABCD',
    shortName: 'UnT 20 câu',
    schoolOrSource: 'Hệ mẫu UnT Chấm Bài',
    description:
      'Phiếu trắc nghiệm nhanh 15 phút gồm 20 câu ABCD (2 cột × 10 câu), kích thước ô tô lớn dễ quét.',
    category: 'unt_standard',
    anchorAspectRatio: 0.72,
    fiducialMode: 'four_corners',
    sbdGrid: {
      digits: 6,
      originX: 0.62,
      originY: 0.08,
      stepX: 0.028,
      stepY: 0.022,
      radius: 0.009,
    },
    part1: {
      enabled: true,
      totalQuestions: 20,
      defaultPointsPerQuestion: 0.5,
      blocks: buildMcqBlocks(2, 10, 0.14, 0.44, 0.40, 0.07, 0.048, 0.012),
    },
    part2: {
      enabled: false,
      totalQuestions: 0,
      progressivePoints: [0.1, 0.25, 0.5, 1.0],
      questions: [],
    },
    part3: {
      enabled: false,
      totalQuestions: 0,
      defaultPointsPerQuestion: 0,
      questions: [],
    },
  },
];

export function getTemplateById(id: string): SheetTemplate {
  return SHEET_TEMPLATES.find((t) => t.id === id) || SHEET_TEMPLATES[0];
}
