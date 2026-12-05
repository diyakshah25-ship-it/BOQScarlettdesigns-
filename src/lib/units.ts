import type { Basis, UnitSystem, UnitsTable } from '../types';

export function unitLabel(units: UnitsTable, basis: Basis, unitSystem: UnitSystem): string {
  return units[basis][unitSystem];
}
