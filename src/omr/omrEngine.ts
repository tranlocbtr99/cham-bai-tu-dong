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
  /** All matched fiducial centers (for green overlay verification) */
  matchedAnchors?: Point2D[];
  /** Whether the required anchor geometry was truly locked (never fake fallback) */
  isLocked: boolean;
  /** Human-readable Vietnamese reason when not locked */
  lockMessage?: string;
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

  const minDimS = Math.min(sw, sh);
  const minSide = Math.max(4, Math.round(minDimS * 0.015));
  const maxSide = Math.round(Math.max(sw, sh) * 0.075);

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
        aspect >= 0.50 &&
        aspect <= 1.85 &&
        fillRatio >= 0.58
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

function angleDiffRad(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

interface AnchorPair {
  left: DarkBlob;
  right: DarkBlob;
  width: number;
  angle: number;
  midX: number;
  midY: number;
}

/**
 * Geometric pairwise-column matcher for the THPT Lê Hoàng Chiếu 5-row × 2-column fiducial ladder:
 *   Row 0: SBD top   (upperLeft, upperRight)   ratio = 0.000
 *   Row 1: Phần I    (p1Left, p1Right)         ratio = 0.298
 *   Row 2: Phần II   (p2Left, p2Right)         ratio = 0.547
 *   Row 3: Phần III↑ (p3TopLeft, p3TopRight)   ratio = 0.699
 *   Row 4: Phần III↓ (p3BotLeft, p3BotRight)   ratio = 1.000
 *
 * Completely invariant to sheet position, zoom/scale, camera aspect ratio, rotation (0/90/180/270°
 * plus ±30° perspective tilt), and clutter (pens, rubber bands, desk edges).
 */
function isValidLhcLadderGeometry(
  picked: [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair],
  seedWidth: number
): boolean {
  // 1. All 5 rows must be nearly parallel (within ±6° of median angle)
  const angles = picked.map((r) => r.angle).sort((a, b) => a - b);
  const medianAngle = angles[2];
  for (const r of picked) {
    if (angleDiffRad(r.angle, medianAngle) > 0.105) return false;
  }

  // 2. Left column and right column markers must each be strictly collinear (max perp error <= 4.5% of sheet width)
  const maxColErr = Math.max(10, seedWidth * 0.045);
  const checkCollinear = (pts: Point2D[]): boolean => {
    const p0 = pts[0];
    const p4 = pts[4];
    const dx = p4.x - p0.x;
    const dy = p4.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return false;
    for (let i = 1; i < 4; i++) {
      const dist = Math.abs((pts[i].x - p0.x) * dy - (pts[i].y - p0.y) * dx) / len;
      if (dist > maxColErr) return false;
    }
    return true;
  };
  if (!checkCollinear(picked.map((r) => ({ x: r.left.cx, y: r.left.cy })))) return false;
  if (!checkCollinear(picked.map((r) => ({ x: r.right.cx, y: r.right.cy })))) return false;

  // 3. Adjacent row heights on left vs right must stay balanced (rejects p3Bot jumping up onto filled '7' bubble)
  const leftGap34 = Math.hypot(
    picked[4].left.cx - picked[3].left.cx,
    picked[4].left.cy - picked[3].left.cy
  );
  const rightGap34 = Math.hypot(
    picked[4].right.cx - picked[3].right.cx,
    picked[4].right.cy - picked[3].right.cy
  );
  const gapRatio =
    leftGap34 > rightGap34
      ? leftGap34 / Math.max(1, rightGap34)
      : rightGap34 / Math.max(1, leftGap34);
  if (gapRatio > 1.24) return false;

  // 4. Overall row-width consistency (rejects trapezoid jumps)
  const widths = picked.map((r) => r.width);
  const minW = Math.min(...widths);
  const maxW = Math.max(...widths);
  if (maxW / Math.max(1, minW) > 1.32) return false;

  return true;
}

function matchLhcAnchorLadderInPool(
  pool: DarkBlob[],
  minDim: number,
  maxDim: number
): {
  rows: [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair];
  score: number;
  matchedCount: number;
} | null {
  if (pool.length < 9) return null;

  // Build directed candidate pairs (left -> right) for every pair with plausible row width & size match
  const allPairs: AnchorPair[] = [];
  for (let i = 0; i < pool.length; i++) {
    const a = pool[i];
    const sizeA = Math.sqrt(a.area);
    for (let j = 0; j < pool.length; j++) {
      if (i === j) continue;
      const b = pool[j];
      const sizeB = Math.sqrt(b.area);
      const sizeRatio = sizeA > sizeB ? sizeA / sizeB : sizeB / sizeA;
      if (sizeRatio > 1.75) continue;

      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy);
      if (dist < minDim * 0.35 || dist > maxDim * 1.05) continue;

      allPairs.push({
        left: a,
        right: b,
        width: dist,
        angle: Math.atan2(dy, dx),
        midX: (a.cx + b.cx) * 0.5,
        midY: (a.cy + b.cy) * 0.5,
      });
    }
  }

  if (allPairs.length < 4) return null;

  // Invariant vertical ratios of the 5 rows from top (SBD) to bottom (Phần III bottom)
  const expectedRatios = [0.0, 0.298, 0.547, 0.699, 1.0];
  let bestResult: {
    rows: [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair];
    score: number;
    matchedCount: number;
  } | null = null;

  // Try each pair as a reference direction vector (handles arbitrary rotation & tilt!)
  // Sample deduplicated angle buckets to keep runtime < 5ms.
  const angleBins: number[] = [];
  for (const p of allPairs) {
    if (!angleBins.some((a) => angleDiffRad(a, p.angle) < 0.09)) {
      angleBins.push(p.angle);
    }
  }

  for (const refAngle of angleBins) {
    const ux = Math.cos(refAngle);
    const uy = Math.sin(refAngle);
    // "Down" axis is +90° clockwise from the left->right vector in image coordinates (y grows down)
    const vx = -uy;
    const vy = ux;

    // Collect pairs roughly parallel to refAngle (±12°)
    const parallel = allPairs.filter((p) => angleDiffRad(p.angle, refAngle) < 0.21);
    if (parallel.length < 4) continue;

    // Cluster by similar left-column projection along u (collinearity of left anchors)
    for (let seedIdx = 0; seedIdx < parallel.length; seedIdx++) {
      const seed = parallel[seedIdx];
      const seedLeftU = seed.left.cx * ux + seed.left.cy * uy;
      const seedRightU = seed.right.cx * ux + seed.right.cy * uy;
      const seedWidth = seed.width;
      const uTol = Math.max(24, seedWidth * 0.14);

      const aligned = parallel
        .filter((p) => {
          const wRatio = p.width / seedWidth;
          if (wRatio < 0.72 || wRatio > 1.38) return false;
          const lu = p.left.cx * ux + p.left.cy * uy;
          const ru = p.right.cx * ux + p.right.cy * uy;
          return Math.abs(lu - seedLeftU) < uTol && Math.abs(ru - seedRightU) < uTol;
        })
        .map((p) => ({
          pair: p,
          v: p.midX * vx + p.midY * vy,
        }))
        .sort((a, b) => a.v - b.v);

      // Deduplicate pairs sharing the same left or right marker (keep one closest to seed direction)
      const uniqueRows: { pair: AnchorPair; v: number }[] = [];
      for (const item of aligned) {
        const prev = uniqueRows[uniqueRows.length - 1];
        if (prev && Math.abs(item.v - prev.v) < seedWidth * 0.06) {
          const dItem = angleDiffRad(item.pair.angle, refAngle);
          const dPrev = angleDiffRad(prev.pair.angle, refAngle);
          if (dItem < dPrev) uniqueRows[uniqueRows.length - 1] = item;
        } else {
          uniqueRows.push(item);
        }
      }

      if (uniqueRows.length < 4) continue;

      // Pass 1: Full 5-row (10/10 anchor) match
      const n = Math.min(uniqueRows.length, 9);
      for (let i0 = 0; i0 < n - 4; i0++) {
        for (let i4 = i0 + 4; i4 < n; i4++) {
          const v0 = uniqueRows[i0].v;
          const totalH = uniqueRows[i4].v - v0;
          // Aspect ratio of LHC 5-row bounding box (height / width) is ~0.92..1.35
          const boxAspect = totalH / seedWidth;
          if (boxAspect < 0.78 || boxAspect > 1.55) continue;

          // Pick the best row for each intermediate ratio 1, 2, 3
          const pickBest = (targetRatio: number, afterIdx: number, beforeIdx: number) => {
            let bestIdx = -1;
            let bestErr = 0.095;
            for (let k = afterIdx + 1; k < beforeIdx; k++) {
              const r = (uniqueRows[k].v - v0) / totalH;
              const err = Math.abs(r - targetRatio);
              if (err < bestErr) {
                bestErr = err;
                bestIdx = k;
              }
            }
            return { idx: bestIdx, err: bestErr };
          };

          const m1 = pickBest(expectedRatios[1], i0, i4 - 2);
          if (m1.idx < 0) continue;
          const m2 = pickBest(expectedRatios[2], m1.idx, i4 - 1);
          if (m2.idx < 0) continue;
          const m3 = pickBest(expectedRatios[3], m2.idx, i4);
          if (m3.idx < 0) continue;

          const picked = [
            uniqueRows[i0].pair,
            uniqueRows[m1.idx].pair,
            uniqueRows[m2.idx].pair,
            uniqueRows[m3.idx].pair,
            uniqueRows[i4].pair,
          ] as [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair];

          // Reject if any marker blob is reused across rows
          const usedIds = new Set<string>();
          let duplicate = false;
          for (const row of picked) {
            const lid = `${row.left.cx},${row.left.cy}`;
            const rid = `${row.right.cx},${row.right.cy}`;
            if (usedIds.has(lid) || usedIds.has(rid)) {
              duplicate = true;
              break;
            }
            usedIds.add(lid);
            usedIds.add(rid);
          }
          if (duplicate) continue;

          // Verify spacing asymmetry: gap(1->2) ≈ 0.25 MUST be larger than gap(2->3) ≈ 0.15
          // (This uniquely locks upright 0° vs upside-down 180°!)
          const g12 = (uniqueRows[m2.idx].v - uniqueRows[m1.idx].v) / totalH;
          const g23 = (uniqueRows[m3.idx].v - uniqueRows[m2.idx].v) / totalH;
          if (g12 <= g23 + 0.03) continue;

          // Strict parallelism + left/right column collinearity + left/right bottom gap balance
          if (!isValidLhcLadderGeometry(picked, seedWidth)) continue;

          // Score: lower ratio error + lower angle spread + higher average fillRatio = better!
          const ratioErr = m1.err + m2.err + m3.err;
          const avgFill =
            picked.reduce((s, r) => s + r.left.fillRatio + r.right.fillRatio, 0) / 10;
          const avgArea =
            picked.reduce((s, r) => s + r.left.area + r.right.area, 0) / 10;
          const sizeBonus = Math.min(18, (Math.sqrt(avgArea) / minDim) * 700);
          const score =
            100 - ratioErr * 280 + avgFill * 12 + sizeBonus - Math.abs(boxAspect - 1.11) * 12;

          if (!bestResult || bestResult.matchedCount < 10 || score > bestResult.score) {
            bestResult = { rows: picked, score, matchedCount: 10 };
          }
        }
      }

      // Pass 2: 9/10 anchor recovery (4 locked rows + 1 row with 1 visible marker & 1 interpolated)
      if (!bestResult || bestResult.matchedCount < 10) {
        const m = Math.min(uniqueRows.length, 8);
        for (let missingRow = 0; missingRow < 5; missingRow++) {
          const presentSlots = [0, 1, 2, 3, 4].filter((s) => s !== missingRow);
          const slotSpan = expectedRatios[presentSlots[3]] - expectedRatios[presentSlots[0]];

          for (let a = 0; a <= m - 4; a++) {
            for (let d = a + 3; d < m; d++) {
              const spanV = uniqueRows[d].v - uniqueRows[a].v;
              const estTotalH = spanV / slotSpan;
              const boxAspect = estTotalH / seedWidth;
              if (boxAspect < 0.78 || boxAspect > 1.55) continue;

              const vOrigin = uniqueRows[a].v - expectedRatios[presentSlots[0]] * estTotalH;
              const pickSlot = (slot: number, afterIdx: number, beforeIdx: number) => {
                let bIdx = -1;
                let bErr = 0.085;
                for (let k = afterIdx + 1; k < beforeIdx; k++) {
                  const r = (uniqueRows[k].v - vOrigin) / estTotalH;
                  const err = Math.abs(r - expectedRatios[slot]);
                  if (err < bErr) {
                    bErr = err;
                    bIdx = k;
                  }
                }
                return { idx: bIdx, err: bErr };
              };

              const s1 = pickSlot(presentSlots[1], a, d - 1);
              if (s1.idx < 0) continue;
              const s2 = pickSlot(presentSlots[2], s1.idx, d);
              if (s2.idx < 0) continue;

              const lockedIdx = [a, s1.idx, s2.idx, d];
              const lockedPairs = lockedIdx.map((idx) => uniqueRows[idx].pair);
              const usedIds = new Set<string>();
              let dup = false;
              for (const row of lockedPairs) {
                const lid = `${row.left.cx},${row.left.cy}`;
                const rid = `${row.right.cx},${row.right.cy}`;
                if (usedIds.has(lid) || usedIds.has(rid)) {
                  dup = true;
                  break;
                }
                usedIds.add(lid);
                usedIds.add(rid);
              }
              if (dup) continue;

              // Linear fit of left and right columns vs normalized ratio t in [0..1]
              const fitEndpoint = (
                getter: (p: AnchorPair) => Point2D,
                targetT: number
              ): Point2D => {
                let sumT = 0;
                let sumTT = 0;
                let sumX = 0;
                let sumY = 0;
                let sumTX = 0;
                let sumTY = 0;
                for (let k = 0; k < 4; k++) {
                  const t = expectedRatios[presentSlots[k]];
                  const pt = getter(lockedPairs[k]);
                  sumT += t;
                  sumTT += t * t;
                  sumX += pt.x;
                  sumY += pt.y;
                  sumTX += t * pt.x;
                  sumTY += t * pt.y;
                }
                const denom = 4 * sumTT - sumT * sumT;
                if (Math.abs(denom) < 1e-6) return getter(lockedPairs[0]);
                const mx = (4 * sumTX - sumT * sumX) / denom;
                const bx = (sumX - mx * sumT) / 4;
                const my = (4 * sumTY - sumT * sumY) / denom;
                const by = (sumY - my * sumT) / 4;
                return { x: mx * targetT + bx, y: my * targetT + by };
              };

              const targetT = expectedRatios[missingRow];
              const predL = fitEndpoint((p) => ({ x: p.left.cx, y: p.left.cy }), targetT);
              const predR = fitEndpoint((p) => ({ x: p.right.cx, y: p.right.cy }), targetT);
              const searchTol = Math.max(26, seedWidth * 0.11);

              const unusedPool = pool.filter((b) => !usedIds.has(`${b.cx},${b.cy}`));
              const foundL = pickClosestBlob(unusedPool, predL.x, predL.y, searchTol);
              const foundR = pickClosestBlob(unusedPool, predR.x, predR.y, searchTol);
              if (!foundL && !foundR) continue;

              const synthBlob = (pt: Point2D, ref: DarkBlob): DarkBlob => ({
                cx: pt.x,
                cy: pt.y,
                minX: pt.x - ref.width / 2,
                maxX: pt.x + ref.width / 2,
                minY: pt.y - ref.height / 2,
                maxY: pt.y + ref.height / 2,
                width: ref.width,
                height: ref.height,
                area: ref.area,
                fillRatio: ref.fillRatio,
              });

              const rowVecX = predR.x - predL.x;
              const rowVecY = predR.y - predL.y;
              let recoveredLeft: DarkBlob;
              let recoveredRight: DarkBlob;
              if (foundL && foundR && foundL !== foundR) {
                recoveredLeft = foundL;
                recoveredRight = foundR;
              } else if (foundL) {
                recoveredLeft = foundL;
                recoveredRight = synthBlob(
                  { x: foundL.cx + rowVecX, y: foundL.cy + rowVecY },
                  foundL
                );
              } else {
                recoveredRight = foundR!;
                recoveredLeft = synthBlob(
                  { x: foundR!.cx - rowVecX, y: foundR!.cy - rowVecY },
                  foundR!
                );
              }

              const recoveredPair: AnchorPair = {
                left: recoveredLeft,
                right: recoveredRight,
                width: Math.hypot(
                  recoveredRight.cx - recoveredLeft.cx,
                  recoveredRight.cy - recoveredLeft.cy
                ),
                angle: Math.atan2(
                  recoveredRight.cy - recoveredLeft.cy,
                  recoveredRight.cx - recoveredLeft.cx
                ),
                midX: (recoveredLeft.cx + recoveredRight.cx) * 0.5,
                midY: (recoveredLeft.cy + recoveredRight.cy) * 0.5,
              };

              const fullRows: AnchorPair[] = new Array(5);
              for (let k = 0; k < 4; k++) {
                fullRows[presentSlots[k]] = lockedPairs[k];
              }
              fullRows[missingRow] = recoveredPair;

              // Verify upright orientation asymmetry: gap(1->2) > gap(2->3)
              const v1 = fullRows[1].midX * vx + fullRows[1].midY * vy;
              const v2 = fullRows[2].midX * vx + fullRows[2].midY * vy;
              const v3 = fullRows[3].midX * vx + fullRows[3].midY * vy;
              if ((v2 - v1) / estTotalH <= (v3 - v2) / estTotalH + 0.03) continue;

              // Strict parallelism + collinearity guard rejects twisted 9/10 recoveries (e.g. paper_25)
              if (
                !isValidLhcLadderGeometry(
                  fullRows as [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair],
                  seedWidth
                )
              ) {
                continue;
              }

              const matchedCount = foundL && foundR && foundL !== foundR ? 10 : 9;
              const ratioErr = s1.err + s2.err;
              const avgFill =
                lockedPairs.reduce((s, r) => s + r.left.fillRatio + r.right.fillRatio, 0) / 8;
              const score =
                88 - ratioErr * 280 + avgFill * 12 - Math.abs(boxAspect - 1.11) * 12;

              if (
                !bestResult ||
                matchedCount > bestResult.matchedCount ||
                (matchedCount === bestResult.matchedCount && score > bestResult.score)
              ) {
                bestResult = {
                  rows: fullRows as [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair],
                  score,
                  matchedCount,
                };
              }
            }
          }
        }
      }
    }
  }

  return bestResult;
}

