import type { Product, Project } from '../types';
import { countSpecUnfilled, renderDescription } from './description';
import { countLinesToMeasure, floorTotal, projectTotal } from './quantities';

export interface ProjectStats {
  floorTotals: { name: string; total: number }[];
  projectTotal: number;
  grandTotal: number;
  linesToMeasure: number;
  unfilledFields: number;
  openChecks: number;
  lineCount: number;
}

export function lineUnfilled(project: Project, products: Map<string, Product>, line: Project['floors'][number]['rooms'][number]['lines'][number]): number {
  const product = products.get(line.code);
  if (!product) return 0;
  return renderDescription(product, project, line).unfilledCount;
}

export function projectStats(project: Project, products: Map<string, Product>): ProjectStats {
  let unfilled = countSpecUnfilled(project.spec, project.specSlotValues);
  let openChecks = 0;
  let lineCount = 0;
  for (const f of project.floors) {
    for (const r of f.rooms) {
      if (r.check.trim()) openChecks++;
      for (const l of r.lines) {
        lineCount++;
        if (l.check.trim()) openChecks++;
        unfilled += lineUnfilled(project, products, l);
      }
    }
  }
  const total = projectTotal(project.floors, products);
  return {
    floorTotals: project.floors.map((f) => ({ name: f.name, total: floorTotal(f, products) })),
    projectTotal: total,
    grandTotal: total * project.numberOfUnits,
    linesToMeasure: countLinesToMeasure(project.floors, products),
    unfilledFields: unfilled,
    openChecks,
    lineCount,
  };
}
