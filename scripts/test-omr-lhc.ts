import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { homographyFromUnitSquare } from '../src/omr/homography';
import {
  decodeJpegToGray,
  detectLiveCornerBoxes,
  detectSheetFiducials,
  extractAnswerKeyFromJpeg,
  getUprightRotationFromFiducials,
  gradeRawResult,
  normalizeShortAnswer,
  readSheetFromJpeg,
  regradePaperFromDetails,
  rotateOverlaysAndDimensions,
} from '../src/omr/omrEngine';
import { getTemplateById } from '../src/omr/templates';
import { AnswerKey, Exam } from '../src/types';

const UPLOAD_DIR = path.resolve(
  'C:/Users/tranl/.gemini/antigravity/brain/0131b91c-2075-448a-a1ff-8b919bbc1ace/.user_uploaded'
);

const template = getTemplateById('lhc-thpt-40-8-6');

const expectedP1: Record<number, string> = {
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
};

const expectedP2: Record<number, Record<'a' | 'b' | 'c' | 'd', 'T' | 'F' | ''>> = {
  1: { a: 'F', b: 'T', c: 'F', d: 'T' },
  2: { a: 'T', b: 'F', c: 'T', d: 'T' },
};

interface PhotoCase {
  file: string;
  sbd: string;
  p3: Record<number, string>;
}

const PHOTO_CASES: PhotoCase[] = [
  {
    file: 'media_1798344925105_6c240067.jpg',
    sbd: '111203',
    p3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88', 5: '', 6: '' },
  },
  {
    file: 'media_1798356428914_df886581.jpg',
    sbd: '114200',
    p3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88', 5: '', 6: '' },
  },
  {
    file: 'media_1798356442427_0f2a127f.jpg',
    sbd: '114200',
    p3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88', 5: '', 6: '' },
  },
  {
    file: 'media_1798356451868_178e3949.jpg',
    sbd: '114200',
    p3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88', 5: '', 6: '' },
  },
  {
    file: 'media_1798356462956_06bdd179.jpg',
    sbd: '111203',
    p3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88', 5: '', 6: '' },
  },
];

let primaryBytes: Uint8Array | null = null;
let primaryResult: ReturnType<typeof readSheetFromJpeg>['result'] | null = null;
let primaryWidth = 0;
let primaryHeight = 0;

