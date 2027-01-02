# Master-plan expansion — nightly work plan (Dec 18, 2026 – Jan 3, 2027)

Read this whole file at the start of every nightly session, then `docs/NIGHTLY-LOG.md`. Update both before you finish.

## What Jacob asked for (Dec 18, 2026, his words where quoted)
- "I want this app to be top notch – I am expanding the scope significantly." The test project: **a master plan / feasibility study for a potential micro-home village in Hot Springs, AR.**
- Model in this app: "the components, … the roads, sidewalks, landscape, hardscape, water management, utilities, building types, and anything else that would need to go into a master plan of this type."
- **Most important:** "so easy to use that I can make multiple iterations in real time in front of the owner. I need it to be snappy and have an easy to read / easy to use interface and tool set. What we have is a good start, but it's far too complicated. We need the more esoteric options hidden in drop-down menus, and all of the most useful tools in toolbars."
- **Budgeting:** "road tools with curbs, drainage tools, robust parking tools."
- **Properties modules for everything.** Example: a planter bed could have filter fabric, planting mix, perimeter edging, etc. Right-clicking pops up "a little section with check boxes for what the item had or doesn't have."
- Work a couple of hours a night until Jan 3. "Use the app – fully use it. Pick a site, regrade, add all of the possible features. And while you do, evaluate the ease of use and what information is actually necessary."
- **"Do not explain how the app is working in the interface – that just clutters up the usefulness of it. Only provide info on how the app is to be used on the hover menus we started"** (js/tips.js `data-tip` hover cards).

- Dec 18 follow-up: "If you want to go a different direction with some of the aesthetics to make it cleaner – go for it." A cleaner visual style is open: palette, type, icons, spacing, panel layout, 3D look. Pick one coherent direction early, record it in the log, and apply it consistently rather than restyling piecemeal.

- Dec 18 follow-up: "Don't remove any of the current functionality though – you can reorganize how it's used though. Feel free to add any and all features you think it needs." So: **every existing feature must stay reachable** (moved into a menu, toolbar or drop-down is fine; deleted is not). Before a reorganization lands, list each control it moves and where it went, in the log, and check them all still work. Beyond the list below, add whatever features the master-plan workflow needs.

- Dec 18 follow-up: "we currently have tools overlapping – make sure there's none of that." **No duplicate tools:** where two tools do the same job (e.g. Site design pads vs. Sketch massing/solids, Site design walls vs. sketch lines, Sketch parking vs. a new parking tool, separate image-export paths, repeated settings in several panels), merge them into one tool with one set of options, keeping every capability either one had. Audit for overlaps on night 1, list them in the log with the planned merge, and work through them. New features must extend an existing tool rather than add a parallel one.
- Dec 18 follow-up on saving: long term, work saved to a **central location**; for now, **downloading a project file and reopening it from the app** is enough. Cloud hosting (Google Drive, once the office IT administrator sets it up) comes later — keep the save/open code behind one storage interface so a Drive backend can be added without reworking the app. **Iterations are required now: create, duplicate, rename and switch between iterations** of a project (Option A/B/C…), all saved together in the one project file, with a side-by-side metrics comparison. This is part of item 1 below.

- Dec 18 follow-up: "look at the internet though at what other apps do… but do not copy them. Most apps that do this kind of work are not fun or intuitive. **This needs to feel like a fun game while using it.**"
  - **Research (a short slice of each night, mostly nights 1–3):** use web search to look at what site-planning / feasibility / civil tools do (e.g. Hektar, TestFit, Forma, Civil 3D site tools, SketchUp, Land F/X) and at city-builder and building games for interaction ideas (placing, snapping, road drawing, live budget feedback). Note in the log *what problem each solves*, then design our own answer. **Do not copy** layouts, icons, names, artwork or distinctive workflows; never reproduce their assets or text. Record sources (URLs) for anything researched.
  - **Game feel as a design rule:** instant visual response to every action; drawing roads/paths that snap and curve smoothly; objects that "click" into place with a subtle highlight; live numbers (units, cost, parking) that tick up and down as you build, with a brief colour flash on change; clear good/bad states (green ok, amber near a limit, red failing a check) instead of text warnings; generous undo; drag-from-palette placement; hover previews before committing; a tidy, playful visual style. No tutorials or explanatory text in the UI — the hover tips carry the how-to. Any sound effects are off by default.

