import type { BoqType, UnitSystem } from '../types';

/** [x0, y0, x1, y1] in PDF user-space units (points, y upwards), independent of render DPI. */
export type BBox = [number, number, number, number];

export type DetectMethod = 'A' | 'B' | 'C' | 'manual';

/** exact = code tag or library layer; likely / review = symbol match by score; unmatched = not in library. */
export type DetectionStatus = 'exact' | 'likely' | 'review' | 'unmatched';

export interface Detection {
  id: string;
  page: number;
  bbox: BBox;
  /** Library code, or null for a symbol that is not in the library. */
  code: string | null;
  method: DetectMethod;
  score: number;
  status: DetectionStatus;
  roomId: string | null;
  /** The designer moved it to this room by hand: automatic assignment leaves it alone. */
  roomManual?: boolean;
  accepted: boolean;
  /** Set when the designer rejected it, so it is not offered again as unreviewed. */
  rejected?: boolean;
  /** For "Not in library" entries: the text or layer that was found, or the designer's note. */
  label?: string;
  /** The designer chose to ignore this "Not in library" symbol. */
  ignored?: boolean;
  runnerUp?: { code: string; score: number };
  /** Index of the symbol sample that matched (Method C). */
  sampleId?: string;
}

export interface RoomLabel {
  id: string;
  name: string;
  /** Centre of the label, PDF units. */
  x: number;
  y: number;
  confirmed: boolean;
  source: 'text' | 'manual';
}

export interface ColourFilter {
  r: number;
  g: number;
  b: number;
  /** 0–255 per channel distance. */
  tolerance: number;
}

export type DrawingTarget =
  | { kind: 'new'; boqType: BoqType; name: string; client: string; unitSystem: UnitSystem; numberOfUnits: number }
  | { kind: 'existing'; projectId: string; floorId: string };

export interface ScanReport {
  tags: number;
  layers: number;
  layerNames: string[];
  textItems: number;
  hasVector: boolean;
  /** Pages rendered at a lower DPI because they are very large. */
  dpi: number;
}

export interface DrawingSession {
  id: string;
  status: 'in-progress' | 'done';
  createdAt: string;
  updatedAt: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  /** Pages removed on the Upload step; they are not offered for the BOQ. */
  removedPages?: number[];
  target: DrawingTarget | null;
  step: number;
  page: number;
  crop: BBox | null;
  colourFilter: ColourFilter | null;
  rooms: RoomLabel[];
  detections: Detection[];
  threshold: number;
  scan: ScanReport | null;
  /** Page and crop the exact scan and room candidates were made for (see workflow.scanKey). */
  scanKey?: string;
  /** Check notes edited on the Review step, by "ROOM|CODE". */
  rowNotes?: Record<string, string>;
  /** Filled after Generate. */
  projectId?: string;
  floorId?: string;
}

export const STEP_NAMES = ['Upload', 'Page & area', 'Rooms', 'Symbols', 'Review', 'Generate BOQ'] as const;

export const DEFAULT_THRESHOLD = 0.8;
export const LIKELY_SCORE = 0.9;
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
