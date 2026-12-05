import type { Floor, Line, Product, Project, Room } from '../types';
import { newId } from './ids';

export function newLine(product: Product | null, partial: Partial<Line> = {}): Line {
  return {
    id: newId(),
    code: product?.code ?? 'UNMAPPED',
    label: product?.item ?? '',
    nos: 1,
    measuredQty: null,
    rate: null,
    size: '',
    variant: '',
    slotValues: [],
    check: '',
    ...partial,
  };
}

export function newRoom(name: string): Room {
  return { id: newId(), name, check: '', lines: [] };
}

export function newFloor(name: string): Floor {
  return { id: newId(), name, rooms: [] };
}

export function cloneRoom(room: Room): Room {
  return { ...structuredClone(room), id: newId(), name: `${room.name} (copy)`, lines: room.lines.map((l) => ({ ...structuredClone(l), id: newId() })) };
}

export function moveItem<T>(arr: T[], from: number, to: number): void {
  if (to < 0 || to >= arr.length || from === to) return;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
}

export function findRoom(project: Project, floorId: string, roomId: string): Room | undefined {
  return project.floors.find((f) => f.id === floorId)?.rooms.find((r) => r.id === roomId);
}

export function findLine(project: Project, lineId: string): Line | undefined {
  for (const f of project.floors) for (const r of f.rooms) for (const l of r.lines) if (l.id === lineId) return l;
  return undefined;
}