- Dec 18 follow-up: "this needs to be professional work – so we may need the ability to work with dimensions when drawing – so make sure drawing accurately is easy and possible." **Precision drawing is required in every drawing tool** (roads, paths, parking, pads, beds, pipes, walls, sketch lines, etc.):
  - While drawing, just start typing a length (and optionally `,angle` or `<angle`) and press Enter — no dialog needed; the typed value shows beside the cursor. Feet-inches input (e.g. `24'6"`, `24.5`, `24-6`), metres when the site is metric.
  - Live dimension labels on the segment being drawn (length, angle/bearing); after placing, click any dimension on a selected object to type a new value.
  - Snaps: endpoints, midpoints, intersections, perpendicular, parallel, extension lines, existing features, parcel lines; ortho/angle lock (Shift, existing); a toggleable grid with set spacing.
  - Offsets and arrays by typed distance (offset a curb line 6", copy a house type 30' on centre along a lane).
  - Exact numbers in every properties popover (width, radius, slope %, elevations), always editable.
  - Optional persistent dimension annotations that can be shown on plan/exports.
  - This must stay fast and game-like: typing a number is the shortcut, not a mode change.

- Dec 20: **professional control.** The v0.88.1 commit message (`3f32ee6`) says a "professional-control rule" from Jacob was added here, but
  the text was not in that commit. What that commit did shows the intent: every quantity and dimension can be typed over (the
  measured value is the placeholder, a typed one wins, blank goes back to measured), and where a typed value can't be met the value
  actually used is shown. Followed from here on; his own words are still missing from this file.

- Dec 25: **architect's tool, not a developer's.** His words: "it might be too large scale for an architect's purposes … This feels like a
  developer's tool, and I want to be more conscientious about making quality space, saving trees, views, and even overall landscape concepts.
  I think auto organizing houses and building might take away the autonomy needed to be careful and thoughtful in these way."
  Then: "any tool you feel would be useful for master planning and concept development would be fine, but let's keep flexibility and ease of
  use in the forefront, and more complicated tools behind that." He asked to make sure the app includes:
  - "tools for creating building types that can be repeated";
  - "ways to represent lifespans of building components and MEP systems";
  - "a way to think about utilities";
  - "the ability to project phasing on new construction but also plant growth, and lifespans of products out into the future — both for
    feasibility and planning."
  What this means for the work from night 8 on:
  - **Hand placement and the site come first.** Placing, turning, moving and retyping single buildings is the main path. Trees, slope, views and
    open space are things to design around and are always visible. Automatic layout (rows along a road, patterns, density) stays, because nothing
    gets removed, but it moves behind the main tools: a ▾ option, not the first thing offered. The headline numbers are the ones that serve design
    (trees kept, open space, views). Yield numbers (homes / ac, parking) stay available on the strip, chosen by right-click, but are not the lead.
  - **Building types that repeat:** a type editor (footprint, porch / decks, floors, roof, FFE, components, phase) whose instances all follow it.
    Editing the type updates every placed copy, and one copy can be set apart from its type. This extends the existing home types and shared
    buildings; it is not a parallel tool.
  - **Lifespans:** building components, MEP systems, site and utility items carry an install year and a service life, so a timeline can show
    what reaches end of life in which year (replacement schedule, cost by year when he has entered costs). **No lifespan figures ship
    unsourced.** As with unit costs: fields stay empty or marked "no source – enter yours", with CSV in / out. A figure can be a default only if a
    primary source is cited in its hover tip.
  - **Utilities as a way of thinking:** keep the schematic utilities, and add what helps a concept-stage decision: which buildings each line serves,
    capacity and length per phase, and where lines cross trees or open space.
  - **Projection over time:** one timeline (years from now) drives the phasing of new construction, plant growth (canopy size by year from a
    planting size, mature size and growth rate *he* enters, or a cited source per species), and product / system lifespans. The plan, 3D and
    summary can be shown at any year. For feasibility (cost and work by year) and for planning (what the place looks like at year 5, 15, 30).
  - The game feel, precision drawing, no-explanatory-text and no-duplicate-tools rules above still hold.

- Dec 29: **Planning tab.** His words: "I think the sketch toolbar has gotten too complicated - I think we need to make a 4th tab called planning …
  this is where we will do planning tasks like placing multiple buildings / plan out new roads etc at a large scale. Since it may only be used
  occasionally - maybe we make it a short horizontal bar under the other 4? This would allow us to keep sketching simpler for single building
  projects." Built in v0.100.0 (`TAB_TOOLS` in app.js). This replaces the one shared toolbar for Sketch: **Sketch stays small, for one building
  and its lot.** New master-plan tools and card rows go in Planning (or Site design), not on the Sketch bar.

## Standing preferences (from Jacob)
- If a figure has no primary source, say so. **Unit costs:** never invent prices. Ship cost fields empty or marked "no source – enter yours", allow import/export of his own cost table (CSV), and show which numbers are his vs. defaults. Code-based defaults (ADA, parking ratios, fire access) name their source in the hover tip.
- No unrequested directives/next steps in UI text or in reports to him.
- Manual saving of projects only — never write to a saved project without an explicit Save/Overwrite.
- Keep everything already working (Existing-site export, Revit plugin, Sketch, Diagram, Walk) working.

## Test site
The Hot Springs site he has been working on: ~1,550 ft box between the US-270 bypass interchange and the Albert Pike Walmart. Plan a micro-home village on it (or the nearest workable open ground in that box): ~40–80 small homes in 2–4 house types, community building, parking, entry road with curbs, internal lanes, sidewalks/trails, landscape beds, stormwater detention, utilities. Keep this one design in the harness as the running "owner meeting" scenario and grow it each night.

## Target feature set (build toward, roughly in this order)
Status after night 7 (v0.95.0): done — **mixed home types within a road's rows (Ctrl+click a type, or a typed pattern like AAB; `-` = an open
lot, AAAA- = clusters of four)**, **drives for homes placed one by one (home card, to the nearest road)**, **setback and drive width per building type**, **home mix
by type (Homes hover, Compare, sheet)**, **numbers strip on one row at 1366 px with four or five options**, Compare without a scroll at 768 px tall,
new options added at the end of the strip, option switch ~36 ms / undo+redo ~10 ms; driveways on a road's rows (0- / 1- / 2-car) counted as parking, accessible spaces along a road by
PROWAG Table R211, dragging the road profile, home type per side of a road, Open space %,
Fit the plan (Home) and Present framed on it, fold the side panel (\), summary sheet framed on the plan, property components (fence,
gate, sign, survey), sewer cleanouts; **property lines (Y, drawn, typed or taken from a parcel) with setbacks per edge, buildings over the
setback line red and counted, rows of homes kept inside, property area as the site area, in plan / 3D / DXF**; **typed start / end / bend elevations and a
profile on a graded road**; **Compare shows each option's difference from the one on screen**; options/iterations + compare (with a picture of each option), live numbers strip
(right-click to choose which show; typed site area), project file save/open (brush layer packed: 2.8 MB → 8 KB on the test
project), right-click components with typed quantities, cost table (his costs only, CSV in/out, grouped by kind with subtotals,
**by phase**), **phases** on every item (roads carry their rows, parking and offset mains; phase view on the plan), Present
mode, Fly, summary sheet (with phase totals); home types + shared buildings, rows of homes that belong to their road; road curbs,
walks, cul-de-sacs, rounded bends, **parking along a road at 90° / 60° / 45° / parallel**, roads and lots held to a maximum grade,
building pads with **retaining walls at the pad edge (0 : 1)** in plan, 3D, DXF and take-off; stall sizes per lot; ponds, drainage
area to ponds, impervious %, Rational Method Q; **earthwork, ponds, Site design walls and swales in the take-off**; rain gardens /
bioretention; schematic utilities + structures in plan and 3D, offset mains, inverts / slope / cover, **services from mains to every
home and shared building** (lengths in the take-off, plan, 3D, DXF), **structures every n ft along any line** (hydrants on a main,
light poles beside a road) that follow the line; landscape area types; **precision**: typed lengths / rectangle sizes, live edge
dimensions, placed dimensions, copy at a spacing, offset by a distance, snap grid — **now also for the Site design tools**; one
grouped toolbar (four columns on short screens), one key map, **one Select for Sketch and Site design**, one undo history.
Open — swale ↔ pond sizing beyond the drainage area (night 14: storage needed and swale / pipe capacity by cited methods; night 15: each swale's, pond's, rain garden's and inlet's own drainage area and Q — flow carried from one storm line into the next still open), vertical curves (done night 13 with his own K; no default K; per-curve lengthening night 14), plugin round-trip of curbs /
pads, a typed drive angle for a home on its own, Site design edits (pad / pond elevation) ~90 ms each (its tie-in rebuild).

