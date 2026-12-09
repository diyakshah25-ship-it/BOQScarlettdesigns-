/** In-app help for Drawing → BOQ, worded as specified (section 7 and section 8 of the feature brief). */

export const STEP_HELP: string[][] = [
  [
    'Upload one floor plan as a PDF. Vector PDFs exported from AutoCAD work best. Scanned drawings and photos will not work. Choose whether the BOQ goes into a new project or into a floor of an existing one.',
  ],
  [
    'Pick the page with the floor plan. Draw a box around the plan to leave out the title block, legend and notes. If furniture is drawn in its own colour, pick that colour so walls and dimensions are ignored. The app tells you below whether this drawing carries code tags or library layers. If it does, counting is exact.',
  ],
  [
    'These are the room names found on the drawing. Untick anything that is not a room, fix spellings, and click on the plan to add a missing room. Every symbol is assigned to its nearest room name. You can move symbols between rooms in the next step.',
  ],
  [
    'Green = exact (from a code tag or layer). Blue = likely match. Amber = check this one. Red = not in the library.',
    'To teach a symbol: click "Teach symbol", draw a box tightly around one clean example, and choose its library code. Then click "Find matches". The app only finds symbols that look like ones you have taught. It does not guess. Taught symbols are saved to the library for future drawings.',
    'Click any symbol to accept it, reject it, or change its code or room. Shortcuts: A accept, R reject, N next.',
  ],
  [
    'This is the BOQ before it is created. Only accepted symbols are counted. Items in "Not in library" will not appear in the BOQ until you assign them a library code or add them to the library.',
  ],
  [
    'The BOQ opens in Detailed view. Sizes, numbers and specifications are left blank on purpose: fill them in the BOQ, or fill the project specifications on the Setup screen once. Wardrobes, counters, shelves and pelmets show MEASURE until you enter the measured quantity.',
  ],
];

export const PREPARING_TITLE = 'Preparing drawings for Drawing → BOQ';

/** [bold lead, rest] pairs. */
export const PREPARING_POINTS: [string, string][] = [
  ['Best: tag your blocks.', 'Give each furniture block a visible attribute with its library code (e.g. SE-04) in small text. Every tag is counted exactly.'],
  ['Also exact: one layer per product.', 'Put each furniture block on a layer named with its code (e.g. FUR-SE-04). When plotting to PDF in AutoCAD, turn on "Include layer information" in the PDF options.'],
  ['Without tags or layers:', 'draw furniture in one colour, use the office\'s standard blocks, and teach each symbol once. Taught symbols carry over to every later drawing that uses the same blocks.'],
  ['Room names', 'must be written as text inside each room, not as part of a block or image.'],
  ['Export as vector PDF,', 'one floor per page, at a consistent plot scale. Do not scan or print to image.'],
  ['Draw table-and-chair groups as separate blocks.', 'A dining table with 10 chairs must be 1 table block + 10 chair blocks, or the chairs will not be counted.'],
];

export const NO_VECTOR_MESSAGE = 'This PDF has no vector drawing data. Export it again from AutoCAD as a vector PDF.';

export const TIP_TEXT = "New: upload a floor plan PDF and get a BOQ from your library symbols. Start with 'New BOQ from drawing (PDF)'.";
