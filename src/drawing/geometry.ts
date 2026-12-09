import type { BBox } from './types';

export function normBox(b: BBox): BBox {
  return [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
}

export function area(b: BBox): number {
  return Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
}

export function centre(b: BBox): [number, number] {
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
}

export function iou(a: BBox, b: BBox): number {
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const inter = ix * iy;
  const u = area(a) + area(b) - inter;
  return u > 0 ? inter / u : 0;
}

export function pointInBox(x: number, y: number, b: BBox, pad = 0): boolean {
  return x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;
}

export function union(a: BBox, b: BBox): BBox {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/** True when the boxes overlap or touch, allowing a small gap. */
export function touches(a: BBox, b: BBox, gap = 0.5): boolean {
  return a[0] <= b[2] + gap && b[0] <= a[2] + gap && a[1] <= b[3] + gap && b[1] <= a[3] + gap;
}

/** Group boxes whose bounding boxes touch or overlap (transitively). Returns the union box of each group. */
export function groupTouching(boxes: BBox[], gap = 0.5): BBox[] {
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  // Sort by x so only nearby boxes are compared.
  const order = boxes.map((_, i) => i).sort((i, j) => boxes[i][0] - boxes[j][0]);
  for (let a = 0; a < order.length; a++) {
    const i = order[a];
    for (let b = a + 1; b < order.length; b++) {
      const j = order[b];
      if (boxes[j][0] > boxes[i][2] + gap) break;
      if (touches(boxes[i], boxes[j], gap)) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, BBox>();
  boxes.forEach((b, i) => {
    const r = find(i);
    const g = groups.get(r);
    groups.set(r, g ? union(g, b) : b);
  });
  return [...groups.values()];
}

/** Apply a PDF matrix [a b c d e f] to a point. */
export function applyMatrix(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function multiply(m1: number[], m2: number[]): number[] {
  // m1 applied first, then m2 (PDF convention: [m1] x [m2]).
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

export function transformBox(m: number[], b: BBox): BBox {
  const pts = [applyMatrix(m, b[0], b[1]), applyMatrix(m, b[2], b[1]), applyMatrix(m, b[0], b[3]), applyMatrix(m, b[2], b[3])];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