**From night 8 (Dec 25 direction) the order is:** (A) put hand placement and the site first: trees with a protected crown / root zone and a
red state when anything reaches it, view corridors / what a spot looks toward, single buildings sited against the slope, automatic rows moved
behind ▾; (B) repeatable building types with a type editor; (C) one timeline: phasing, plant growth, lifespans of components / MEP / site items
(sourced or his figures only); (D) utilities for concept decisions; (E) landscape concept layer (gardens, meadow, woodland edge, paths,
gathering spaces) carried into plan, 3D and sheet. Everything already built stays reachable. The list below is kept as the record of the
Dec 18 scope.

Status after night 8 (v0.96.0), against the Dec 25 order: (A) **protected trees** (Trees tool, Alt+click / Alt+drag; drip line green / red
when anything is built, paved, laid or regraded inside it; never removed by grading or paving; plan, 3D ground, DXF), **Trees kept / on the site
leads the strip** with Open space next, **View tool** (Landscape group: a fan from a spot, open share past buildings / trees / ground, typed angle,
length, bearing, eye; strip, Compare, DXF), **siting a single home against the slope** (fall / slope tag on the ghost and in the card; `0` turns it
along the contours), **rows of homes folded under Homes ▸ in the road card** — done. (B) **type edits follow every placed copy** (width × depth,
floors, roof; rows too; a home ticked *own* keeps its shape), type edits undoable, home types saved per option — done; porch / decks, FFE and
components per type still open. (C) first cut: **Year on the strip** (plan n years out: phases not yet built veiled, planted trees at their size
from his planted ⌀ + ft / yr, phase years), **service life per take-off line** (cost table, CSV `life_years`) and **replacements by year** (bars
under Year, cost where priced) — done; Year in 3D for phasing, plant growth by species with a cited source, and MEP / component lifespans by
building type still open. (D) utility card names protected trees and landscape areas a line runs through — done; capacity per phase open.
(E) meadow, woodland edge and gathering space as landscape areas — done; carried into the sheet only as Open space so far.

