import type { Basis, Floor, Line, Product, Room } from '../types';

export const MEASURE = 'MEASURE';

/** Resolve a line's quantity: either a number, or the sentinel 'MEASURE' when it still needs to be measured. */
export function lineQty(line: Line, basis: Basis): number | typeof MEASURE {
  if (basis === 'Count') {
    return line.nos ?? 0;
  }
  return line.measuredQty ?? MEASURE;
}

export function isToMeasure(line: Line, basis: Basis): boolean {
  return basis !== 'Count' && line.measuredQty == null;
}

export function lineAmount(line: Line, basis: Basis): number {
  const qty = lineQty(line, basis);
  if (qty === MEASURE || line.rate == null || typeof qty !== 'number') return 0;
  return qty * line.rate;
}

export function roomTotal(room: Room, productsByCode: Map<string, Product>): number {
  return room.lines.reduce((sum, line) => {
    const basis = productsByCode.get(line.code)?.basis ?? 'Count';
    return sum + lineAmount(line, basis);
  }, 0);
}

export function floorTotal(floor: Floor, productsByCode: Map<string, Product>): number {
  return floor.rooms.reduce((sum, room) => sum + roomTotal(room, productsByCode), 0);
}

export function projectTotal(floors: Floor[], productsByCode: Map<string, Product>): number {
  return floors.reduce((sum, floor) => sum + floorTotal(floor, productsByCode), 0);
}

export function grandTotal(floors: Floor[], productsByCode: Map<string, Product>, numberOfUnits: number): number {
  return projectTotal(floors, productsByCode) * numberOfUnits;
}

export function countLinesToMeasure(floors: Floor[], productsByCode: Map<string, Product>): number {
  let count = 0;
  for (const floor of floors) {
    for (const room of floor.rooms) {
      for (const line of room.lines) {
        const basis = productsByCode.get(line.code)?.basis ?? 'Count';
        if (isToMeasure(line, basis)) count++;
      }
    }
  }
  return count;
}