for (const tc of PHOTO_CASES) {
  const fullPath = path.join(UPLOAD_DIR, tc.file);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing test image: ${fullPath}`);
  }
  const bytes = new Uint8Array(fs.readFileSync(fullPath));
  const gray = decodeJpegToGray(bytes);
  const fid = detectSheetFiducials(gray, template);
  assert.strictEqual(fid.isLocked, true, `[${tc.file}] Expected anchors to lock`);
  assert.ok(fid.confidence >= 0.9, `[${tc.file}] Expected confidence >= 0.9, got ${fid.confidence}`);

  const { result, width, height } = readSheetFromJpeg(bytes, template);
  console.log(
    `[PASS] ${tc.file} (${width}x${height}) conf=${fid.confidence} SBD=${result.sbd} P3=${[1, 2, 3, 4, 5, 6]
      .map((q) => result.part3[q] || '_')
      .join('|')}`
  );

  assert.strictEqual(result.sbd, tc.sbd, `[${tc.file}] SBD mismatch`);
  for (let q = 1; q <= 15; q++) {
    assert.strictEqual(
      result.part1[q] || '',
      expectedP1[q] || '',
      `[${tc.file}] Part I Q${q} mismatch`
    );
  }
  for (let q = 1; q <= 3; q++) {
    const exp = expectedP2[q] || { a: '', b: '', c: '', d: '' };
    assert.deepStrictEqual(result.part2[q], exp, `[${tc.file}] Part II Q${q} mismatch`);
  }
  for (let q = 1; q <= 6; q++) {
    assert.strictEqual(
      result.part3[q] || '',
      tc.p3[q] || '',
      `[${tc.file}] Part III Q${q} mismatch`
    );
  }

  if (!primaryBytes) {
    primaryBytes = bytes;
    primaryResult = result;
    primaryWidth = width;
    primaryHeight = height;
  }
}

// === Master Answer Key Extraction ===
const extractedKey = extractAnswerKeyFromJpeg(primaryBytes!, template, '440');
assert.strictEqual(extractedKey.examCode, '440');
assert.deepStrictEqual(extractedKey.part1, expectedP1, 'Extracted Part I key mismatch');
assert.deepStrictEqual(extractedKey.part2, expectedP2, 'Extracted Part II key mismatch');
assert.deepStrictEqual(
  extractedKey.part3,
  { 1: '7,25', 2: '7', 3: '0,6', 4: '88' },
  'Extracted Part III key mismatch'
);

// === Scoring & Re-grading Verification ===
const sampleExam: Exam = {
  id: 'exam-lhc-sample-1',
  name: 'Kiểm tra cuối kỳ I - Toán 11 (Mẫu)',
  subject: 'Toán học',
  className: '11A1',
  date: '01/01/2026',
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
  answerKeys: [extractedKey],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const graded = gradeRawResult(primaryResult!, sampleExam, extractedKey, {
  imageWidth: primaryWidth,
  imageHeight: primaryHeight,
});
assert.strictEqual(graded.part1Score, 3, 'Part I score should be 3.0');
assert.strictEqual(graded.part2Score, 2, 'Part II score should be 2.0');
assert.strictEqual(graded.part3Score, 2, 'Part III score should be 2.0');
assert.strictEqual(graded.score, 7, 'Total score should be 7.0');
assert.strictEqual(graded.maxScore, 7, 'Max score should be 7.0');

// Tap-to-fix regrade test: change Q1 from B -> A, Part II Q1 sub a from F -> T, Part III Q4 from 88 -> 99
const editedPaper = {
  ...graded,
  part1Details: graded.part1Details.map((d) => (d.question === 1 ? { ...d, selected: 'A' } : d)),
  part2Details: graded.part2Details.map((d) =>
    d.question === 1 ? { ...d, selected: { ...d.selected, a: 'T' as const } } : d
  ),
  part3Details: graded.part3Details.map((d) => (d.question === 4 ? { ...d, selected: '99' } : d)),
};
const regraded = regradePaperFromDetails(editedPaper, sampleExam);
assert.strictEqual(regraded.part1Score, 2.75, 'Regraded Part I should be 2.75');
assert.strictEqual(regraded.part1CorrectCount, 11);
assert.strictEqual(regraded.part2Score, 1.5, 'Regraded Part II (3 subs=0.5 + 4 subs=1.0) = 1.5');
assert.strictEqual(regraded.part2CorrectSubCount, 7);
assert.strictEqual(regraded.part3Score, 1.5, 'Regraded Part III should be 1.5');
assert.strictEqual(regraded.part3CorrectCount, 3);
assert.strictEqual(regraded.score, 5.75, 'Regraded total score should be 5.75');

// MOET 2025 progressive Part II scoring (0/1/2/3/4 subs) + MULTI/blank handling
const edgeRaw = {
  ...primaryResult!,
  part1: { 1: 'MULTI', 2: '', 3: 'b' },
  part2: {
    1: { a: 'F' as const, b: '' as const, c: '' as const, d: '' as const }, // 1 correct -> 0.1
    2: { a: 'T' as const, b: 'F' as const, c: 'F' as const, d: 'T' as const }, // 3 correct -> 0.5
  },
  part3: { 1: ' 7.250 ', 2: '07', 3: ',6', 4: 'MULTI' },
};
const edgeGraded = gradeRawResult(edgeRaw, sampleExam, extractedKey, {});
assert.strictEqual(edgeGraded.part1Score, 0.25, 'Only Q3 ("b") should score 0.25');
assert.strictEqual(edgeGraded.part2Score, 0.6, 'Part II 1-sub (0.1) + 3-sub (0.5) = 0.6');
assert.strictEqual(edgeGraded.part3Score, 1.5, 'Part III Q1..Q3 normalized match, Q4 MULTI = 0');
assert.strictEqual(edgeGraded.score, 2.35, 'Edge total score should be 2.35');

// normalizeShortAnswer unit checks
assert.strictEqual(normalizeShortAnswer(' 7.25 '), '7,25');
assert.strictEqual(normalizeShortAnswer('7,20'), '7,2');
assert.strictEqual(normalizeShortAnswer('-0'), '0');
assert.strictEqual(normalizeShortAnswer('-0,00'), '0');
assert.strictEqual(normalizeShortAnswer('−1,5'), '-1,5');
assert.strictEqual(normalizeShortAnswer('+0088'), '88');
assert.strictEqual(normalizeShortAnswer(',6'), '0,6');
assert.strictEqual(normalizeShortAnswer('MULTI'), 'MULTI');
assert.strictEqual(normalizeShortAnswer('1,2,3'), '1,2,3');

// Homography degeneracy check
assert.strictEqual(
  homographyFromUnitSquare(
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 100 },
    { x: 100, y: 100 }
  ),
  null,
  'Twisted quad must return null'
);
assert.notStrictEqual(
  homographyFromUnitSquare(
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 0, y: 0 }
  ),
  null,
  '90-degree rotated convex quad must succeed'
);

// Live 4-corner detection check on upright portrait sheet
const liveCheck = detectLiveCornerBoxes(primaryBytes!);
assert.strictEqual(liveCheck.allLocked, true, 'Live 4-corner detector must lock 4/4 on upright LHC sheet');

// Rotation helper unit tests (0° / 90° / 180° / 270°)
const makeFid = (tl: { x: number; y: number }, tr: { x: number; y: number }) => ({
  corners: [tl, tr, { x: 0, y: 0 }, { x: 0, y: 0 }] as [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ],
  isLocked: true,
  confidence: 1,
});
assert.strictEqual(getUprightRotationFromFiducials(makeFid({ x: 100, y: 100 }, { x: 500, y: 100 })), 0);
assert.strictEqual(getUprightRotationFromFiducials(makeFid({ x: 500, y: 100 }, { x: 500, y: 500 })), 270);
assert.strictEqual(getUprightRotationFromFiducials(makeFid({ x: 500, y: 500 }, { x: 100, y: 500 })), 180);
assert.strictEqual(getUprightRotationFromFiducials(makeFid({ x: 100, y: 500 }, { x: 100, y: 100 })), 90);

const testOv = [{ x: 0.2, y: 0.3, r: 0.02, status: 'correct' as const }];
const r90 = rotateOverlaysAndDimensions(testOv, 1000, 2000, 90);
assert.strictEqual(r90.width, 2000);
assert.strictEqual(r90.height, 1000);
assert.ok(Math.abs(r90.overlays[0].x - 0.7) < 1e-6 && Math.abs(r90.overlays[0].y - 0.2) < 1e-6);

const r180 = rotateOverlaysAndDimensions(testOv, 1000, 2000, 180);
assert.strictEqual(r180.width, 1000);
assert.strictEqual(r180.height, 2000);
assert.ok(Math.abs(r180.overlays[0].x - 0.8) < 1e-6 && Math.abs(r180.overlays[0].y - 0.7) < 1e-6);

const r270 = rotateOverlaysAndDimensions(testOv, 1000, 2000, 270);
assert.strictEqual(r270.width, 2000);
assert.strictEqual(r270.height, 1000);
assert.ok(Math.abs(r270.overlays[0].x - 0.3) < 1e-6 && Math.abs(r270.overlays[0].y - 0.8) < 1e-6);

// Confirm horizontal real photos detect non-zero upright rotation
for (const horizFile of ['media_1798356428914_df886581.jpg', 'media_1798356442427_0f2a127f.jpg']) {
  const hb = new Uint8Array(fs.readFileSync(path.join(UPLOAD_DIR, horizFile)));
  const hRes = readSheetFromJpeg(hb, template).result;
  const deg = getUprightRotationFromFiducials(hRes.fiducials);
  assert.ok(deg === 90 || deg === 270, `[${horizFile}] expected 90 or 270 rotation, got ${deg}`);
}

console.log('\nALL 5 REAL PHOTOS + OMR, LIVE CORNERS, KEY EXTRACTION, ROTATION & REGRADE ASSERTIONS PASSED 100%!');
