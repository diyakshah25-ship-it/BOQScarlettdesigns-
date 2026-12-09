# BOQ Builder

A browser app for the designers at Scarlett Designs to build Bills of Quantities (BOQs) from the office's coded product library: room by room, with units, quantities, amounts and full specification descriptions worked out for them, and export to the office Excel format.

Everything runs in the browser. There is no server and no login. Data is kept in the browser's own storage (IndexedDB) on the machine you use.

## Running it

You need [Node.js](https://nodejs.org) 20 or later.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints (normally http://localhost:5173).

## Building for a static host

```bash
npm run build
```

This writes a static site to `dist/`. Upload the contents of `dist/` to any static host (or a sub-folder of one); asset paths are relative, so no server configuration is needed. To try the built site locally:

```bash
npm run preview
```

## Opening it in the Claude app

The built app is also published as a private Claude artifact (`BOQ Builder — Scarlett Designs`). It works the same there, with two limits: printing is blocked (use Export Excel), and data is saved only in the browser you open it in, so export project JSON to keep a copy. To publish a new build, run `npm run build` and publish the files in `dist/`.

## Tests

```bash
npm test
```

Unit tests cover unit labels, quantity and amount rules, Indian number formatting, description resolution, CSV import, the new-product wizard, code validation, Excel export (re-read with ExcelJS), the store (undo/redo, persistence, JSON round-trip) and the new-project dialog.

## Using it

The sidebar has five screens:

- **Projects**: list, create (the dialog asks the BOQ type first: Furniture, Structure & Civil, Civil Finishes, Landscape or MEPF), duplicate, delete, and import/export a project as JSON.
- **Setup**: project details, stage (Cost Estimate or BOQ), unit system, number of units, and the spec settings (`PLY`, `FOAM`, `VENEER`, `POLISH`, `COATS`, `TOP`) that fill every description in the project. The summary shows floor totals, project total, grand total (× number of units), lines to measure, unfilled description fields and open check notes.
- **BOQ**: floors as tabs, rooms as collapsible sections, and lines. Add a line by typing in a room's search box (code, item, group or room; ↑ ↓ Enter). Switch **Cost Estimate / BOQ** at the top (Cost Estimate is the short priced list; BOQ is the full document); BOQ shows size, variant, the generated description with inline fields, and the reference image. Undo/redo (Ctrl+Z / Ctrl+Shift+Z, or the buttons), filters, **Print / Save as PDF** and **Export Excel** are in the toolbar. Every change is saved automatically ("Saved" in the header).
- **Library**: browse and edit products, approve draft wording, upload reference images, mark products obsolete, add products with the new-product wizard, import/export the library as JSON, and reset it to the seed.
- **Import**: turn an AutoCAD block-count CSV into BOQ lines (see below).

Measured items (Area, Length, Volume, Weight) show **MEASURE** in amber and count as zero until you enter a measured quantity. Switching the unit system only changes the labels; measured quantities are not converted.

## The CSV format for Import

Export block counts from AutoCAD with the `DATAEXTRACTION` command and save as CSV. The file needs:

| Column | Also accepted as | Required | Meaning |
|---|---|---|---|
| `Block Name` | `Name` | yes | The CAD block name. Matched to each product's `cadBlockName` (exact first, then ignoring case). |
| `Count` | `Qty` | yes | Number of blocks; becomes the line's Nos. |
| `ROOM` | | no | Room attribute. Rows are grouped into rooms by it; blank goes to `UNASSIGNED`. |

Column names are not case-sensitive. Rows with the same code in the same room are merged by adding their counts. Blocks that match no product are listed as **UNMAPPED**: pick a product for them, ignore them, or keep them as UNMAPPED lines with a check note. See `seed/sample-block-extraction.csv` for an example.

PDFs, images and DWG files are not read.

## Resetting to the seed data

The seed files in `seed/` are the factory-reset source and are never changed by the app.

- **New seed library**: when `seed/library.json` gets a higher `version`, the app adds the new BOQ types and products to each browser's stored library the next time it opens. Existing products and the office's edits are left as they are, so no reset is needed.
- **Library only**: Library screen → **Reset to seed**. Products you added that are still used on a BOQ line are kept so no project loses its items.
- **Everything** (all projects and the library): clear this site's data in the browser (for example Chrome: Settings → Privacy and security → Site settings → View permissions and data stored across sites → find the site → Delete data), then reload. The library and the Mamta Verma test project are loaded again on first run. Export any projects you want to keep first.

## Project layout

```
seed/                 Office seed data (library, test project, clauses, sample CSV)
src/lib/              Business rules as pure functions
  units.ts            Unit label for a basis and unit system
  quantities.ts       Qty / MEASURE, amounts, room/floor/project/grand totals
  description.ts      Template resolution and inline-field segments
  importCsv.ts        CSV parsing, block matching, room grouping and merging
  wizard.ts           Groups, code validation, next code, wizard template builder
  libraryUpgrade.ts   Merges a newer seed library into a stored one
  exportXlsx.ts       ExcelJS export (Cost Estimate, BOQ, Summary)
src/store/            Zustand store and Dexie (IndexedDB) storage
src/screens/          The five screens
src/components/       Shared UI (description editor, product search, print layout, wizard, …)
```

Decisions made where the brief left a choice are recorded in `DECISIONS.md`.
