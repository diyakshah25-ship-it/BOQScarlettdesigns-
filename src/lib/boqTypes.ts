import type { BoqType } from '../types';

export const TYPE_CHOICES: { code: BoqType; name: string; note: string }[] = [
  { code: 'FUR', name: 'Furniture', note: 'Loose and built-in furniture, joinery' },
  { code: 'STR', name: 'Structure & Civil', note: 'Earthwork, concrete, steel, masonry, plaster' },
  { code: 'FIN', name: 'Civil Finishes', note: 'Flooring, tiles, doors, windows, ceilings' },
  { code: 'LND', name: 'Landscape', note: 'Soil work, planting, hardscape, water features, irrigation' },
  { code: 'MEP', name: 'MEPF', note: 'Placeholder: items to be added' },
];
