import jpeg from 'jpeg-js';
import {
  AnswerKey,
  BubbleOverlayItem,
  Exam,
  GradedPaper,
  Part1ItemResult,
  Part2ItemResult,
  Part3ItemResult,
  Point2D,
  SheetTemplate,
  TrueFalseValue,
} from '@/types';
import { applyHomography, HomographyMatrix, homographyFromUnitSquare } from './homography';

export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array; // luminance 0..255
  integral: Float64Array; // (width+1)*(height+1)
}

export interface DetectedFiducials {
  /** Primary 4 corners of the main grading zone [TL, TR, BR, BL] */
  corners: [Point2D, Point2D, Point2D, Point2D];
  /** Optional upper-sheet corners for LHC SBD grid [topLeft, topRight] */
  upperLeft?: Point2D;
  upperRight?: Point2D;
  /** Optional intermediate section anchors for LHC multi-anchor refinement */
  p2Left?: Point2D;
  p2Right?: Point2D;
  p3TopLeft?: Point2D;
  p3TopRight?: Point2D;
  confidence: number;
}

interface DarkBlob {
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  area: number;
  fillRatio: number;
}

/**
 * Decodes a base64 or Uint8Array JPEG into a grayscale image with a precomputed integral image.
 */
export function decodeJpegToGray(jpegBytes: Uint8Array): GrayImage {
  if (!jpegBytes || jpegBytes.length === 0) {
    throw new Error('Dữ liệu ảnh JPEG trống hoặc không hợp lệ.');
  }
  const decoded = jpeg.decode(jpegBytes, { useTArray: true, formatAsRGBA: true });
  const { width, height, data: rgba } = decoded;
  if (width <= 0 || height <= 0) {
    throw new Error('Kích thước ảnh không hợp lệ.');
  }
  const gray = new Uint8Array(width * height);

  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    // Rec. 601 luma
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }

  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const yOff = y * width;
    const iCurr = (y + 1) * stride;
    const iPrev = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += gray[yOff + x];
      integral[iCurr + x + 1] = integral[iPrev + x + 1] + rowSum;
    }
  }

  return { width, height, data: gray, integral };
}

/**
 * Computes mean luminance inside an axis-aligned rectangle [x0, y0, x1, y1] using the integral image.
 */
export function rectMean(img: GrayImage, x0: number, y0: number, x1: number, y1: number): number {
  const lx0 = Math.max(0, Math.min(img.width - 1, Math.floor(x0)));
  const ly0 = Math.max(0, Math.min(img.height - 1, Math.floor(y0)));
  const lx1 = Math.max(lx0 + 1, Math.min(img.width, Math.ceil(x1)));
  const ly1 = Math.max(ly0 + 1, Math.min(img.height, Math.ceil(y1)));
  const stride = img.width + 1;

  const sum =
    img.integral[ly1 * stride + lx1] -
    img.integral[ly0 * stride + lx1] -
    img.integral[ly1 * stride + lx0] +
    img.integral[ly0 * stride + lx0];

  return sum / ((lx1 - lx0) * (ly1 - ly0));
}

/**
 * Finds solid black square fiducial markers using downsampled adaptive thresholding + BFS connected components.
 */
