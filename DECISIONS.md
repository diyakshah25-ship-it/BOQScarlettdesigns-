# Decisions

Where the brief left a choice open, the simplest behaviour that keeps the designer's data safe was chosen. Each one is listed here.

## Stage names

- The two stages are shown as **Cost Estimate** (the brief's "Tentative", layout 7.1) and **BOQ** (the brief's "Detailed", layout 7.2), as the office asked. The stored value in project data and project JSON is still `Tentative` / `Detailed`, so the seed project and earlier exports load unchanged.
- The Cost Estimate sheet title reads `NAME | FURNITURE COST ESTIMATE: FLOOR` (the "(TENTATIVE)" suffix is dropped). The Summary title and its Stage row use the new name.
- Export file names are `<Project> - <Type> Cost Estimate - <date>.xlsx` or `<Project> - <Type> BOQ - <date>.xlsx`.

## Seed data

- **No seed wording was changed.** No obvious typos needed fixing. "Springwel" in the FOAM default is a real mattress brand and was left as is.
- The seed project's rooms use `items` instead of `lines` and have no ids. They are converted on load (ids generated, `null` Nos kept as `null`).

## Library update, December 2026 (seed library version 2)

Sources: *Furniture BOQ* (21.04.2026, Nongkhlaw), *NOK Civil Finishes basic rates* (14.04.2026) and the *Landscape Broad Estimate, Eco Resort Nongkhlaw* (16.04.2026; the with-cost, without-cost and PDF copies hold the same items, so the with-cost workbook was used). 36 products were added (98 → 134). No existing product's wording was changed.

- **New BOQ type LND (Landscape)**, between Civil Finishes and MEPF, with groups Soft landscape (SL), Hard landscape (HL), Water features (WF), Irrigation (IR) and Features (FT). 19 products, wording taken from the estimate's Description column, status approved. Sq.M → Area, Cu.M → Volume, Nos. → Count. Items repeated across the estimate's areas (soil work, shrubbery, irrigation…) are one product each; the areas are listed as typical rooms.
- **Rates are not stored.** The basic-rates sheet and the estimate carry rates, but the library keeps descriptions only, as decided by the office; rates are entered per line.
- **Civil Finishes:** 9 of the 10 basic-rate items already exist (FIN-FL-01, FL-02, SN-01, SN-02 for both the granite pantry platform and the quartzite counter, RF-01, WF-01, WF-02, WT-01). The new one, FIN-FL-05 *Swimming pool flooring & dado (mosaic)*, has only the sheet's name as wording and is a draft. Piccolo was added to the brands list.
- **Furniture:** the 20 items with full descriptions in the BOQ are already in the library (this library was built from the same project), so none were added or changed. Items that appear by name and size only map to existing products where they are clearly the same thing: 2/3 seater sofa → FUR-SE-04, corner table → TB-08, table for 2/4/6 and circular tables → TB-09 (variant = seats), chair(s) → SE-09, breakfast and bar chairs → SE-10, receptionist and admin chairs → SE-07, visitor's chairs → SE-08, admin table → TB-10, pouffe → SE-11, coffee cum bar table → SU-03, wardrobe with luggage rack → SU-01 (its variant), vanity with mirror → SU-04 + MR-01.
- **14 furniture items with no wording** (circular sofa, dressing chair, pool lounger, breakfast table, bar table, reception table, booking table, storage unit, counter, bar back preparation counter, bar counter, combined TV unit / coffee cum bar / study table, pantry platform, spa bed) were added as **drafts** with only the opening "Providing and fixing <Item> of size: {SIZE} as per design." Their source says "wording needed", so the office can supply the specification and approve them.
- **Two chair specifications from Sheet2** were added as drafts for review: FUR-SE-19 *Revolving high back chair (ergonomic)* and FUR-SE-20 *Chair with woven jute back*. Line breaks from the sheet were joined, and plywood thicknesses, foam densities and the leatherette thickness became `[__]` slots with the sheet's values as hints, as in the rest of the library. The sofa-bed "Key Features" note on Sheet2 is a supplier's spec sheet, not BOQ wording, and was not used.
- **Obvious typos fixed in the new wording:**
  - "Garden Soil + Mannure" → "Garden Soil + Manure" (LND-SL-02).
  - "lime +surkhi" → "lime + surkhi" (LND-HL-02).
  - "confirming to ANSI/BIFMA standards" → "conforming to" (FUR-SE-19); also a full stop instead of the comma after "Five Star wooden base" and at the end of item 6.
  - FUR-SE-20: "…density 48kg/m³ Upholstery Fabric as per the approved shade and sample.  and the back…" → "…density [__] kg/m³, Upholstery Fabric as per the approved shade and sample, and the back…".
  - "Tree" and "Trees" are one product, *Trees*. "The Nest (Feature Installation)" became `{VAR} (Feature Installation)` with the variant "e.g. The Nest", so the product is not tied to one project.
