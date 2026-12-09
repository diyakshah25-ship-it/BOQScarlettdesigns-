import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getDisplay, type Display } from '../../drawing/runtime';
import { normBox } from '../../drawing/geometry';
import type { BBox } from '../../drawing/types';

export interface PlanCoords {
  /** PDF box → [x, y, w, h] in overlay (canvas pixel) units. */
  rect: (b: BBox) => [number, number, number, number];
  point: (x: number, y: number) => [number, number];
  /** Overlay units per screen pixel, for sizes that should look the same at every zoom. */
  unit: number;
}

/**
 * The rendered plan with an SVG overlay. Clicks and drags are reported in PDF user space.
 * mode 'box': drag draws a box (onBox); a short click is a click (onClick). mode 'click': clicks only.
 */
export function PlanView({ sessionId, page, mode = 'box', onClick, onBox, overlay, cursor, label, height = 'h-full' }: {
  sessionId: string;
  page: number;
  mode?: 'box' | 'click' | 'none';
  onClick?: (x: number, y: number, rgb: [number, number, number]) => void;
  onBox?: (b: BBox) => void;
  overlay?: (c: PlanCoords) => ReactNode;
  cursor?: string;
  label: string;
  height?: string;
}) {
  // Results are tagged with the page they belong to, so a new page shows "Rendering…" without a reset in the effect.
  const key = `${sessionId}|${page}`;
  const [loaded, setLoaded] = useState<{ key: string; display?: Display; error?: string } | null>(null);
  const display = loaded?.key === key ? loaded.display ?? null : null;
  const error = loaded?.key === key ? loaded.error ?? null : null;
  const [zoom, setZoom] = useState<number | null>(null); // screen px per canvas px; null = fit the page
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);

  useEffect(() => {
    let live = true;
    getDisplay(sessionId, page).then(
      (d) => { if (live) setLoaded({ key, display: d }); },
      (e) => { if (live) setLoaded({ key, error: e instanceof Error ? e.message : String(e) }); });
    return () => { live = false; };
  }, [sessionId, page, key]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !display) return;
    const measure = () => setFit(Math.max(0.05, Math.min((el.clientWidth - 4) / display.canvas.width, (el.clientHeight - 4) / display.canvas.height)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [display]);

  if (error) return <div role="alert" className="p-4 text-check">{error}</div>;
  if (!display) return <div className={`flex ${height} items-center justify-center text-slate-500`}>Rendering the plan…</div>;

  const W = display.canvas.width;
  const H = display.canvas.height;
  const z = zoom ?? fit;
  const vp = display.viewport;
  const coords: PlanCoords = {
    rect: (b) => {
      const [x0, y0, x1, y1] = normBox(vp.convertToViewportRectangle(b) as BBox);
      return [x0, y0, x1 - x0, y1 - y0];
    },
    point: (x, y) => vp.convertToViewportPoint(x, y) as [number, number],
    unit: 1 / z,
  };

  function canvasPoint(e: React.PointerEvent): [number, number] {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }
  function toPdf(x: number, y: number): [number, number] {
    return vp.convertToPdfPoint(x, y) as [number, number];
  }
  function pixel(x: number, y: number): [number, number, number] {
    const d = display!.canvas.getContext('2d')!.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    return [d[0], d[1], d[2]];
  }

  return (
    <div className={`flex ${height} min-h-0 flex-col`}>
      <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1 text-xs">
        <span className="mr-auto text-slate-500">{label}</span>
        <button type="button" className="btn btn-sm" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.05, z / 1.4))}>−</button>
        <span className="w-12 text-center tabular-nums">{Math.round(z * 100)}%</span>
        <button type="button" className="btn btn-sm" aria-label="Zoom in" onClick={() => setZoom(Math.min(4, z * 1.4))}>+</button>
        <button type="button" className="btn btn-sm" onClick={() => setZoom(null)}>Fit</button>
      </div>
      <div ref={boxRef} className="min-h-0 flex-1 overflow-auto bg-slate-200 p-0.5">
        <div
          className="relative select-none bg-white shadow"
          style={{ width: W * z, height: H * z, cursor: cursor ?? (mode === 'none' ? 'default' : 'crosshair'), touchAction: 'none' }}
          data-testid="plan"
          onPointerDown={(e) => {
            if (mode === 'none' || e.button !== 0) return;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            const [x, y] = canvasPoint(e);
            setDrag({ x0: x, y0: y, x1: x, y1: y });
          }}
          onPointerMove={(e) => {
            if (!drag) return;
            const [x, y] = canvasPoint(e);
            setDrag({ ...drag, x1: x, y1: y });
          }}
          onPointerUp={(e) => {
            if (!drag) return;
            const [x, y] = canvasPoint(e);
            const d = { ...drag, x1: x, y1: y };
            setDrag(null);
            const small = Math.abs(d.x1 - d.x0) * z < 5 && Math.abs(d.y1 - d.y0) * z < 5;
            if (small || mode === 'click') {
              const [px, py] = toPdf(d.x1, d.y1);
              onClick?.(px, py, pixel(d.x1, d.y1));
            } else {
              const [ax, ay] = toPdf(d.x0, d.y0);
              const [bx, by] = toPdf(d.x1, d.y1);
              onBox?.(normBox([ax, ay, bx, by]));
            }
          }}
        >
          <img src={display.url} alt={label} draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            {overlay?.(coords)}
            {drag && mode === 'box' && (
              <rect x={Math.min(drag.x0, drag.x1)} y={Math.min(drag.y0, drag.y1)} width={Math.abs(drag.x1 - drag.x0)} height={Math.abs(drag.y1 - drag.y0)}
                fill="rgba(31,56,100,0.08)" stroke="#1f3864" strokeDasharray="4 3" strokeWidth={1.5 / z} />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}

/** A crop of the rendered plan around a PDF box (for "Not in library" thumbnails). */
export function PlanThumb({ sessionId, page, bbox, size = 64 }: { sessionId: string; page: number; bbox: BBox; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    getDisplay(sessionId, page).then((d) => {
      const c = ref.current;
      if (!live || !c) return;
      const [x0, y0, x1, y1] = normBox(d.viewport.convertToViewportRectangle(bbox) as BBox);
      const pad = 4;
      const w = x1 - x0 + 2 * pad;
      const h = y1 - y0 + 2 * pad;
      const s = size / Math.max(w, h);
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(d.canvas, x0 - pad, y0 - pad, w, h, 0, 0, c.width, c.height);
    }).catch(() => {});
    return () => { live = false; };
  }, [sessionId, page, bbox, size]);
  return <canvas ref={ref} className="rounded border border-slate-300 bg-white" style={{ maxWidth: size, maxHeight: size }} aria-hidden="true" />;
}