export function findBlackSquareMarkers(img: GrayImage): DarkBlob[] {
  const scale = Math.max(1, Math.floor(Math.min(img.width, img.height) / 360));
  const sw = Math.floor(img.width / scale);
  const sh = Math.floor(img.height / scale);
  const bin = new Uint8Array(sw * sh);

  const winR = Math.max(12, Math.round(Math.min(img.width, img.height) * 0.045));

  for (let sy = 0; sy < sh; sy++) {
    const y = sy * scale + (scale >> 1);
    for (let sx = 0; sx < sw; sx++) {
      const x = sx * scale + (scale >> 1);
      const localMean = rectMean(img, x - winR, y - winR, x + winR, y + winR);
      const val = img.data[y * img.width + x];
      // Marker squares are significantly darker than surrounding paper
      if (val < localMean * 0.62 && val < 140) {
        bin[sy * sw + sx] = 1;
      }
    }
  }

  const visited = new Uint8Array(sw * sh);
  const blobs: DarkBlob[] = [];
  const queue = new Int32Array(sw * sh);

  const minSide = Math.max(4, Math.round(sw * 0.015));
  const maxSide = Math.round(sw * 0.075);

  for (let sy = 0; sy < sh; sy++) {
    for (let sx = 0; sx < sw; sx++) {
      const idx = sy * sw + sx;
      if (!bin[idx] || visited[idx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      visited[idx] = 1;

      let minX = sx;
      let maxX = sx;
      let minY = sy;
      let maxY = sy;
      let sumX = 0;
      let sumY = 0;
      let area = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % sw;
        const cy = (cur / sw) | 0;
        area++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [cur - 1, cur + 1, cur - sw, cur + sw];
        for (let k = 0; k < 4; k++) {
          const nIdx = neighbors[k];
          if (nIdx >= 0 && nIdx < sw * sh && bin[nIdx] && !visited[nIdx]) {
            const nx = nIdx % sw;
            if (Math.abs(nx - cx) <= 1) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = bw / bh;
      const fillRatio = area / (bw * bh);

      if (
        bw >= minSide &&
        bw <= maxSide &&
        bh >= minSide &&
        bh <= maxSide &&
        aspect >= 0.65 &&
        aspect <= 1.55 &&
        fillRatio >= 0.62
      ) {
        blobs.push({
          cx: (sumX / area) * scale,
          cy: (sumY / area) * scale,
          minX: minX * scale,
          maxX: (maxX + 1) * scale,
          minY: minY * scale,
          maxY: (maxY + 1) * scale,
          width: bw * scale,
          height: bh * scale,
          area: area * scale * scale,
          fillRatio,
        });
      }
    }
  }

  return blobs;
}

function pickClosestBlob(
  blobs: DarkBlob[],
  targetX: number,
  targetY: number,
  maxDist: number
): DarkBlob | null {
  let best: DarkBlob | null = null;
  let bestDist = maxDist;
  for (const b of blobs) {
    const d = Math.hypot(b.cx - targetX, b.cy - targetY);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Detects sheet fiducial anchors for either the multi-anchor THPT Lê Hoàng Chiếu sheet
 * or standard 4-corner sheets.
 */
export function detectSheetFiducials(
  img: GrayImage,
  template: SheetTemplate
): DetectedFiducials {
  const blobs = findBlackSquareMarkers(img);
  const W = img.width;
  const H = img.height;
  const diag = Math.hypot(W, H);
  // Prefer true fiducial-sized squares over smaller filled pencil bubbles
  const minFiducialSide = Math.min(W, H) * 0.019;
  const largeBlobs = blobs.filter(
    (b) => Math.min(b.width, b.height) >= minFiducialSide && b.fillRatio >= 0.72
  );
  const candidateBlobs = largeBlobs.length >= 4 ? largeBlobs : blobs;

  if (template.fiducialMode === 'lhc_multi_anchor') {
    // Filter candidates near left edge (x < 0.28 W) and right edge (x > 0.72 W)
    const leftBlobs = candidateBlobs
      .filter((b) => b.cx < W * 0.28)
      .sort((a, b) => a.cy - b.cy);
    const rightBlobs = candidateBlobs
      .filter((b) => b.cx > W * 0.72)
      .sort((a, b) => a.cy - b.cy);

    // Expected y-bands on full portrait photo of LHC sheet:
    // Upper-left: ~0.03 H
    // Phần I left/right: ~0.28..0.32 H
    // Phần II left/right: ~0.49..0.53 H
    // Phần III top left/right: ~0.62..0.66 H
    // Phần III bottom left/right: ~0.89..0.96 H
    const upperLeft = pickClosestBlob(leftBlobs, W * 0.055, H * 0.035, diag * 0.14);
    const p1Left = pickClosestBlob(leftBlobs, W * 0.058, H * 0.295, diag * 0.12);
    const p1Right = pickClosestBlob(rightBlobs, W * 0.855, H * 0.285, diag * 0.12);
    const p2Left = pickClosestBlob(leftBlobs, W * 0.058, H * 0.512, diag * 0.10);
    const p2Right = pickClosestBlob(rightBlobs, W * 0.875, H * 0.492, diag * 0.10);
    const p3TopLeft = pickClosestBlob(leftBlobs, W * 0.062, H * 0.646, diag * 0.10);
    const p3TopRight = pickClosestBlob(rightBlobs, W * 0.890, H * 0.625, diag * 0.10);
    const p3BotLeft = pickClosestBlob(leftBlobs, W * 0.072, H * 0.935, diag * 0.12);
    const p3BotRight = pickClosestBlob(rightBlobs, W * 0.922, H * 0.905, diag * 0.12);

    // Upper-right SBD bar marker (first bar near top-right)
    const upperRight =
      pickClosestBlob(rightBlobs, W * 0.825, H * 0.048, diag * 0.12) ||
      (upperLeft && p1Left && p1Right
        ? {
            cx: upperLeft.cx + (p1Right.cx - p1Left.cx) * 0.96,
            cy: upperLeft.cy + (p1Right.cy - p1Left.cy),
          }
        : undefined);

    const foundCore = [p1Left, p1Right, p3BotRight, p3BotLeft].filter(Boolean).length;

    const tl: Point2D = p1Left
      ? { x: p1Left.cx, y: p1Left.cy }
      : { x: W * 0.06, y: H * 0.295 };
    const tr: Point2D = p1Right
      ? { x: p1Right.cx, y: p1Right.cy }
      : { x: W * 0.855, y: H * 0.285 };
    const br: Point2D = p3BotRight
      ? { x: p3BotRight.cx, y: p3BotRight.cy }
      : { x: W * 0.92, y: H * 0.905 };
    const bl: Point2D = p3BotLeft
      ? { x: p3BotLeft.cx, y: p3BotLeft.cy }
      : { x: W * 0.072, y: H * 0.935 };

    const extraFound = [upperLeft, p2Left, p2Right, p3TopLeft, p3TopRight].filter(Boolean).length;
    const confidence = Math.min(1, foundCore * 0.2 + extraFound * 0.04);

    return {
      corners: [tl, tr, br, bl],
      upperLeft: upperLeft ? { x: upperLeft.cx, y: upperLeft.cy } : undefined,
      upperRight: upperRight ? { x: upperRight.cx, y: upperRight.cy } : undefined,
      p2Left: p2Left ? { x: p2Left.cx, y: p2Left.cy } : undefined,
      p2Right: p2Right ? { x: p2Right.cx, y: p2Right.cy } : undefined,
      p3TopLeft: p3TopLeft ? { x: p3TopLeft.cx, y: p3TopLeft.cy } : undefined,
      p3TopRight: p3TopRight ? { x: p3TopRight.cx, y: p3TopRight.cy } : undefined,
      confidence,
    };
  }

  // Standard 4-corner fiducial detection
  const tlBlob = pickClosestBlob(candidateBlobs, W * 0.08, H * 0.08, diag * 0.22);
  const trBlob = pickClosestBlob(candidateBlobs, W * 0.92, H * 0.08, diag * 0.22);
  const brBlob = pickClosestBlob(candidateBlobs, W * 0.92, H * 0.92, diag * 0.22);
  const blBlob = pickClosestBlob(candidateBlobs, W * 0.08, H * 0.92, diag * 0.22);

  const found = [tlBlob, trBlob, brBlob, blBlob].filter(Boolean).length;
  return {
    corners: [
      tlBlob ? { x: tlBlob.cx, y: tlBlob.cy } : { x: W * 0.07, y: H * 0.07 },
      trBlob ? { x: trBlob.cx, y: trBlob.cy } : { x: W * 0.93, y: H * 0.07 },
      brBlob ? { x: brBlob.cx, y: brBlob.cy } : { x: W * 0.93, y: H * 0.93 },
      blBlob ? { x: blBlob.cx, y: blBlob.cy } : { x: W * 0.07, y: H * 0.93 },
    ],
    confidence: found / 4,
  };
}

/**
 * Measures how darkly filled a circular bubble is at pixel (cx, cy) with pixel radius r.
 * Returns a darkness contrast score in [0..1], where > ~0.18 indicates a pencil-filled bubble.
 */
export function sampleBubbleFillScore(img: GrayImage, cx: number, cy: number, r: number): number {
  const innerR = Math.max(2, Math.round(r * 0.65));
  const outerR = Math.max(innerR + 4, Math.round(r * 1.9));

  const innerMean = rectMean(img, cx - innerR, cy - innerR, cx + innerR, cy + innerR);
  const localBgMean = rectMean(img, cx - outerR, cy - outerR, cx + outerR, cy + outerR);

  if (localBgMean < 20) return 0;
  // Darkness contrast relative to local paper background
  const contrast = (localBgMean - innerMean) / Math.max(localBgMean, 80);
  // Also consider absolute darkness so empty printed circles (~150-200) don't false-trigger
  const absDarkness = Math.max(0, (175 - innerMean) / 175);
  return Math.max(0, contrast * 0.72 + absDarkness * 0.28);
}

/**
 * Selects the filled index (or -1 if blank, -2 if multiple) from a group of bubble fill scores.
 */
function classifyBubbleGroup(
  scores: number[],
  absThreshold = 0.20,
  gapThreshold = 0.07
): { index: number; isMultiple: boolean; bestScore: number } {
  if (scores.length === 0) return { index: -1, isMultiple: false, bestScore: 0 };

  let bestIdx = 0;
  let best = scores[0];
  let second = -1;

  for (let i = 1; i < scores.length; i++) {
    if (scores[i] > best) {
      second = best;
      best = scores[i];
      bestIdx = i;
    } else if (scores[i] > second) {
      second = scores[i];
    }
  }

  // Median baseline of the row/column
  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];

  if (best < absThreshold || best - median < gapThreshold) {
    return { index: -1, isMultiple: false, bestScore: best };
  }

  // Check if a second bubble is also clearly filled (duplicate mark)
  if (second >= absThreshold && second - median >= gapThreshold && best - second < 0.08) {
    return { index: bestIdx, isMultiple: true, bestScore: best };
  }

  return { index: bestIdx, isMultiple: false, bestScore: best };
}

export function normalizeShortAnswer(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/\./g, ',')
    .replace(/^\+/, '');

  if (!cleaned) return '';
  if (cleaned.toUpperCase() === 'MULTI') return 'MULTI';

  if (/^-?(?:\d+(?:,\d*)?|,\d+)$/.test(cleaned)) {
    const num = Number(cleaned.replace(',', '.'));
    if (Number.isFinite(num)) {
      return Object.is(num, -0) || num === 0 ? '0' : String(num).replace('.', ',');
    }
  }

  return cleaned;
}

export interface OmrRawReadResult {
  sbd: string;
  examCode: string;
  part1: Record<number, string>;
  part2: Record<number, Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>>;
  part3: Record<number, string>;
  fiducials: DetectedFiducials;
  bubbleCenters: {
    part1: Record<string, { x: number; y: number; r: number }>;
    part2: Record<string, { x: number; y: number; r: number }>;
    part3: Record<string, { x: number; y: number; r: number }>;
    sbd: { x: number; y: number; r: number; digit: string }[];
  };
}

/**
 * Reads all filled bubbles on an answer sheet image using the given SheetTemplate.
 */
export function readSheetFromJpeg(
  jpegBytes: Uint8Array,
  template: SheetTemplate
): { result: OmrRawReadResult; width: number; height: number } {
  const img = decodeJpegToGray(jpegBytes);
  const fiducials = detectSheetFiducials(img, template);
  const [tl, tr, br, bl] = fiducials.corners;

  const mainH = homographyFromUnitSquare(tl, tr, br, bl);
  if (!mainH) {
    throw new Error('Không thể tính toán phối cảnh phiếu trả lời. Vui lòng chụp rõ 4 góc định vị.');
  }

  // Optional section-specific homographies for LHC multi-anchor sheets to eliminate paper curl
  const p1H: HomographyMatrix =
    fiducials.p2Left && fiducials.p2Right
      ? homographyFromUnitSquare(tl, tr, fiducials.p2Right, fiducials.p2Left) || mainH
      : mainH;

  const p2H: HomographyMatrix =
    fiducials.p2Left && fiducials.p2Right && fiducials.p3TopLeft && fiducials.p3TopRight
      ? homographyFromUnitSquare(
          fiducials.p2Left,
          fiducials.p2Right,
          fiducials.p3TopRight,
          fiducials.p3TopLeft
        ) || mainH
      : mainH;

  const p3H: HomographyMatrix =
    fiducials.p3TopLeft && fiducials.p3TopRight
      ? homographyFromUnitSquare(fiducials.p3TopLeft, fiducials.p3TopRight, br, bl) || mainH
      : mainH;

  const sbdH: HomographyMatrix =
    template.fiducialMode === 'lhc_multi_anchor' && fiducials.upperLeft && fiducials.upperRight
      ? homographyFromUnitSquare(fiducials.upperLeft, fiducials.upperRight, tr, tl) || mainH
      : mainH;

  const approxSheetWidth = Math.hypot(tr.x - tl.x, tr.y - tl.y);

  const part1: Record<number, string> = {};
  const part2: Record<number, Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>> = {};
  const part3: Record<number, string> = {};
  const bubbleCenters: OmrRawReadResult['bubbleCenters'] = {
    part1: {},
    part2: {},
    part3: {},
    sbd: [],
  };

  // --- 1. Read SBD ---
  let sbd = '';
  if (template.sbdGrid) {
    const grid = template.sbdGrid;
    const useUpperSpace =
      template.fiducialMode === 'lhc_multi_anchor' && fiducials.upperLeft && fiducials.upperRight;
    const H = useUpperSpace ? sbdH : mainH;

    for (let col = 0; col < grid.digits; col++) {
      const scores: number[] = [];
      const pts: Point2D[] = [];
      for (let digit = 0; digit < 10; digit++) {
        const u = grid.originX + col * grid.stepX;
        const v = grid.originY + digit * grid.stepY;
        const pt = applyHomography(H, u, v);
        pts.push(pt);
        scores.push(sampleBubbleFillScore(img, pt.x, pt.y, grid.radius * approxSheetWidth));
      }
      const cls = classifyBubbleGroup(scores, 0.135, 0.04);
      if (cls.index >= 0) {
        sbd += String(cls.index);
        bubbleCenters.sbd.push({
          x: pts[cls.index].x / img.width,
          y: pts[cls.index].y / img.height,
          r: (grid.radius * approxSheetWidth) / img.width,
          digit: String(cls.index),
        });
      }
    }
  }

  // --- 2. Read Exam Code (if bubble grid exists) ---
  let examCode = '';
  if (template.examCodeGrid) {
    const grid = template.examCodeGrid;
    for (let col = 0; col < grid.digits; col++) {
      const scores: number[] = [];
      for (let digit = 0; digit < 10; digit++) {
        const u = grid.originX + col * grid.stepX;
        const v = grid.originY + digit * grid.stepY;
        const pt = applyHomography(mainH, u, v);
        scores.push(sampleBubbleFillScore(img, pt.x, pt.y, grid.radius * approxSheetWidth));
      }
      const cls = classifyBubbleGroup(scores, 0.135, 0.04);
      if (cls.index >= 0) examCode += String(cls.index);
    }
  }

  // --- 3. Read Part I (MCQ A/B/C/D) ---
  if (template.part1.enabled) {
    const useSectionH =
      template.fiducialMode === 'lhc_multi_anchor' && fiducials.p2Left && fiducials.p2Right;
    const H = useSectionH ? p1H : mainH;

    for (const block of template.part1.blocks) {
      for (let r = 0; r < block.count; r++) {
        const qNum = block.startQuestion + r;
        const scores: number[] = [];
        for (let c = 0; c < block.options.length; c++) {
          const u = block.originX + c * block.stepX;
          const v = block.originY + r * block.stepY;
          const pt = applyHomography(H, u, v);
          const pr = block.radius * approxSheetWidth;
          scores.push(sampleBubbleFillScore(img, pt.x, pt.y, pr));
          bubbleCenters.part1[`${qNum}_${block.options[c]}`] = {
            x: pt.x / img.width,
            y: pt.y / img.height,
            r: pr / img.width,
          };
        }
        const cls = classifyBubbleGroup(scores, 0.19, 0.065);
        if (cls.isMultiple) {
          part1[qNum] = 'MULTI';
        } else if (cls.index >= 0) {
          part1[qNum] = block.options[cls.index];
        } else {
          part1[qNum] = '';
        }
      }
    }
  }

  // --- 4. Read Part II (True/False a, b, c, d) ---
  if (template.part2.enabled) {
    const useSectionH =
      template.fiducialMode === 'lhc_multi_anchor' &&
      fiducials.p2Left &&
      fiducials.p2Right &&
      fiducials.p3TopLeft &&
      fiducials.p3TopRight;
    const H = useSectionH ? p2H : mainH;

    for (const q of template.part2.questions) {
      const ans: Record<'a' | 'b' | 'c' | 'd', TrueFalseValue> = { a: '', b: '', c: '', d: '' };
      for (let r = 0; r < q.subItems.length; r++) {
        const sub = q.subItems[r];
        const v = q.originY + r * q.stepY;

        const ptT = applyHomography(H, q.originX, v);
        const ptF = applyHomography(H, q.originX + q.stepX, v);
        const pr = q.radius * approxSheetWidth;

        const scoreT = sampleBubbleFillScore(img, ptT.x, ptT.y, pr);
        const scoreF = sampleBubbleFillScore(img, ptF.x, ptF.y, pr);

        bubbleCenters.part2[`${q.questionNumber}_${sub}_T`] = {
          x: ptT.x / img.width,
          y: ptT.y / img.height,
          r: pr / img.width,
        };
        bubbleCenters.part2[`${q.questionNumber}_${sub}_F`] = {
          x: ptF.x / img.width,
          y: ptF.y / img.height,
          r: pr / img.width,
        };

        const thr = 0.18;
        if (scoreT >= thr && scoreF >= thr && Math.abs(scoreT - scoreF) < 0.08) {
          ans[sub] = ''; // both marked -> invalid
        } else if (scoreT >= thr && scoreT > scoreF + 0.04) {
          ans[sub] = 'T';
        } else if (scoreF >= thr && scoreF > scoreT + 0.04) {
          ans[sub] = 'F';
        }
      }
      part2[q.questionNumber] = ans;
    }
  }

  // --- 5. Read Part III (Short Answer numeric grid) ---
  if (template.part3.enabled) {
    const useSectionH =
      template.fiducialMode === 'lhc_multi_anchor' && fiducials.p3TopLeft && fiducials.p3TopRight;
    const H = useSectionH ? p3H : mainH;

    for (const q of template.part3.questions) {
      let value = '';
      let hasMultipleInAnyCol = false;
      for (let col = 0; col < 4; col++) {
        const rowCandidates: { char: string; rowIdx: number }[] = [];
        if (q.minusCols.includes(col)) rowCandidates.push({ char: '-', rowIdx: 0 });
        if (q.commaCols.includes(col)) rowCandidates.push({ char: ',', rowIdx: 1 });
        if (q.digitCols.includes(col)) {
          for (let d = 0; d < 10; d++) {
            rowCandidates.push({ char: String(d), rowIdx: d + 2 });
          }
        }

        const scores: number[] = [];
        const pts: Point2D[] = [];
        const pr = q.radius * approxSheetWidth;

        for (const cand of rowCandidates) {
          const u = q.originX + col * q.stepX;
          const v = q.originY + cand.rowIdx * q.stepY;
          const pt = applyHomography(H, u, v);
          pts.push(pt);
          scores.push(sampleBubbleFillScore(img, pt.x, pt.y, pr));
        }

        const cls = classifyBubbleGroup(scores, 0.19, 0.06);
        if (cls.isMultiple) {
          hasMultipleInAnyCol = true;
          if (cls.index >= 0) {
            bubbleCenters.part3[`${q.questionNumber}_${col}`] = {
              x: pts[cls.index].x / img.width,
              y: pts[cls.index].y / img.height,
              r: pr / img.width,
            };
          }
        } else if (cls.index >= 0) {
          const chosen = rowCandidates[cls.index];
          value += chosen.char;
          bubbleCenters.part3[`${q.questionNumber}_${col}`] = {
            x: pts[cls.index].x / img.width,
            y: pts[cls.index].y / img.height,
            r: pr / img.width,
          };
        }
      }
      part3[q.questionNumber] = hasMultipleInAnyCol ? 'MULTI' : value;
    }
  }

  return {
    result: { sbd, examCode, part1, part2, part3, fiducials, bubbleCenters },
    width: img.width,
    height: img.height,
  };
}

/**
 * Scores an OMR read result against an Exam & AnswerKey, generating full breakdown + SVG overlays.
 */
export function gradeRawResult(
  raw: OmrRawReadResult,
  exam: Exam,
  answerKey: AnswerKey,
  meta: { imageUri?: string; imageWidth?: number; imageHeight?: number }
): GradedPaper {
  const overlays: BubbleOverlayItem[] = [];

  // SBD overlays
  for (const s of raw.bubbleCenters.sbd) {
    overlays.push({ x: s.x, y: s.y, r: s.r, status: 'sbd', label: s.digit });
  }

  // Part I scoring
  const part1Details: Part1ItemResult[] = [];
  let part1Score = 0;
  let part1CorrectCount = 0;

  for (let q = 1; q <= exam.scoring.part1ActiveCount; q++) {
    const correct = (answerKey.part1[q] || '').trim().toUpperCase();
    const selected = (raw.part1[q] || '').trim().toUpperCase();
    const isCorrect = Boolean(correct && selected !== 'MULTI' && selected === correct);
    const points = isCorrect ? exam.scoring.part1PointsPerQuestion : 0;

    if (isCorrect) {
      part1CorrectCount++;
      part1Score += points;
    }

    part1Details.push({ question: q, selected, correct, isCorrect, points });

    if (selected && selected !== 'MULTI') {
      const pos = raw.bubbleCenters.part1[`${q}_${selected}`];
      if (pos) {
        overlays.push({
          x: pos.x,
          y: pos.y,
          r: pos.r,
          status: isCorrect ? 'correct' : 'wrong',
        });
      }
    }
    if (!isCorrect && correct) {
      const expPos = raw.bubbleCenters.part1[`${q}_${correct}`];
      if (expPos) {
        overlays.push({
          x: expPos.x,
          y: expPos.y,
          r: expPos.r,
          status: 'expected',
        });
      }
    }
  }

  // Part II scoring (MOET 2025 progressive points: 1->0.1, 2->0.25, 3->0.5, 4->1.0)
  const part2Details: Part2ItemResult[] = [];
  let part2Score = 0;
  let part2CorrectSubCount = 0;
  const subKeys: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

  for (let q = 1; q <= exam.scoring.part2ActiveCount; q++) {
    const correctObj = answerKey.part2[q] || { a: '', b: '', c: '', d: '' };
    const selectedObj = raw.part2[q] || { a: '', b: '', c: '', d: '' };
    let correctSubs = 0;

    for (const sub of subKeys) {
      const cVal = (correctObj[sub] || '').trim().toUpperCase() as TrueFalseValue;
      const sVal = (selectedObj[sub] || '').trim().toUpperCase() as TrueFalseValue;
      const ok = Boolean(cVal && sVal === cVal);
      if (ok) correctSubs++;

      if (sVal) {
        const pos = raw.bubbleCenters.part2[`${q}_${sub}_${sVal}`];
        if (pos) {
          overlays.push({ x: pos.x, y: pos.y, r: pos.r, status: ok ? 'correct' : 'wrong' });
        }
      }
      if (!ok && cVal) {
        const expPos = raw.bubbleCenters.part2[`${q}_${sub}_${cVal}`];
        if (expPos) {
          overlays.push({ x: expPos.x, y: expPos.y, r: expPos.r, status: 'expected' });
        }
      }
    }

    const pts =
      correctSubs > 0 ? Number(exam.scoring.part2ProgressivePoints?.[correctSubs - 1]) || 0 : 0;
    part2CorrectSubCount += correctSubs;
    part2Score += pts;
    part2Details.push({
      question: q,
      selected: selectedObj,
      correct: correctObj,
      correctSubCount: correctSubs,
      points: pts,
    });
  }

  // Part III scoring
  const part3Details: Part3ItemResult[] = [];
  let part3Score = 0;
  let part3CorrectCount = 0;

  for (let q = 1; q <= exam.scoring.part3ActiveCount; q++) {
    const correct = normalizeShortAnswer(answerKey.part3[q] || '');
    const selected = normalizeShortAnswer(raw.part3[q] || '');
    const isCorrect = Boolean(correct && selected !== 'MULTI' && selected === correct);
    const points = isCorrect ? exam.scoring.part3PointsPerQuestion : 0;

    if (isCorrect) {
      part3CorrectCount++;
      part3Score += points;
    }

    part3Details.push({ question: q, selected, correct, isCorrect, points });

    for (let col = 0; col < 4; col++) {
      const pos = raw.bubbleCenters.part3[`${q}_${col}`];
      if (pos) {
        overlays.push({
          x: pos.x,
          y: pos.y,
          r: pos.r,
          status: isCorrect ? 'correct' : 'wrong',
        });
      }
    }
  }

  const totalScore = Math.round((part1Score + part2Score + part3Score) * 100) / 100;

  return {
    id: `paper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    examId: exam.id,
    studentSbd: raw.sbd,
    examCode: answerKey.examCode || raw.examCode,
    score: totalScore,
    maxScore: exam.scoring.maxScore,
    part1Score: Math.round(part1Score * 100) / 100,
    part2Score: Math.round(part2Score * 100) / 100,
    part3Score: Math.round(part3Score * 100) / 100,
    part1CorrectCount,
    part2CorrectSubCount,
    part3CorrectCount,
    part1Details,
    part2Details,
    part3Details,
    imageUri: meta.imageUri,
    imageWidth: meta.imageWidth,
    imageHeight: meta.imageHeight,
    overlays,
    confidence: raw.fiducials.confidence,
    gradedAt: new Date().toISOString(),
  };
}
