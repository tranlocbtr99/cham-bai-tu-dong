import { Point2D } from '@/types';

/**
 * 3x3 Projective Homography Matrix stored in row-major order [h0..h8], with h8 = 1.
 * Maps normalized template coordinates (u, v) in [0, 1] x [0, 1] -> image pixel coordinates (x, y).
 */
export type HomographyMatrix = [
  number, number, number,
  number, number, number,
  number, number, number
];

/**
 * Solves an 8x8 linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) {
      M[col][c] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes homography H mapping 4 source points -> 4 destination points:
 * src[i] = (u_i, v_i), dst[i] = (x_i, y_i)
 */
export function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): HomographyMatrix | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = src[i];
    const { x, y } = dst[i];
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const h = solveLinearSystem8(A, b);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Checks whether 4 points [tl, tr, br, bl] form a non-degenerate convex quadrilateral
 * with consistent positive orientation in image coordinates (x right, y down).
 */
function isValidConvexQuad(tl: Point2D, tr: Point2D, br: Point2D, bl: Point2D): boolean {
  const pts = [tl, tr, br, bl];
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (!Number.isFinite(cross) || cross <= 1e-3) {
      return false;
    }
  }
  return true;
}

/**
 * Maps a point (u, v) through homography H.
 */
export function applyHomography(H: HomographyMatrix, u: number, v: number): Point2D {
  const w = H[6] * u + H[7] * v + H[8];
  const invW = Math.abs(w) > 1e-9 ? 1 / w : 1;
  return {
    x: (H[0] * u + H[1] * v + H[2]) * invW,
    y: (H[3] * u + H[4] * v + H[5]) * invW,
  };
}

/**
 * Helper to create a homography from the unit square [(0,0),(1,0),(1,1),(0,1)]
 * to 4 image corners [TL, TR, BR, BL].
 */
export function homographyFromUnitSquare(
  tl: Point2D,
  tr: Point2D,
  br: Point2D,
  bl: Point2D
): HomographyMatrix | null {
  if (!isValidConvexQuad(tl, tr, br, bl)) return null;
  return computeHomography(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    [tl, tr, br, bl]
  );
}