Status after night 9 (v0.97.1): (A) **≈ along the contours** in the Home tool (each home turns where it is placed, one click each; the turn
levels the footprint's width, not just the centre's slope), **Protect toggle** in the Trees tool (touch; same as Alt), Trees cell counts the
protected trees hit (strip, Compare), **View: what it looks at** (target height at the far end), **drive angle** for a home on its own — done.
(B) per type in the Home tool ▾: **name, first floor, porch and deck** (plan, 3D, DXF `A-BLDG-PRCH` / `-DECK`, take-off sf, porch in
impervious, inside protected zones), **systems** (named components / MEP: one cost-table line each per home, by phase) — done; the ▾ area
is the type editor (it wraps inside the map now; any home's card opens it on that home's type: Type ▸). (C) **3D follows the year** (phases not built are left out; exports keep every phase),
**systems' lives and costs** (his, in the cost table) feed the replacement bars, **replacements CSV by year**, the sheet names the year —
done; plant growth by species with a cited source still open. (D) **utility card: homes served by phase**, with his demand per home
(gpd / kVA / cfh) totalled per phase — done. (E) **landscape areas by type on the summary sheet** (and the sheet's tables now always fit:
the budget total used to drop off when options were listed) — done.

Status after night 10 (v0.98.0): (A) **folded toolbar** (`|` or the tab on the bar's edge: icons only, 78 px wide instead of 216 at 1366 × 768,
remembered per browser). (C) **plant species palette** (Tree tool: name, form, mature ⌀ / height, planted ⌀, growth ft / yr — his figures,
CSV in / out); trees, woodland edges and street trees set to a species follow it, so growth by species now works with his figures (a cited
default per species is still open). (E) **woodland edge with trees** (count spread inside it in plan, 3D, DXF, views, take-off),
**path surfaces** on the Sidewalk tool (concrete, asphalt, pavers, gravel, mulch, boardwalk, mown; own take-off lines and colour; mulch / mown
out of impervious), **street trees along a road** (road card: every n ft, set back, sides, species; skip other roads, cul-de-sacs and home
drives), **New trees** on the summary sheet — done.