- **Existing libraries are upgraded automatically.** When the app opens a stored library older than the seed, it adds the BOQ types, products and brands it is missing (matched by code) and saves it. Nothing already there is changed or removed, so the office's edits and its own products stay. One side effect: a seed product that someone deleted comes back once on upgrade (it can be deleted again).

## Descriptions

- **Unfilled project-spec slots** (for example the `[__]` in the default `VENEER` and `COATS`) are filled only from the project's Setup values, never from a line's `slotValues`. On a line they show as a highlighted, read-only `[__]` that points to Setup. They are counted once in the project's unfilled-field total, not on every line's "fields to fill" counter.
- **"Edit text"** starts the override from the currently generated text, so the designer edits rather than retypes. "Revert to template" deletes the override.
- **UNMAPPED lines** have no template; in the BOQ stage they get a free-text description box (stored as `descriptionOverride`).
- In the Excel export, the bold size is the line's Size text (or `[size]`) found straight after the first "of size: ". If an edited description no longer contains it, the description is written without bold.

## Quantities and lines

- **A new line starts with Nos = 1.** The designer edits it. Lines from CSV import take Nos from the Count.
- For **Count** items the Qty cell shows Nos; an empty Nos counts as 0 and is not "to measure".
- **Lines whose product is missing** from the library (not possible through the UI, but possible after importing an older library) are treated as Count and flagged "Not in library".
- Sr. No. runs continuously through each floor, matching the office BOQs.

## Undo, autosave and storage

- Undo/redo covers every project edit (not only line edits), up to 50 steps per project. Typing in one field within one second is merged into a single undo step, so 20 steps are 20 meaningful edits rather than 20 keystrokes. History is kept for the session only.
- Ctrl+Z / Ctrl+Shift+Z run the app's undo only when focus is not in a text box, so the browser's own text undo still works while typing.
- The last opened project is remembered (in `localStorage`) and reopened after a refresh.
- If IndexedDB is unavailable, the app still loads the seed in memory and shows a red banner saying changes will not be kept and suggesting JSON export.

## Projects

- **Importing a project JSON** keeps its ids so an export/import round-trip is lossless. If a project with the same id already exists, the import gets fresh ids and is added as a copy, so nothing is overwritten.
- **BOQ type is locked** on Setup as soon as the project has any line. To change type, start a new project.
- Switching the unit system asks for confirmation and warns that measured quantities are not converted.

## Library

- **Reset to seed** and **Import library JSON** both keep any product that is still used on a line in some project but is missing from the new library, so no project loses its items.
- A product's **code and BOQ type are locked** once it is used in a project, so existing lines never point to a code that no longer exists.
- **Delete** is only offered for products not used in any project. "Mark obsolete" is always available; obsolete products are hidden from code search and CSV matching but still show (with an "Obsolete" tag) on existing lines. They can be restored.
- The **next code** suggestion is one more than the highest number in the group (not the lowest gap), so a code is never reused.
- Reference images are re-encoded as JPEG (white background) and shrunk until the data URL is at most 300 KB.
- The template preview fills slots with the leading number of each hint (for example "18 mm" → 18, because the template already says "mm"), uses sample size "1200 mm x 600 mm", and takes the variant from the "e.g." part of the variant meaning.

## Wizard

- If an answer is Bought-out, the bought-out opening is used and clauses from the other answers are still added in question order.
- Every question must be answered before moving on (an answer can be an option that adds no clause, such as "No").
- The CAD block name of a wizard product defaults to its code.

## CSV import

- Imported rooms whose name matches an existing room on the target floor (ignoring case) get the new lines appended. Existing lines are never merged with or changed.
- Room names are taken from the CSV as written (trimmed).
- Obsolete products are not matched.
- Files that are not `.csv` are refused with a message pointing to DATAEXTRACTION.

## Excel export

