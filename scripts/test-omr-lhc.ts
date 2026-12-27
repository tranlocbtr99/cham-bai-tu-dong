import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { homographyFromUnitSquare } from '../src/omr/homography';
import {
  decodeJpegToGray,
  detectSheetFiducials,
  findBlackSquareMarkers,
  gradeRawResult,
  normalizeShortAnswer,
  readSheetFromJpeg,
} from '../src/omr/omrEngine';
import { getTemplateById } from '../src/omr/templates';
import { AnswerKey, Exam } from '../src/types';

const imgPath =
  process.argv[2] ||
  path.resolve(
    'C:/Users/tranl/.gemini/antigravity/brain/0131b91c-2075-448a-a1ff-8b919bbc1ace/.user_uploaded/media_1798344925105_6c240067.jpg'
  );

const bytes = new Uint8Array(fs.readFileSync(imgPath));
const gray = decodeJpegToGray(bytes);
const template = getTemplateById('lhc-thpt-40-8-6');

console.log(`Image size: ${gray.width} x ${gray.height}`);

const blobs = findBlackSquareMarkers(gray);
console.log(`Detected ${blobs.length} black square blobs`);

const fid = detectSheetFiducials(gray, template);
console.log('Fiducial confidence:', fid.confidence);
assert.strictEqual(fid.confidence, 1, 'Expected 100% fiducial confidence on LHC sheet');

const { result } = readSheetFromJpeg(bytes, template);
console.log('\n=== OMR READ RESULT ===');
console.log('SBD:', result.sbd, '(expected: 111203)');
assert.strictEqual(result.sbd, '111203', 'SBD mismatch');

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

console.log('\nPart I (1..15):');
for (let q = 1; q <= 15; q++) {
  const got = result.part1[q] || '';
  const exp = expectedP1[q] || '';
  const ok = got === exp;
  console.log(`  Q${q}: got="${got}" exp="${exp}" ${ok ? 'OK' : 'MISMATCH'}`);
  assert.strictEqual(got, exp, `Part I Q${q} mismatch`);
}

const expectedP2: Record<number, Record<'a' | 'b' | 'c' | 'd', 'T' | 'F' | ''>> = {
  1: { a: 'F', b: 'T', c: 'F', d: 'T' },
  2: { a: 'T', b: 'F', c: 'T', d: 'T' },
};
console.log('\nPart II (1..3):');
for (let q = 1; q <= 3; q++) {
  const exp = expectedP2[q] || { a: '', b: '', c: '', d: '' };
  console.log(`  Q${q}: got=${JSON.stringify(result.part2[q])} exp=${JSON.stringify(exp)}`);
  assert.deepStrictEqual(result.part2[q], exp, `Part II Q${q} mismatch`);
}

const expectedP3: Record<number, string> = {
  1: '7,25',
  2: '7',
  3: '0,6',
  4: '88',
  5: '',
  6: '',
};
console.log('\nPart III (1..6):');
for (let q = 1; q <= 6; q++) {
  const got = result.part3[q] || '';
  const exp = expectedP3[q];
  console.log(`  Q${q}: got="${got}" exp="${exp}" ${got === exp ? 'OK' : 'MISMATCH'}`);
  assert.strictEqual(got, exp, `Part III Q${q} mismatch`);
}

// === Scoring & Edge-Case Verification ===
const sampleKey: AnswerKey = {
  examCode: '440',
  part1: expectedP1,
  part2: expectedP2,
  part3: { 1: '7,25', 2: '7', 3: '0,6', 4: '88' },
};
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
  answerKeys: [sampleKey],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const graded = gradeRawResult(result, sampleExam, sampleKey, {
  imageWidth: gray.width,
  imageHeight: gray.height,
});
assert.strictEqual(graded.part1Score, 3, 'Part I score should be 3.0');
assert.strictEqual(graded.part2Score, 2, 'Part II score should be 2.0');
assert.strictEqual(graded.part3Score, 2, 'Part III score should be 2.0');
assert.strictEqual(graded.score, 7, 'Total score should be 7.0');
assert.strictEqual(graded.maxScore, 7, 'Max score should be 7.0');

// MOET 2025 progressive Part II scoring (0/1/2/3/4 subs) + MULTI/blank handling
const edgeRaw = {
  ...result,
  part1: { 1: 'MULTI', 2: '', 3: 'b' },
  part2: {
    1: { a: 'F' as const, b: '' as const, c: '' as const, d: '' as const }, // 1 correct -> 0.1
    2: { a: 'T' as const, b: 'F' as const, c: 'F' as const, d: 'T' as const }, // 3 correct -> 0.5
  },
  part3: { 1: ' 7.250 ', 2: '07', 3: ',6', 4: 'MULTI' },
};
const edgeGraded = gradeRawResult(edgeRaw, sampleExam, sampleKey, {});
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
    { x: 0, y: 100 }, // twisted (BR swapped with BL)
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

console.log('\nALL OMR & LOGIC ASSERTIONS PASSED 100%!');