Status after night 11 (v0.99.1): (A) **Slope layer** (Layers ▸ Ground & aerial ▸ Slope: classes < 2 / 5 / 8.33 / 15 / 25 % / over — the first
three from the 2010 ADA Standards 403.3 / 405.2, the last two drawing conventions; proposed grade where shown, else existing; plan, 3D ground,
legend by the scale bar; slope % in the Site design readout); **gaps in street trees** (Tree tool: click a street tree out, click its ring back;
road card *views* keeps every view fan clear; *n gaps ×* plants them back); **walks** from each home to the nearest parking and commons —
along sidewalks, trails and roads where there are any — on the home card, drawn while a home is selected and on the Home tool's ghost before it
is placed, *To parking* / *To commons* in Compare and the sheet (on the strip by right-click; a click on either selects the farthest home);
**woodland edge keeps views clear** too; the slope legend gives each class's share of the ground. (B) **porch faces road or commons** per home
type — done.

Status after night 12 (v0.101.0): (A) **group selection** (Shift+click / Shift+drag a box with Select: drag, Alt+drag copy, arrows, [ ],
typed move `20<90`, typed turn, Copy, copies at a spacing, retype homes, phase, delete; floor area and — from his costs only — cost of
the group on its card; a road brings its rows), **a length typed right after any move** sets it exactly, **small items take the click over
a selection's dimension labels** — done. Touch entry to the group: done night 13.

Status after night 13 (v0.102.1): **vertical curves** on graded roads (K ≥ crest / sag typed by him, K reached in amber, no K values
ship; curves lengthen evenly along the road — per-curve lengths still open), **grades written on the road profile**, **Group toggle for
touch** on the Select tool, **compact Site design tool options** (Pad panel ~80 px tall at 1366 × 768) — done.

Status after night 14 (v0.103.0): **vertical curves lengthen only where a curve falls short** of the typed K (a smooth blend into a
longer easing around each short spot; bands on the road profile mark those stretches), **storage needed** (HEC-22 4th ed., FHWA-HIF-24-006,
§10.3.1.3 Eq. 10.4, from his C before, tc or release: Detention reads provided / needed, green / amber / red; the pond card names it),
**swale and storm / sewer pipe capacity running full** (Manning, HEC-22 §6.1.4 Eq. 6.5, with his n) — done. No figures ship.