- The date in the file name is the **export date**; the dates inside the sheets are the project date.
- The Cost Estimate floor sheet ends with "GRAND TOTAL" for that floor, as in section 7.1. The Summary sheet holds the project total and the grand total × number of units.
- BOQ-stage reference images are scaled to fit column C (about 5.6 cm wide at width 30) and 7 cm high. That is inside the 28 × 7 cm limit in the brief; an image 28 cm wide would not fit the column.
- The workbook is set to recalculate fully when opened, and every formula also carries its computed value, so totals show correctly even in viewers that do not recalculate.
- Excel files were checked by re-reading them with ExcelJS and openpyxl and by opening and recalculating them in LibreOffice. Microsoft Excel itself was not available to test the "no repair prompt" item; please confirm on a Mac and a Windows machine.

## Running inside the Claude app

- The app is also published as a private Claude artifact. That viewer ignores the browser's own `prompt()` and `confirm()` pop-ups, blocks printing, and blocks plain downloads. So:
  - All questions (add/rename floor, rename room, check notes, every delete confirmation, unit-system change) use the app's own dialogs.
  - New rooms are added with an inline field under the last room, with an empty-state message on a new floor.
  - Excel and JSON downloads go through the viewer's `downloads` capability, which asks the viewer to confirm the file; outside Claude a normal browser download is used.
  - **Print / Save as PDF** explains that printing is blocked in the viewer and suggests Export Excel or opening the app in a normal browser tab.
- Data is still kept in the browser's IndexedDB, per browser and device. In the Claude viewer that storage belongs to the viewer's browser and is not shared with other devices or people, so export project JSON regularly.

## Print / PDF

- Printing renders a separate print-only table in the 7.1 or 7.2 layout (all floors, one per page, then the totals), rather than printing the editor with its inputs.

## Drawing → BOQ (December 2026)

Changes to the original brief (`CODEX_PROMPT.md`), as the feature brief asks:

- **Section 6.5** said "Do not attempt to read PDFs". PDF reading is now in scope, through Drawing → BOQ only. The CSV import is unchanged.
- **Section 12** listed reading PDF/DWG/image drawings as out of scope. PDF is now in scope. DWG files and photos stay out of scope.

Choices made where the feature brief left room:

- **Not in library** lists code-shaped text or layers that are not eligible library codes (no such code, obsolete, or another BOQ type, with the reason) and symbols the designer marks by hand with "Mark not in library". In `tagged.pdf`, `XX-99` is listed there but never counted, which is how "XX-99 is ignored" is met. Taught-symbol matching never reports unknown shapes, as the brief requires.
- A "Not in library" symbol given a code (assigned, or after adding a new product) becomes an accepted detection with status *reviewed*. An amber match the designer accepts also shows as *reviewed* in the status mix (e.g. "3 likely, 1 reviewed").
- The match threshold slider only hides or shows matches: matching keeps everything scoring 0.60 or more, so moving the slider does not need another run. Matches under the threshold are never counted.
- Exact detections (tags, layers) win over symbol matches at the same spot. Of two products claiming one spot, the higher score is kept and the other is recorded as the runner-up.
- On Review, rows are edited through their detections: changing a row's room or code moves or recodes all its symbols, and ✕ rejects them. Nos is always the number of accepted symbols, so it is not typed here (it can be changed in the BOQ afterwards). Check notes can be edited and are written to the lines.
- Generated rooms go into the chosen floor: lines join a room with the same name (ignoring case), otherwise a new room is added. Symbols with no room label within 40% of the page width go to `UNASSIGNED`.
- A new project is created only at the Generate step, so abandoned drawings leave no empty projects. Its stage is BOQ (Detailed), with all six specifications empty.
- Changing the page or plan area after step 2 finds rooms and symbols again (earlier choices on that drawing are cleared). Changing the BOQ type does the same.
- Finished drawings are kept in IndexedDB so **On drawing** can show a line's symbols later. Deleting the project deletes its drawings. Discarding a drawing in progress deletes the stored PDF; taught symbols stay in the library.
- Password-protected PDFs cannot be opened at all, so they are stopped at step 1 with the "no vector drawing data" message and a password note, instead of at step 2. PDFs with no vector paths (scans) are stopped at step 2.
- Symbol samples are greyscale PNGs cut from the page as rendered for matching (150 DPI, or 100 DPI for very large pages, with the colour filter applied if one is set). A sample taught at another DPI is scaled to match.
- The step 6 help text says "The BOQ opens in Detailed view", as worded in the brief; in this app the Detailed stage is labelled **BOQ**.

Performance and engine notes:

