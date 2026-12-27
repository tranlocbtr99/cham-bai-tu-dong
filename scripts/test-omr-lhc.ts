import fs from 'fs';
import path from 'path';
import {
  decodeJpegToGray,
  detectSheetFiducials,
  findBlackSquareMarkers,
  readSheetFromJpeg,
} from '../src/omr/omrEngine';
import { getTemplateById } from '../src/omr/templates';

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
console.log(`Detected ${blobs.length} black square blobs:`);
for (const b of blobs) {
  console.log(
    `  cx=${(b.cx / gray.width).toFixed(4)} (${Math.round(b.cx)}), cy=${(b.cy / gray.height).toFixed(4)} (${Math.round(b.cy)}), w=${b.width}, h=${b.height}, fill=${b.fillRatio.toFixed(2)}`
  );
}

const fid = detectSheetFiducials(gray, template);
console.log('Detected fiducials:', JSON.stringify(fid, null, 2));

const { result } = readSheetFromJpeg(bytes, template);
console.log('\n=== OMR READ RESULT ===');
console.log('SBD:', result.sbd, '(expected: 111203)');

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

let p1Match = 0;
console.log('\nPart I (1..15):');
for (let q = 1; q <= 15; q++) {
  const got = result.part1[q] || '';
  const exp = expectedP1[q] || '';
  const ok = got === exp;
  if (ok) p1Match++;
  console.log(`  Q${q}: got="${got}" exp="${exp}" ${ok ? 'OK' : 'MISMATCH'}`);
}

const expectedP2: Record<number, Record<'a' | 'b' | 'c' | 'd', string>> = {
  1: { a: 'F', b: 'T', c: 'F', d: 'T' },
  2: { a: 'T', b: 'F', c: 'T', d: 'T' },
};
console.log('\nPart II (1..3):');
for (let q = 1; q <= 3; q++) {
  console.log(`  Q${q}: got=${JSON.stringify(result.part2[q])} exp=${JSON.stringify(expectedP2[q] || { a: '', b: '', c: '', d: '' })}`);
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
}