function matchLhcAnchorLadder(
  blobs: DarkBlob[],
  imgW: number,
  imgH: number
): {
  rows: [AnchorPair, AnchorPair, AnchorPair, AnchorPair, AnchorPair];
  score: number;
  matchedCount: number;
} | null {
  const minDim = Math.min(imgW, imgH);
  const maxDim = Math.max(imgW, imgH);

  // Try strict fiducial-sized blobs first so filled pencil bubbles never interfere
  const strongBlobs = blobs.filter(
    (b) => Math.min(b.width, b.height) >= minDim * 0.017 && b.fillRatio >= 0.70
  );
  if (strongBlobs.length >= 9) {
    const strictMatch = matchLhcAnchorLadderInPool(strongBlobs, minDim, maxDim);
    if (strictMatch) return strictMatch;
  }

  // Fallback to slightly more permissive marker pool (e.g. rotated/foreshortened markers with lower fill)
  const mediumBlobs = blobs.filter(
    (b) => Math.min(b.width, b.height) >= minDim * 0.016 && b.fillRatio >= 0.60
  );
  if (mediumBlobs.length >= 9) {
    const medMatch = matchLhcAnchorLadderInPool(mediumBlobs, minDim, maxDim);
    if (medMatch) return medMatch;
  }

  return matchLhcAnchorLadderInPool(blobs, minDim, maxDim);
}

