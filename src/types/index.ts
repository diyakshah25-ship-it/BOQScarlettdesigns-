export type BoqType = 'FUR' | 'STR' | 'FIN' | 'LND' | 'MEP';
export type Basis = 'Count' | 'Area' | 'Length' | 'Volume' | 'Weight';
export type UnitSystem = 'metric' | 'imperial';
export type Stage = 'Tentative' | 'Detailed';
export type ProductStatus = 'approved' | 'draft' | 'pending' | 'obsolete';

export type SpecKey = 'PLY' | 'FOAM' | 'VENEER' | 'POLISH' | 'COATS' | 'TOP';

export interface Product {
  code: string;
  boqType: BoqType;
  group: string;
  item: string;
  drawingSymbol: string;
  typicalRooms: string[];
  basis: Basis;
  cadBlockName: string;
  varMeaning: string;
  template: string;
  slotHints: string[];
  source: string;
  status: ProductStatus;
  referenceImage: string | null;
}

export interface Line {
  id: string;
  code: string | 'UNMAPPED';
  label: string;
  nos: number | null;
  measuredQty: number | null;
  rate: number | null;
  size: string;
  variant: string;
  slotValues: string[];
  descriptionOverride?: string;
  check: string;
}

export interface Room {
  id: string;
  name: string;
  check: string;
  lines: Line[];
}

export interface Floor {
  id: string;
  name: string;
  rooms: Room[];
}

export interface Project {
  id: string;
  name: string;
  client: string;
  preparedBy: string;
  date: string; // ISO
  boqType: BoqType;
  stage: Stage;
  unitSystem: UnitSystem;
  numberOfUnits: number;
  spec: Record<SpecKey, string>;
  specSlotValues: Record<string, string[]>;
  notes: string[];
  floors: Floor[];
  updatedAt: string;
}

export interface BoqTypeInfo {
  code: BoqType;
  name: string;
}

export interface UnitsTable {
  Count: { metric: string; imperial: string };
  Area: { metric: string; imperial: string };
  Length: { metric: string; imperial: string };
  Volume: { metric: string; imperial: string };
  Weight: { metric: string; imperial: string };
}

export interface BrandInfo {
  material: string;
  makes: string;
}

export interface Library {
  version: number;
  boqTypes: BoqTypeInfo[];
  units: UnitsTable;
  projectSpecDefaults: Record<SpecKey, string>;
  projectSpecHints: Record<string, string[]>;
  brands: BrandInfo[];
  products: Product[];
}

export interface Clause {
  id: string;
  part: string;
  text: string;
  hints?: string[];
}

export interface Question {
  q: string;
  options: Record<string, string[] | 'BOUGHT_OUT'>;
}

export interface ClausesData {
  opening: { made: string; boughtOut: string };
  clauses: Clause[];
  questionSets: Record<string, Question[]>;
}