- pdf.js (worker build) and OpenCV.js are loaded only when the feature is used. OpenCV runs in classic Web Workers (its loader does not work in module workers); matching is shared across up to 4 workers (one per spare core).
- Matching is coarse-to-fine: every orientation and scales 0.8–1.25 (0.1 apart) are matched on a page downscaled so the template's short side is about 12 px (with lines thickened first so they survive), then each candidate is re-scored at full resolution at the nearest 0.05 scale and its neighbours.
- Measured in this build's cloud container (2.3 GHz Xeon, 4 cores) on a synthetic A1 page at 150 DPI with 30 taught samples, 400 placed symbols and 120 long lines: 16 s with 4 workers, including OpenCV start-up (40 s on one core). This was not measured on a 2021 MacBook Air; its cores are generally faster, so it should be within the 20 s target, but please confirm on a real office drawing.
- Cancel stops the workers outright (matching inside a worker cannot be interrupted part-way); nothing from the cancelled run is kept.

## Stack

- React 18 (pinned), with current Vite, TypeScript, Tailwind CSS 4, Zustand, Dexie, ExcelJS, Papa Parse, Vitest and React Testing Library. Drawing → BOQ adds pdfjs-dist and @techstark/opencv-js (both lazy-loaded), and pdf-lib, @napi-rs/canvas and Playwright for tests only.
- ExcelJS is loaded only when exporting, to keep the first load small.
- `npm audit` reports moderate advisories in the `uuid` copy bundled inside ExcelJS (the affected functions are not used by the export). The only "fix" offered is downgrading ExcelJS to 3.x, which would lose features, so it was left.

## Safari support for pdf.js (December 2026)

pdf.js 5.7's modern build calls features Safari lacks or only has in its newest versions (`Map.prototype.getOrInsertComputed`, `Math.sumPrecise`, `Promise.try`, and `for await` over a `ReadableStream` when reading page text). In Safari this showed as "undefined is not a function (near '...e of t...')" on step 2. The app now loads pdf.js's **legacy build**, which bundles core-js polyfills, in the page and in its worker (`src/drawing/pdf.worker.ts`). `src/drawing/streamPolyfill.ts` adds the stream iterator that core-js does not cover. The e2e test "Safari: …" removes these features from Chromium to keep this covered; WebKit itself is not installed in the test environment.

## Furniture labelled by name (December 2026)

Real drawings often label furniture by name ("KING SIZE BED", "SIDE TABLE") rather than by code. Those labels were read as room names and nothing was counted. Library item names rarely match drawing wording exactly ("CENTER TABLE" against "Centre table (rectangular)"), and the brief rules out fuzzy matching, so names are not guessed:

- Text is read as labels: words on one line and up to three stacked lines of the same text height are joined ("SIDE" over "TABLE" → "SIDE TABLE"). Drawing tags are compared in capitals with spacing evened out.
- A label that is a drawing tag of an eligible product is counted exactly (Method A) and is never a room.
- On the Rooms step, **Furniture…** on a room name links it to a library product: the label is added to the product's drawing tags in the library, every copy of it on the plan becomes an exact symbol, and later drawings are counted without asking. "It is not in the library" lists each copy under Not in library instead.
- The scan key gained a version (`labels2`), so a drawing in progress is read again the next time step 2 is left.

## No Nos column (December 2026)

At the office's request the separate **Nos** column is gone from the BOQ editor, the Cost Estimate Excel export and the print view. For counted items Nos and Qty were the same number: Qty is now the one box, and typing it sets the line's count. Area and length items keep their measured Qty; a piece count they carried (from the reference project or a CSV import) is still stored on the line but no longer shown. The Cost Estimate sheet's columns are now SR. NO., CODE, ITEM, QTY, UNIT, UNIT RATE (₹), AMOUNT (₹), CHECK (quantity in D, amount in G; the summary links to G). Quantity comes before Unit, and Rate is headed **Unit Rate**, in the editor, both Excel exports and the print view. On the Drawing → BOQ Review step the column is headed **Count** (number of accepted symbols). "Nos" stays as the unit name of counted items.

## Number boxes ignore the mouse wheel (December 2026)

Browsers step an `<input type="number">` when the mouse wheel turns over it (and with the arrow keys), which changed quantities and rates by accident. Every number box (`NumberInput`: Qty, measured quantity, unit rate, number of units) is now a text box with `inputMode="decimal"` (or `numeric` for whole numbers) that accepts only digits, one decimal point and commas, so nothing can step it. The e2e test `boq.spec.ts` turns the wheel over a box and checks the value.