/**
 * Detects sheet fiducial anchors for either the multi-anchor THPT Lê Hoàng Chiếu sheet
 * or standard 4-corner sheets using geometric matching (never hardcoded image percentages).
 */
export function detectSheetFiducials(
  img: GrayImage,
  template: SheetTemplate
): DetectedFiducials {
  const blobs = findBlackSquareMarkers(img);
  const W = img.width;
  const H = img.height;
  const diag = Math.hypot(W, H);

  if (template.fiducialMode === 'lhc_multi_anchor') {
    const matched = matchLhcAnchorLadder(blobs, W, H);
    if (matched) {
      const [r0, r1, r2, r3, r4] = matched.rows;
      return {
        corners: [
          { x: r1.left.cx, y: r1.left.cy },
          { x: r1.right.cx, y: r1.right.cy },
          { x: r4.right.cx, y: r4.right.cy },
          { x: r4.left.cx, y: r4.left.cy },
        ],
        upperLeft: { x: r0.left.cx, y: r0.left.cy },
        upperRight: { x: r0.right.cx, y: r0.right.cy },
        p2Left: { x: r2.left.cx, y: r2.left.cy },
        p2Right: { x: r2.right.cx, y: r2.right.cy },
        p3TopLeft: { x: r3.left.cx, y: r3.left.cy },
        p3TopRight: { x: r3.right.cx, y: r3.right.cy },
        matchedAnchors: [
          { x: r0.left.cx, y: r0.left.cy },
          { x: r0.right.cx, y: r0.right.cy },
          { x: r1.left.cx, y: r1.left.cy },
          { x: r1.right.cx, y: r1.right.cy },
          { x: r2.left.cx, y: r2.left.cy },
          { x: r2.right.cx, y: r2.right.cy },
          { x: r3.left.cx, y: r3.left.cy },
          { x: r3.right.cx, y: r3.right.cy },
          { x: r4.left.cx, y: r4.left.cy },
          { x: r4.right.cx, y: r4.right.cy },
        ],
        isLocked: true,
        confidence: matched.matchedCount / 10,
      };
    }

    return {
      corners: [
        { x: W * 0.07, y: H * 0.29 },
        { x: W * 0.86, y: H * 0.29 },
        { x: W * 0.90, y: H * 0.91 },
        { x: W * 0.07, y: H * 0.91 },
      ],
      isLocked: false,
      lockMessage:
        'Chưa khóa đủ 10 mốc ô vuông định vị trên phiếu THPT Lê Hoàng Chiếu. Vui lòng chụp đủ toàn bộ tờ phiếu, rõ nét và đủ sáng.',
      confidence: Math.min(0.4, blobs.length / 25),
    };
  }

  // Standard 4-corner fiducial detection
  const minFiducialSide = Math.min(W, H) * 0.019;
  const largeBlobs = blobs.filter(
    (b) => Math.min(b.width, b.height) >= minFiducialSide && b.fillRatio >= 0.72
  );
  const candidateBlobs = largeBlobs.length >= 4 ? largeBlobs : blobs;

  const tlBlob = pickClosestBlob(candidateBlobs, W * 0.08, H * 0.08, diag * 0.28);
  const trBlob = pickClosestBlob(candidateBlobs, W * 0.92, H * 0.08, diag * 0.28);
  const brBlob = pickClosestBlob(candidateBlobs, W * 0.92, H * 0.92, diag * 0.28);
  const blBlob = pickClosestBlob(candidateBlobs, W * 0.08, H * 0.92, diag * 0.28);

  const found = [tlBlob, trBlob, brBlob, blBlob].filter(Boolean).length;
  const uniqueIds = new Set(
    [tlBlob, trBlob, brBlob, blBlob].filter(Boolean).map((b) => `${b!.cx},${b!.cy}`)
  );
  const isLocked = found === 4 && uniqueIds.size === 4;

  return {
    corners: [
      tlBlob ? { x: tlBlob.cx, y: tlBlob.cy } : { x: W * 0.07, y: H * 0.07 },
      trBlob ? { x: trBlob.cx, y: trBlob.cy } : { x: W * 0.93, y: H * 0.07 },
      brBlob ? { x: brBlob.cx, y: brBlob.cy } : { x: W * 0.93, y: H * 0.93 },
      blBlob ? { x: blBlob.cx, y: blBlob.cy } : { x: W * 0.07, y: H * 0.93 },
    ],
    matchedAnchors: isLocked
      ? [
          { x: tlBlob!.cx, y: tlBlob!.cy },
          { x: trBlob!.cx, y: trBlob!.cy },
          { x: brBlob!.cx, y: brBlob!.cy },
          { x: blBlob!.cx, y: blBlob!.cy },
        ]
      : undefined,
    isLocked,
    lockMessage: isLocked
      ? undefined
      : `Chỉ tìm thấy ${uniqueIds.size}/4 ô vuông định vị góc. Vui lòng đưa đủ 4 góc phiếu vào khung.`,
    confidence: uniqueIds.size / 4,
  };
}

