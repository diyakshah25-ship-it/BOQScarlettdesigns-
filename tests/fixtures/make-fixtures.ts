/**
 * Test drawings for Drawing → BOQ, generated with pdf-lib so no client drawings are committed.
 *
 *  - tagged.pdf    furniture rectangles with code tags (Method A), two room labels and a title block
 *  - layered.pdf   the same shapes without tags, drawn inside optional content groups (Method B)
 *  - untagged.pdf  one chair symbol drawn six times (two rotated 90°, one mirrored) and one different shape (Method C)
 */
import {
  PDFDocument, PDFName, PDFOperator, PDFOperatorNames, PDFString, StandardFonts, rgb, endMarkedContent,
  closePath, concatTransformationMatrix, lineTo, moveTo, popGraphicsState, pushGraphicsState, rectangle, setLineWidth, stroke,
  type PDFPage, type PDFFont,
} from 'pdf-lib';

const A3: [number, number] = [1190, 842];

interface Shape { x: number; y: number; w: number; h: number; tag?: string; layer?: string }

/** Living room on the left, bedroom on the right. */
const SHAPES: Shape[] = [
  { x: 120, y: 470, w: 90, h: 40, tag: 'SE-04', layer: 'FUR-SE-04' },
  { x: 260, y: 470, w: 90, h: 40, tag: 'SE-04', layer: 'FUR-SE-04' },
  { x: 190, y: 360, w: 70, h: 40, tag: 'TB-01', layer: 'FUR-TB-01' },
  { x: 760, y: 480, w: 60, h: 120, tag: 'SU-01', layer: 'MISC' },
  { x: 900, y: 480, w: 60, h: 120, tag: 'SU-01', layer: 'MISC' },
  { x: 820, y: 330, w: 40, h: 40, tag: 'XX-99', layer: 'MISC' },
];

function rectOps(s: Shape): PDFOperator[] {
  // An outline with a smaller inner rectangle touching it, so one piece is made of several paths.
  return [
    setLineWidth(1),
    rectangle(s.x, s.y, s.w, s.h), stroke(),
    rectangle(s.x + 4, s.y + 4, s.w / 2 - 6, s.h - 8), stroke(),
  ];
}

function drawCommon(page: PDFPage, font: PDFFont) {
  const [w] = A3;
  // Walls.
  page.drawRectangle({ x: 60, y: 200, width: 1000, height: 520, borderColor: rgb(0, 0, 0), borderWidth: 3 });
  page.drawLine({ start: { x: 600, y: 200 }, end: { x: 600, y: 720 }, thickness: 3 });
  // Room labels.
  page.drawText('LIVING ROOM', { x: 180, y: 620, size: 14, font });
  page.drawText('BEDROOM 1', { x: 800, y: 640, size: 14, font });
  // A dimension and a note that must not be taken as rooms.
  page.drawText('4500 x 3600', { x: 250, y: 230, size: 8, font });
  page.drawText('All dimensions in mm', { x: 80, y: 180, size: 8, font });
  // Title block, bottom right.
  page.drawRectangle({ x: w - 260, y: 20, width: 240, height: 110, borderColor: rgb(0, 0, 0), borderWidth: 1 });
  page.drawText('SCALE 1:50', { x: w - 240, y: 40, size: 10, font });
  page.drawText('GROUND FLOOR PLAN', { x: w - 240, y: 90, size: 10, font });
}

export async function makeTagged(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage(A3);
  drawCommon(page, font);
  for (const s of SHAPES) {
    page.pushOperators(...rectOps(s));
    page.drawText(s.tag!, { x: s.x + s.w / 2 + 2, y: s.y + s.h / 2 - 3, size: 6, font });
  }
  return doc.save();
}

export async function makeLayered(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage(A3);
  drawCommon(page, font);
  const ctx = doc.context;
  const layers = [...new Set(SHAPES.map((s) => s.layer!))];
  const refs = layers.map((name) => ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of(name) })));
  doc.catalog.set(PDFName.of('OCProperties'), ctx.obj({ OCGs: refs, D: { Order: refs, ON: refs } }));
  const props = ctx.obj({});
  layers.forEach((_, i) => props.set(PDFName.of(`oc${i}`), refs[i]));
  page.node.Resources()!.set(PDFName.of('Properties'), props);
  for (const s of SHAPES) {
    const i = layers.indexOf(s.layer!);
    page.pushOperators(
      // /OC /ocN BDC … EMC
      PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('OC'), PDFName.of(`oc${i}`)]),
      ...rectOps(s),
      endMarkedContent(),
    );
  }
  return doc.save();
}

/** A dining chair: seat, backrest on one side and an arm on the left only, so rotations and mirroring differ. */
function chairOps(): PDFOperator[] {
  return [
    setLineWidth(1.4),
    rectangle(0, 0, 26, 24), stroke(),
    rectangle(0, 24, 26, 6), stroke(),
    rectangle(-5, 0, 5, 20), stroke(),
    moveTo(6, 6), lineTo(20, 6), lineTo(13, 16), closePath(), stroke(),
  ];
}

export const CHAIRS: { x: number; y: number; m: [number, number, number, number] }[] = [
  { x: 150, y: 500, m: [1, 0, 0, 1] },
  { x: 260, y: 500, m: [1, 0, 0, 1] },
  { x: 370, y: 500, m: [1, 0, 0, 1] },
  { x: 160, y: 330, m: [0, 1, -1, 0] }, // rotated 90°
  { x: 300, y: 330, m: [0, 1, -1, 0] }, // rotated 90°
  { x: 420, y: 330, m: [-1, 0, 0, 1] }, // mirrored
];

export async function makeUntagged(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 700]);
  page.drawText('DINING ROOM', { x: 230, y: 600, size: 14, font });
  for (const c of CHAIRS) {
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(c.m[0], c.m[1], c.m[2], c.m[3], c.x, c.y), ...chairOps(), popGraphicsState());
  }
  // A different shape: a round side table.
  page.drawCircle({ x: 300, y: 180, size: 18, borderColor: rgb(0, 0, 0), borderWidth: 1.4 });
  return doc.save();
}