Status after night 15 (v0.104.1): **drainage area to each pond, swale, rain garden and storm line's inlets** (fill-and-spill routing over
the proposed surface; tinted on the plan while one is selected; **Layers ▸ Ground & aerial ▸ Drainage areas** shows all at once, one colour
each), **its Rational Q** (his C / i, C weighted by the site's hard share), swale and storm-line capacity set against that Q instead of the
site's whole peak, **Carried n / n** on the strip (green / red), **each pond's own storage need** by the same Eq. 10.4 from his C before and
tc — done. Pipe flow accumulated from one storm line into the next (a network) still open.

1. **Interface overhaul (first, and revisited every night).**
   - One main toolbar along the map grouped by purpose (Select · Grade · Roads & Paving · Parking · Buildings · Landscape · Water · Utilities · Annotate), large icons, keyboard letters, hover tips only.
   - Each tool's essentials in a slim context bar; esoteric options in a ▾ drop-down. Collapse the long side panel: Existing-site setup/export become a menu, not the main view.
   - Remove instructional paragraphs/hints from the UI (e.g. index.html "The grading tools are on the map — …"); move any "how to use" text into tips.js.
   - Right-click any object → **properties popover**: small cross-section sketch + checkboxes/dropdowns for its components, plus dimensions. Same popover everywhere.
   - **Options/iterations:** snapshot the plan as Option A/B/C, switch instantly, compare metrics side by side (units, density, parking, impervious %, cut/fill, cost).
   - **Live metrics strip** (always visible, compact): units, units/acre, parking provided/required, impervious %, open space %, cut/fill net, total cost.
   - Performance budget: every common action < 50 ms on a real GPU; measure in the harness each night against the previous version.
2. **Roads & paving:** centerline-drawn roads (straight/curved), width, cross-slope/crown, curb type per side (none / standard curb & gutter / ribbon / rollover), base + surface assembly, turnarounds/cul-de-sacs, intersections with radii, driveways/curb cuts; grading follows a profile; sidewalks and trails with width, ADA ramp count.
3. **Parking (robust):** build on js/parking.js — stalls by angle, ADA/van stalls (2010 ADA Table 208.2), islands, wheel stops, striping LF, required count from his ratios per house type; pavement assembly feeds budget.
4. **Buildings / unit types:** a small library of micro-home types (footprint, porch, FFE above grade, bedrooms) placed as instances, copy/array along a lane, setbacks and separation check, community building, accessory structures (mail kiosk, dumpster enclosure, laundry, maintenance shed, pavilion).
5. **Landscape & hardscape:** planter beds (filter fabric, planting mix depth, edging type, mulch, irrigation, plant counts), lawn/seed, new trees, patios/pavers, fences, retaining walls (existing tool), playground, dog park, community garden.
6. **Water management:** drainage areas, inlets, pipes with slope/size (schematic), swales (existing), detention/retention pond with volume, bioretention/rain gardens, headwalls/culverts, flow arrows (existing flow.js). Simple runoff estimate only where a cited method is used (e.g. Rational Method), labelled preliminary.
7. **Utilities (schematic):** water main + services + meters + hydrants (spacing check), sanitary sewer main + manholes + services with gravity slope check, electric primary + transformers, gas, telecom, site lighting poles.
8. **Budget:** every object reports quantities (SF, LF, CY, EA) from its properties; a cost table (his unit costs) → line items, subtotals by category, contingency %, cost per unit/home; CSV export. Updates live in the metrics strip.
9. **Owner presentation:** clean presentation mode (hide tools), 3D fly-around of the option, export plan/3D images and a one-page summary sheet.
10. **Revit/CAD:** new objects to the proposed DXF on sensible layers; plugin round-trip where cheap.

## Nightly procedure (about 2 hours wall-clock — note the start time; stop building at ~1h40 and use the rest for checks, commit, push, log)
1. Setup: the repo is AMRJacob/Contours-to-Revit (attach with add_repo, push access; shallow clone). Read this file, docs/NIGHTLY-LOG.md, and if the Projects tool is available the project docs `claude/build-notes.md` and `claude/hot-springs-zoning-notes.md` (harness details, what was verified, known limits).
2. Test harness: Playwright + headless Chrome, local static server, outside services mocked (the cloud workspace can't reach USGS/Esri). Rebuild it under /home/claude/scratch if it isn't there; keep a copy of the harness scripts in `tools/harness/` in the repo so later nights don't start from zero. Synthetic hilly Hot Springs terrain + aerial stand-in. Optionally confirm against the live site in the cloud browser (rectangle drags may be refused there; synthetic `map.fire(...)` events work per build notes).
3. **Use the app as Jacob would in an owner meeting** on the test site: start from the saved scenario, make 2–3 realistic iterations (move the road, swap a house type, add parking, resize the pond), timing each and counting clicks. Write down every point of friction, every option nobody would touch, every piece of unneeded text. This is the main input for what to fix.
4. Pick the highest-value items (friction found tonight first, then the next feature in the list above). Build them. Small, finished, working increments beat broad half-done ones.
5. Checks before pushing: harness runs with no console errors; existing-site generate + DXF/CSV export unchanged; Site design grading, Sketch, Diagram, 3D still work; performance numbers no worse than last night (record them); screenshots of the new UI looked at.
6. Ship: `tools/bump-version.sh X.Y.Z`, commit, fetch origin main (other sessions also push), rebase your commits onto it, push to main, and tag `nightly-YYYY-MM-DD` as a rollback point. If checks fail, push to branch `masterplan` instead and say so in the log.
7. Log: append to docs/NIGHTLY-LOG.md (date, version, what changed, ease-of-use findings, timings, what's next, anything needing Jacob). Mark finished items in this file. If Projects is available, also update `claude/build-notes.md` briefly.
8. Report: end with a short summary for Jacob (what changed, version, what he'd notice, anything unverified). No instructions to him.

## Stop rule
Runs nightly through **Jan 3, 2027** (America/Chicago). If a run starts after Jan 3, 2027, do nothing except disable this scheduled task (update_trigger with enabled=false — a run can't delete its own task). The Jan 3 run does its normal work, writes a wrap-up section in the log (state of each feature area, open issues), then disables the task.