/**
 * Tight center-only luminance sampler (0.48 * r square).
 * Used for Part III & SBD so the printed dark outline rim of empty circles
 * (at radius 1.0 * r) can NEVER contaminate the score under slight page curl.
 */
function sampleBubbleCenterDarkness(img: GrayImage, cx: number, cy: number, r: number): number {
  const innerR = Math.max(2, Math.round(r * 0.48));
  return rectMean(img, cx - innerR, cy - innerR, cx + innerR, cy + innerR);
}

/**
 * Fast inner-bubble luminance sampler: evaluates a tight inner square (0.48 * r)
 * across a small 5-point cross (0.14 * r -> total reach 0.62 * r << 1.0 * r) and
 * returns the darkest core mean luminance. Never touches printed circle rims or borders.
 */
function sampleBubbleInnerDarkness(img: GrayImage, cx: number, cy: number, r: number): number {
  const innerR = Math.max(2, Math.round(r * 0.48));
  const d = Math.max(1, Math.round(r * 0.14));
  let minMean = rectMean(img, cx - innerR, cy - innerR, cx + innerR, cy + innerR);
  const m1 = rectMean(img, cx + d - innerR, cy - innerR, cx + d + innerR, cy + innerR);
  if (m1 < minMean) minMean = m1;
  const m2 = rectMean(img, cx - d - innerR, cy - innerR, cx - d + innerR, cy + innerR);
  if (m2 < minMean) minMean = m2;
  const m3 = rectMean(img, cx - innerR, cy + d - innerR, cx + innerR, cy + d + innerR);
  if (m3 < minMean) minMean = m3;
  const m4 = rectMean(img, cx - innerR, cy - d - innerR, cx + innerR, cy - d + innerR);
  if (m4 < minMean) minMean = m4;
  return minMean;
}

function scoreColumnDetrended(innerMeans: number[]): number[] {
  const n = innerMeans.length;
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const neighbors: number[] = [];
    for (const off of [-2, -1, 1, 2]) {
      const j = i + off;
      if (j >= 0 && j < n) neighbors.push(innerMeans[j]);
    }
    if (neighbors.length <= 2) {
      for (const off of [-3, 3]) {
        const j = i + off;
        if (j >= 0 && j < n) neighbors.push(innerMeans[j]);
      }
    }
    neighbors.sort((a, b) => b - a);
    let localBg = neighbors.length >= 2 ? neighbors[1] : neighbors[0] ?? innerMeans[i];

    // Guard edge rows (row 0 / row n-1) against monotonic shadow gradients:
    // e.g. empty r9=152 -> r10=131 -> r11=119 must NOT spike r11 to 0.22.
    if (i === n - 1 && n >= 3) {
      const adj = innerMeans[n - 2];
      const prev2 = innerMeans[n - 3];
      if (adj < prev2 - 4 && adj > localBg * 0.75) {
        const linearPred = Math.max(80, adj - (prev2 - adj) * 0.5);
        localBg = Math.min(localBg, linearPred);
      }
    } else if (i === 0 && n >= 3) {
      const adj = innerMeans[1];
      const next2 = innerMeans[2];
      if (adj < next2 - 4 && adj > localBg * 0.75) {
        const linearPred = Math.max(80, adj - (next2 - adj) * 0.5);
        localBg = Math.min(localBg, linearPred);
      }
    }

    out[i] = Math.max(0, (localBg - innerMeans[i]) / Math.max(localBg, 80));
  }
  return out;
}

/**
 * Normalizes a group of inner bubble luminances against that same group's empty-bubble
 * baseline (average of top 2 brightest for <=4 options; 75th percentile for larger groups).
 * 100% immune to nearby vertical table borders and printed numbers.
 */
function scoreBubbleGroupRelative(innerMeans: number[]): number[] {
  if (innerMeans.length === 0) return [];
  const sorted = [...innerMeans].sort((a, b) => a - b);
  let bgMean: number;
  if (sorted.length <= 4) {
    bgMean =
      sorted.length >= 2
        ? (sorted[sorted.length - 1] + sorted[sorted.length - 2]) * 0.5
        : sorted[sorted.length - 1];
  } else {
    bgMean = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))];
  }
  const denom = Math.max(bgMean, 80);
  return innerMeans.map((m) => Math.max(0, (bgMean - m) / denom));
}

/**
 * Measures how darkly filled a circular bubble is at pixel (cx, cy) with pixel radius r.
 * Single-point fast lookup (used for coarse SBD alignment).
 */
function sampleBubbleFillScoreOnce(img: GrayImage, cx: number, cy: number, r: number): number {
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
 * Public 5-point cross micro-peak bubble fill scorer (retained for external diagnostics).
 */
export function sampleBubbleFillScore(img: GrayImage, cx: number, cy: number, r: number): number {
  const d = Math.max(1, Math.round(r * 0.28));
  let best = sampleBubbleFillScoreOnce(img, cx, cy, r);
  const s1 = sampleBubbleFillScoreOnce(img, cx + d, cy, r);
  if (s1 > best) best = s1;
  const s2 = sampleBubbleFillScoreOnce(img, cx - d, cy, r);
  if (s2 > best) best = s2;
  const s3 = sampleBubbleFillScoreOnce(img, cx, cy + d, r);
  if (s3 > best) best = s3;
  const s4 = sampleBubbleFillScoreOnce(img, cx, cy - d, r);
  if (s4 > best) best = s4;
  return best;
}

export interface LiveCornerState {
  locked: boolean;
  /** Normalized center position inside the corner detection zone [0..1, 0..1] */
  rx?: number;
  ry?: number;
}

export interface LiveCornerDetectionResult {
  tl: LiveCornerState;
  tr: LiveCornerState;
  bl: LiveCornerState;
  br: LiveCornerState;
  lockedCount: number;
  allLocked: boolean;
}

/**
 * Fast real-time 4-corner fiducial marker detector for the live camera viewfinder HUD.
 * Runs on a downscaled preview JPEG (~560px wide) to light up each corner target box
 * Red -> Green with a snapped inner square just like UnT.
 */
export function detectLiveCornerBoxes(jpegBytes: Uint8Array): LiveCornerDetectionResult {
  const img = decodeJpegToGray(jpegBytes);
  const blobs = findBlackSquareMarkers(img);
  const W = img.width;
  const H = img.height;
  const minDim = Math.min(W, H);
  const minSide = minDim * 0.013;
  const maxSide = minDim * 0.09;
  const candidates = blobs.filter((b) => {
    const sMin = Math.min(b.width, b.height);
    const sMax = Math.max(b.width, b.height);
    if (sMin < minSide || sMax > maxSide || b.fillRatio < 0.55) return false;
    // Require bright paper margin around the fiducial square to reject dark desk corners
    const pad = Math.max(6, Math.round(sMax * 1.4));
    const surroundMean = rectMean(img, b.cx - pad, b.cy - pad, b.cx + pad, b.cy + pad);
    return surroundMean >= 85;
  });

  const zoneW = W * 0.30;
  const zoneH = H * 0.30;

  const findInZone = (xMin: number, xMax: number, yMin: number, yMax: number): LiveCornerState => {
    let best: DarkBlob | null = null;
    let bestScore = -1;
    for (const b of candidates) {
      if (b.cx < xMin || b.cx > xMax || b.cy < yMin || b.cy > yMax) continue;
      // Prefer large, solid square markers
      const score = b.area * b.fillRatio;
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (!best) return { locked: false };
    return {
      locked: true,
      rx: Math.max(0.08, Math.min(0.92, (best.cx - xMin) / (xMax - xMin))),
      ry: Math.max(0.08, Math.min(0.92, (best.cy - yMin) / (yMax - yMin))),
    };
  };

  const tl = findInZone(0, zoneW, 0, zoneH);
  const tr = findInZone(W - zoneW, W, 0, zoneH);
  const bl = findInZone(0, zoneW, H - zoneH, H);
  const br = findInZone(W - zoneW, W, H - zoneH, H);
  const lockedCount =
    (tl.locked ? 1 : 0) + (tr.locked ? 1 : 0) + (bl.locked ? 1 : 0) + (br.locked ? 1 : 0);

  return {
    tl,
    tr,
    bl,
    br,
    lockedCount,
    allLocked: lockedCount === 4,
  };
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
  const gap = best - median;

  const isPrimaryFill = best >= absThreshold && gap >= gapThreshold;
  const isHighContrastLightFill =
    best >= absThreshold * 0.75 &&
    gap >= gapThreshold * 1.45 &&
    best >= Math.max(0.04, median) * 2.3;

  if (!isPrimaryFill && !isHighContrastLightFill) {
    return { index: -1, isMultiple: false, bestScore: best };
  }

  // Check if a second bubble is also genuinely filled (strict guard prevents false MULTI)
  if (
    second >= absThreshold * 1.15 &&
    second - median >= gapThreshold * 1.25 &&
    second >= best * 0.72
  ) {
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
  if (!fiducials.isLocked) {
    throw new Error(
      fiducials.lockMessage ||
        'Không thể khóa các ô vuông định vị trên phiếu. Vui lòng chụp rõ toàn bộ tờ phiếu.'
    );
  }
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

    // Fast coarse-to-fine unsupervised SBD alignment using inner-bubble detrended contrast
    // Strictly bounded so col 5 never drifts right onto the vertical SBD barcode.
    let bestDu = 0;
    let bestDv = 0;
    let bestStepScale = 1;
    let bestAlignScore = -1;
    const coarseDu = useUpperSpace ? [-0.018, -0.012, -0.006, 0, 0.006, 0.012] : [0];
    const coarseDv = useUpperSpace ? [-0.014, -0.007, 0, 0.007, 0.014] : [0];
    const stepScales = useUpperSpace ? [1.0, 1.08] : [1.0];
    const prSbd = grid.radius * approxSheetWidth;
    const alignInnerR = Math.max(2, Math.round(prSbd * 0.55));

    const evalSbdShift = (du: number, dv: number, stepScale: number): number => {
      const effStepX = grid.stepX * stepScale;
      // Hard guard: last SBD column must stay left of the vertical barcode (~u = 0.965)
      if (useUpperSpace && grid.originX + du + (grid.digits - 1) * effStepX > 0.958) {
        return -1;
      }
      let totalContrast = 0;
      for (let col = 0; col < grid.digits; col++) {
        const innerMeans: number[] = [];
        for (let digit = 0; digit < 10; digit++) {
          const pt = applyHomography(
            H,
            grid.originX + du + col * effStepX,
            grid.originY + dv + digit * grid.stepY
          );
          innerMeans.push(
            rectMean(
              img,
              pt.x - alignInnerR,
              pt.y - alignInnerR,
              pt.x + alignInnerR,
              pt.y + alignInnerR
            )
          );
        }
        const sc = scoreColumnDetrended(innerMeans);
        let maxS = 0;
        for (let k = 0; k < sc.length; k++) {
          if (sc[k] > maxS) maxS = sc[k];
        }
        totalContrast += Math.min(0.32, maxS);
      }
      return totalContrast;
    };

    for (const stepScale of stepScales) {
      for (const du of coarseDu) {
        for (const dv of coarseDv) {
          const totalContrast = evalSbdShift(du, dv, stepScale);
          if (totalContrast > bestAlignScore) {
            bestAlignScore = totalContrast;
            bestDu = du;
            bestDv = dv;
            bestStepScale = stepScale;
          }
        }
      }
    }

    // Refine ±0.003 around coarse optimum
    if (useUpperSpace) {
      const baseDu = bestDu;
      const baseDv = bestDv;
      for (const ddu of [-0.003, 0, 0.003]) {
        for (const ddv of [-0.004, 0, 0.004]) {
          if (ddu === 0 && ddv === 0) continue;
          const totalContrast = evalSbdShift(baseDu + ddu, baseDv + ddv, bestStepScale);
          if (totalContrast > bestAlignScore) {
            bestAlignScore = totalContrast;
            bestDu = baseDu + ddu;
            bestDv = baseDv + ddv;
          }
        }
      }
    }

    const finalStepX = grid.stepX * bestStepScale;
    for (let col = 0; col < grid.digits; col++) {
      const innerMeans: number[] = [];
      const pts: Point2D[] = [];
      for (let digit = 0; digit < 10; digit++) {
        const u = grid.originX + bestDu + col * finalStepX;
        const v = grid.originY + bestDv + digit * grid.stepY;
        const pt = applyHomography(H, u, v);
        pts.push(pt);
        innerMeans.push(sampleBubbleCenterDarkness(img, pt.x, pt.y, prSbd));
      }
      const scores = scoreColumnDetrended(innerMeans);
      const cls = classifyBubbleGroup(scores, 0.145, 0.072);
      if (cls.index >= 0) {
        sbd += String(cls.index);
        bubbleCenters.sbd.push({
          x: pts[cls.index].x / img.width,
          y: pts[cls.index].y / img.height,
          r: prSbd / img.width,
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
      const innerMeans: number[] = [];
      for (let digit = 0; digit < 10; digit++) {
        const u = grid.originX + col * grid.stepX;
        const v = grid.originY + digit * grid.stepY;
        const pt = applyHomography(mainH, u, v);
        innerMeans.push(sampleBubbleInnerDarkness(img, pt.x, pt.y, grid.radius * approxSheetWidth));
      }
      const scores = scoreColumnDetrended(innerMeans);
      const cls = classifyBubbleGroup(scores, 0.18, 0.09);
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
        const innerMeans: number[] = [];
        for (let c = 0; c < block.options.length; c++) {
          const u = block.originX + c * block.stepX;
          const v = block.originY + r * block.stepY;
          const pt = applyHomography(H, u, v);
          const pr = block.radius * approxSheetWidth;
          innerMeans.push(sampleBubbleInnerDarkness(img, pt.x, pt.y, pr));
          bubbleCenters.part1[`${qNum}_${block.options[c]}`] = {
            x: pt.x / img.width,
            y: pt.y / img.height,
            r: pr / img.width,
          };
        }
        const scores = scoreBubbleGroupRelative(innerMeans);
        const cls = classifyBubbleGroup(scores, 0.17, 0.085);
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
      const pairMeans: { sub: 'a' | 'b' | 'c' | 'd'; meanT: number; meanF: number }[] = [];
      const allMeans: number[] = [];

      for (let r = 0; r < q.subItems.length; r++) {
        const sub = q.subItems[r];
        const v = q.originY + r * q.stepY;

        const ptT = applyHomography(H, q.originX, v);
        const ptF = applyHomography(H, q.originX + q.stepX, v);
        const pr = q.radius * approxSheetWidth;

        const meanT = sampleBubbleInnerDarkness(img, ptT.x, ptT.y, pr);
        const meanF = sampleBubbleInnerDarkness(img, ptF.x, ptF.y, pr);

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

        pairMeans.push({ sub, meanT, meanF });
        allMeans.push(meanT, meanF);
      }

      // Compute empty-bubble baseline across all 8 bubbles of this question (at least 4 are empty)
      allMeans.sort((a, b) => a - b);
      const qBgMean =
        allMeans[Math.min(allMeans.length - 1, Math.floor(allMeans.length * 0.75))];
      const denom = Math.max(qBgMean, 80);

      for (const { sub, meanT, meanF } of pairMeans) {
        const scoreT = Math.max(0, (qBgMean - meanT) / denom);
        const scoreF = Math.max(0, (qBgMean - meanF) / denom);

        const thr = 0.18;
        if (scoreT >= 0.26 && scoreF >= 0.26 && Math.abs(scoreT - scoreF) < 0.08) {
          ans[sub] = ''; // both marked -> invalid
        } else if (scoreT >= thr && scoreT > scoreF + 0.06) {
          ans[sub] = 'T';
        } else if (scoreF >= thr && scoreF > scoreT + 0.06) {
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

    // Rigid global micro-alignment (du, dv) across all Part III questions jointly
    // Absorbs paper curl & perspective drift without ever shifting individual columns onto wrong rows.
    let bestP3Du = 0;
    let bestP3Dv = 0;
    if (useSectionH && template.part3.questions.length > 0) {
      let bestP3Score = -1;
      const p3DuRange = [-0.006, -0.003, 0, 0.003, 0.006];
      const p3DvRange = [-0.016, -0.008, 0, 0.008, 0.016];
      for (const du of p3DuRange) {
        for (const dv of p3DvRange) {
          let shiftScore = 0;
          for (const q of template.part3.questions) {
            const pr = q.radius * approxSheetWidth;
            for (let col = 0; col < 4; col++) {
              const rowIdxs: number[] = [];
              if (q.minusCols.includes(col)) rowIdxs.push(0);
              if (q.commaCols.includes(col)) rowIdxs.push(1);
              if (q.digitCols.includes(col)) {
                for (let d = 0; d < 10; d++) rowIdxs.push(d + 2);
              }
              const innerMeans: number[] = [];
              for (const rowIdx of rowIdxs) {
                const pt = applyHomography(
                  H,
                  q.originX + du + col * q.stepX,
                  q.originY + dv + rowIdx * q.stepY
                );
                innerMeans.push(sampleBubbleCenterDarkness(img, pt.x, pt.y, pr));
              }
              const sc = scoreColumnDetrended(innerMeans);
              let maxS = 0;
              for (let k = 0; k < sc.length; k++) {
                if (sc[k] > maxS) maxS = sc[k];
              }
              if (maxS >= 0.14) {
                shiftScore += Math.min(0.45, maxS);
              }
            }
          }
          if (shiftScore > bestP3Score) {
            bestP3Score = shiftScore;
            bestP3Du = du;
            bestP3Dv = dv;
          }
        }
      }
    }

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

        const innerMeans: number[] = [];
        const pts: Point2D[] = [];
        const pr = q.radius * approxSheetWidth;

        for (const cand of rowCandidates) {
          const u = q.originX + bestP3Du + col * q.stepX;
          const v = q.originY + bestP3Dv + cand.rowIdx * q.stepY;
          const pt = applyHomography(H, u, v);
          pts.push(pt);
          innerMeans.push(sampleBubbleCenterDarkness(img, pt.x, pt.y, pr));
        }

        const scores = scoreColumnDetrended(innerMeans);
        const cls = classifyBubbleGroup(scores, 0.20, 0.11);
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

/**
 * Extracts a structured AnswerKey from a filled master answer sheet photo
 * so teachers can scan a key sheet to auto-populate Part I / II / III.
 */
export function extractAnswerKeyFromJpeg(
  jpegBytes: Uint8Array,
  template: SheetTemplate,
  examCode: string
): AnswerKey {
  const { result } = readSheetFromJpeg(jpegBytes, template);
  const resolvedCode = examCode.trim() || result.examCode || '101';

  const part1: Record<number, string> = {};
  if (template.part1.enabled) {
    for (let q = 1; q <= template.part1.totalQuestions; q++) {
      const val = (result.part1[q] || '').trim().toUpperCase();
      if (val && val !== 'MULTI') {
        part1[q] = val;
      }
    }
  }

  const part2: Record<number, Record<'a' | 'b' | 'c' | 'd', TrueFalseValue>> = {};
  if (template.part2.enabled) {
    for (let q = 1; q <= template.part2.totalQuestions; q++) {
      const ans = result.part2[q];
      if (ans && (ans.a || ans.b || ans.c || ans.d)) {
        part2[q] = {
          a: ans.a || '',
          b: ans.b || '',
          c: ans.c || '',
          d: ans.d || '',
        };
      }
    }
  }

  const part3: Record<number, string> = {};
  if (template.part3.enabled) {
    for (let q = 1; q <= template.part3.totalQuestions; q++) {
      const norm = normalizeShortAnswer(result.part3[q] || '');
      if (norm && norm !== 'MULTI') {
        part3[q] = norm;
      }
    }
  }

  return {
    examCode: resolvedCode,
    part1,
    part2,
    part3,
  };
}

/**
 * Re-computes a GradedPaper's scores and item correctness from its saved
 * part1Details / part2Details / part3Details against the latest Exam answerKeys & scoring.
 * Used for both tap-to-fix manual edits and automatic re-grading when answer keys change.
 */
export function regradePaperFromDetails(paper: GradedPaper, exam: Exam): GradedPaper {
  const cleanCode = (paper.examCode || '').trim().toUpperCase();
  const matchedKey: AnswerKey =
    exam.answerKeys.find((k) => k.examCode.trim().toUpperCase() === cleanCode) ||
    exam.answerKeys[0] || {
      examCode: paper.examCode || '',
      part1: {},
      part2: {},
      part3: {},
    };

  // Part I
  const p1Map = new Map<number, Part1ItemResult>();
  for (const item of paper.part1Details || []) {
    p1Map.set(item.question, item);
  }
  const part1Details: Part1ItemResult[] = [];
  let part1Score = 0;
  let part1CorrectCount = 0;

  for (let q = 1; q <= exam.scoring.part1ActiveCount; q++) {
    const prev = p1Map.get(q);
    const selected = (prev?.selected || '').trim().toUpperCase();
    const correct = (matchedKey.part1[q] || '').trim().toUpperCase();
    const isCorrect = Boolean(correct && selected !== 'MULTI' && selected === correct);
    const points = isCorrect ? exam.scoring.part1PointsPerQuestion : 0;
    if (isCorrect) {
      part1CorrectCount++;
      part1Score += points;
    }
    part1Details.push({ question: q, selected, correct, isCorrect, points });
  }

  // Part II
  const p2Map = new Map<number, Part2ItemResult>();
  for (const item of paper.part2Details || []) {
    p2Map.set(item.question, item);
  }
  const part2Details: Part2ItemResult[] = [];
  let part2Score = 0;
  let part2CorrectSubCount = 0;
  const subKeys: ('a' | 'b' | 'c' | 'd')[] = ['a', 'b', 'c', 'd'];

  for (let q = 1; q <= exam.scoring.part2ActiveCount; q++) {
    const prev = p2Map.get(q);
    const selectedObj: Record<'a' | 'b' | 'c' | 'd', TrueFalseValue> = {
      a: ((prev?.selected?.a || '').trim().toUpperCase() as TrueFalseValue) || '',
      b: ((prev?.selected?.b || '').trim().toUpperCase() as TrueFalseValue) || '',
      c: ((prev?.selected?.c || '').trim().toUpperCase() as TrueFalseValue) || '',
      d: ((prev?.selected?.d || '').trim().toUpperCase() as TrueFalseValue) || '',
    };
    const rawCorrect = matchedKey.part2[q] || { a: '', b: '', c: '', d: '' };
    const correctObj: Record<'a' | 'b' | 'c' | 'd', TrueFalseValue> = {
      a: ((rawCorrect.a || '').trim().toUpperCase() as TrueFalseValue) || '',
      b: ((rawCorrect.b || '').trim().toUpperCase() as TrueFalseValue) || '',
      c: ((rawCorrect.c || '').trim().toUpperCase() as TrueFalseValue) || '',
      d: ((rawCorrect.d || '').trim().toUpperCase() as TrueFalseValue) || '',
    };

    let correctSubs = 0;
    for (const sub of subKeys) {
      if (correctObj[sub] && selectedObj[sub] === correctObj[sub]) {
        correctSubs++;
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

  // Part III
  const p3Map = new Map<number, Part3ItemResult>();
  for (const item of paper.part3Details || []) {
    p3Map.set(item.question, item);
  }
  const part3Details: Part3ItemResult[] = [];
  let part3Score = 0;
  let part3CorrectCount = 0;

  for (let q = 1; q <= exam.scoring.part3ActiveCount; q++) {
    const prev = p3Map.get(q);
    const selected = normalizeShortAnswer(prev?.selected || '');
    const correct = normalizeShortAnswer(matchedKey.part3[q] || '');
    const isCorrect = Boolean(correct && selected !== 'MULTI' && selected === correct);
    const points = isCorrect ? exam.scoring.part3PointsPerQuestion : 0;
    if (isCorrect) {
      part3CorrectCount++;
      part3Score += points;
    }
    part3Details.push({ question: q, selected, correct, isCorrect, points });
  }

  const totalScore = Math.round((part1Score + part2Score + part3Score) * 100) / 100;

  return {
    ...paper,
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
  };
}

/**
 * Returns the clockwise rotation in degrees (0 | 90 | 180 | 270) needed to make a
 * detected sheet upright based on its top edge vector (tl -> tr).
 */
export function getUprightRotationFromFiducials(
  fiducials: DetectedFiducials
): 0 | 90 | 180 | 270 {
  const [tl, tr] = fiducials.corners;
  const angleDeg = Math.atan2(tr.y - tl.y, tr.x - tl.x) * (180 / Math.PI);
  if (angleDeg >= -45 && angleDeg < 45) return 0;
  if (angleDeg >= 45 && angleDeg < 135) return 270;
  if (angleDeg >= -135 && angleDeg < -45) return 90;
  return 180;
}

/**
 * Transforms normalized bubble overlays (x, y, r) and image dimensions (width, height)
 * to match a clockwise Bitmap rotation (`Matrix.postRotate(rotateDeg)`).
 */
export function rotateOverlaysAndDimensions(
  overlays: BubbleOverlayItem[],
  width: number,
  height: number,
  rotateDeg: 0 | 90 | 180 | 270
): { overlays: BubbleOverlayItem[]; width: number; height: number } {
  if (rotateDeg === 0) {
    return { overlays, width, height };
  }
  const aspectSwap = width > 0 && height > 0 ? width / height : 1;
  if (rotateDeg === 90) {
    return {
      width: height,
      height: width,
      overlays: overlays.map((o) => ({
        ...o,
        x: 1 - o.y,
        y: o.x,
        r: o.r * aspectSwap,
      })),
    };
  }
  if (rotateDeg === 180) {
    return {
      width,
      height,
      overlays: overlays.map((o) => ({
        ...o,
        x: 1 - o.x,
        y: 1 - o.y,
      })),
    };
  }
  // 270° clockwise
  return {
    width: height,
    height: width,
    overlays: overlays.map((o) => ({
      ...o,
      x: o.y,
      y: 1 - o.x,
      r: o.r * aspectSwap,
    })),
  };
}
