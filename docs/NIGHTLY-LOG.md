# Nightly log — master-plan expansion

Newest entries at the bottom. Each: date · version · changes · ease-of-use findings · timings · next · needs Jacob.

## 2026-12-18 — plan set up (v0.86.1, no code changes)
- Jacob's request and the work plan written to docs/NIGHTLY.md. Nightly sessions scheduled through Jan 3, 2027.
- Starting point: v0.86.1 (Site design tiles, smoother Lower brush, Walk view).
- Next: night 1 — rebuild the harness into tools/harness/, set up the Hot Springs micro-home village scenario, first ease-of-use pass, start the toolbar/panel overhaul.

## 2026-12-18/19 — night 1 (v0.87.0 → v0.87.2)
Run started 22:41 CST Dec 18 (04:41 UTC).

### Visual direction (recorded once, applied from here on)
Keep the existing dark "legend" theme for the panel; everything new on the map uses one language: dark translucent
rounded bars (`rgba(14,18,28,.88)`, 12 px radius, soft shadow), uppercase 9–10 px labels over monospace tabular
numbers, the current mode colour (`--mode`) for the active chip, green / amber / red for ok / near / failing,
a short yellow flash when a number changes. No explanatory text on the map; how-to lives in the hover tips.

### What changed
- **Options (iterations)** — a strip at the bottom of the plan/3D: `A` `B` `C` chips (click = switch, instant,
  undoable in each tool; double-click = rename), `+` = copy the current option and switch to it, `▾` = duplicate /
  new blank / rename / delete, chart button = side-by-side comparison of every option (click a column heading to
  switch). An option holds the site design and the sketch; site, settings and origin are shared. All options are
  saved in the project (browser projects and project files). Options reset when a different site is surveyed.
- **Live numbers strip** (same bar): homes, homes/ac, blocks, floor area, FAR, parking provided/required
  (green/amber/red), ADA provided/required, cut, fill, net, detention storage, cost, $/home — only what the plan has.
  Visible in Plan, 3D and Walk.
- **Project file**: Save project file / Open project file… in the project menu (`.c2r.json`: site, settings,
  every option). Saving goes through one storage interface (`js/options.js` `fileStore`) so a Drive backend can be
  added beside it. Manual only — nothing writes to a saved project without Save.
- **Home tool** (Sketch, `H`): types A/B/C (placeholder footprints 16×24, 20×28, 24×32 ft — not from any plan or
  code; editable width × depth), click to place, **drag along a lane to place a row** at on-centre spacing (blank =
  width + 10 ft, typed value wins), ghost preview, `1`–`3` pick type, `[` `]` turn 15°. Homes count as units
  (per-unit parking ratios count homes, not floor area ÷ unit size). Swap a placed home's type — or every home of
  that type — from its card. Small homes drop their tags so rows stay readable; the panel groups homes by type.
- **Right-click properties with components** (Sketch items): right-click selects and opens the item's card with a
  Components list — checkboxes plus live quantities (SF / LF / EA / CY). Homes (unit, slab, water / sewer / electric
  service, porch, walk), lots (surface, base, perimeter curb, striping, wheel stops, ADA signs), roads (surface, base,
  curb by type, walk along, centerline stripe), walks, islands, planting beds (filter fabric, mix in CY from a typed
  depth, edging, mulch, irrigation, plants), trees, utility lines. For homes a choice applies to the whole type.
- **Cost table** (`$` on the strip): the take-off of every ticked component; unit costs are only the user's own
  (blank = "no source"), contingency %, subtotal/total, `Export CSV` (key, item, qty, unit, unit_cost, total,
  cost_source) and `Import costs…` (CSV with `key` + `unit_cost`). Costs are kept with the project. No built-in prices.
- **Roads**: drive aisles got curb type per side (curb & gutter / rollover / ribbon / none) and a sidewalk along
  either side (plan, 3D, exports via the 3D surfaces, quantities). Extends the existing Drive aisle tool.
- **Water**: a Site design Pad can be a **detention pond** — bottom elevation, water surface (blank = existing
  ground at its centre), storage by V = A·h + P·r·h²/2 + π·r²·h³/3 (exact for a convex basin with even side
  slopes; preliminary) in its editor and the strip. Extends the Pad tool.
- **Utilities** (Sketch, `N`): schematic water / sanitary / storm / electric / gas / telecom lines, APWA Uniform
  Color Code colours, size in inches, lengths into the take-off.
- **Precision**: in Sketch, while clicking an outline or line, type a length (`24'6"`, `24-6`, `24.5`, metres on a
  metric site) and optionally `,angle` (° CCW from east), Enter places the point; live segment length + angle beside
  the cursor. Pad editor: exact width / depth / diameter.
- **Present** (view bar button or `` ` ``): hides panel, toolbars, editors; keeps views, options, numbers.
- **Less text**: removed the "grading tools are on the map…" paragraph (now in the Grading tip), the empty Grading
  step, the Sketch panel's stat cards (the strip shows them) and the ADA / floors explanation paragraph (now `?` tips);
  map "tool notes" (coach banners) are **off by default** (Settings › General still turns them on).
- **Later in the night**: Site design typed lengths / angles while clicking points (polygon pads, point-by-point
  slopes, walls, swales) with a live segment readout; ponds drawn as water up to the water surface and labelled
  POND on the map and in the proposed DXF (POND BTM EL … WS EL …; non-pond DXF output unchanged); parking spaces per
  home type (blank = residential ratio); minimum home separation check (his figure, no default) — red outlines and
  a Spacing cell; the numbers strip now refreshes on the next frame instead of after the sketch's soft delay.
  Roads: cul-de-sac bulb at the end (E) by pavement radius (his figure) — plan, 3D, paved area, surface SF and
  bulb curb LF in the take-off.
  Roads: **Homes L / R / Both** in a road's card — a row of the Home tool's current type at its spacing along that
  side, set back from the back of walk / curb by the typed distance, skipping taken spots; one undo step
  (43 homes on both sides of the 776 ft test road in one click, 166 ms scripted).
- Harness in `tools/harness/` (see its README); `?harness` exposes `window.__c2r`.

### Controls moved / removed (all functions still reachable)
| Control | Was | Now |
|---|---|---|
| Grading how-to paragraph | Site design panel | Grading tip (hover) |
| Grading tools step (empty) | Site design panel | hidden; tools + options were already on the map |
| Floor area / Blocks / Parking provided / Required / Surplus cards | Sketch panel | numbers strip (surplus = green/amber/red) |
| ADA + floors explanation | Sketch panel paragraph | `?` tips beside the ADA count |
| Tool notes (coach) | on by default | off by default; Settings › General |

### Ease-of-use findings (owner-meeting run on the test site)
- Before tonight an iteration meant saving a whole new project; now `+` → edit → click A/B. Timings (harness,
  software GL): new option 70–170 ms, switch 150–310 ms, compare 60–130 ms; in-page median option switch 31–38 ms.
- 20 homes: 22 clicks one by one → 2 drags (13 clicks incl. tool/type keys), ~0.6 s scripted; a whole road's
  frontage: select road → type a setback → Both (3 actions).
- Type swap of a whole row: 3 clicks (select, "all", type).
- Friction still open: two separate toolbars (Site design vs Sketch) with **clashing letters** (L Lower/Draw, S
  Slope/Slope, P Pad/Lot, D Swale/Drive, M Smooth/Shapes, W Wall/Sidewalk, F Flatten/Radius); mode switching only
  from the side panel; lot card still explains "nearest the building — drag to move"; status line at the panel
  bottom gives instructions ("Type an elevation to change it"); 3D/Walk hints on the map; the Walk hint sits under
  the numbers strip; the sketch toolbar is now 15 tools tall.
- The cost / compare popovers and the selection card share the bottom of the map; the card now docks above the strip.

### Overlap audit (planned merges)
1. Site design **Pad** vs Sketch **Shapes/Home** footprints → a building/home gets an optional pad (FFE + side
   slopes) property; the Pad tool stays for non-building pads and ponds.
2. Site design **Trees** (remove existing) vs Sketch **Tree** (add new) → one Trees tool: click existing to
   remove / restore, click empty ground to plant.
3. Site design **Slope** (graded run) vs Sketch **Slope** (roof/face pitch) → rename Sketch's to **Pitch**; one key map.
4. Hotkeys: one key map across a single grouped toolbar (Select · Grade · Roads & Paving · Parking · Buildings ·
   Landscape · Water · Utilities · Annotate). Proposed: V select, R/L/F/M brushes → B (brush) with a drop-down,
   G grade slope, W wall, P pad/pond, S swale, D road/drive, K parking lot, I island, H home, O shapes, U push/pull,
   E sidewalk, J planting, T trees, N utilities, X remove buildings. To be confirmed in the merge night; the log
   will list every letter that changes.
5. **Save design / Open design** (design JSON, Site design panel) vs the new **project file** → keep design file as
   "Export / import site design" inside the project menu; one save path.
6. Image exports: Existing-site PNG map, Diagram "Save image", 3D view → one "Export image" with a view choice.
7. Numbers: Site design earthwork cards still duplicate the strip's cut / fill / net → keep only "deepest cut,
   highest fill, area" detail beside Undo/Redo.
8. Sketch Sidewalk vs road-side walks → both stay (free walks vs walks that follow a road), same components.

### Research (search results only; pages not read in full tonight)
- TestFit (testfit.io): solves fast yield iteration for a parcel — layouts regenerate as inputs change, with live
  unit / parking counts. Our answer: hand placement stays primary (rows by drag), numbers tick live in the strip.
- Cities: Skylines II road tools (paradoxinteractive.com/games/cities-skylines-ii/features/road-tools): solves
  laying roads quickly with snapping, curves, parallel / grid modes. Our answer (to build): roads drawn by
  centerline with typed lengths, curb returns and walks attached, later a parallel-offset row of homes along a road.
- Not copied: no layouts, names, icons or workflows taken.
Sources: https://testfit.io/ · https://www.testfit.io/product/site-intelligence ·
https://paradoxinteractive.com/games/cities-skylines-ii/features/road-tools ·
https://gamasutra.com/design/how-colossal-order-turned-roads-into-the-backbone-of-cities-skylines-ii

### Checks
- All harness scenarios pass with no console errors (tour, village, options, budget, precision,
  precision-design, pond, utilities, perf, exports).
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.86.1 on the synthetic site
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Tour timings vs v0.86.1 (same harness, ms): mode-sketch 115–130 vs 134, block 685–811 vs 739, lot 606–709 vs
  507 (one run each; within run-to-run spread), pad 1453–1541 vs 1389, 3D 1635–1653 vs 1598, Walk 1787 vs 1740.
- In-page medians (55–58 homes, road, lot, two options): metrics 3–5 ms, take-off 0.5–0.9 ms, option switch
  31–38 ms, undo+redo 22–29 ms, frame 40–44 ms (software GL — a real GPU will be faster).
- Not verified: the live site with real USGS / imagery data; Revit plugin round-trip with homes / roads; mobile.

### Ship
- Pushed to main (checks passed). The `nightly-2026-12-18` tag could not be pushed — this session's git proxy refused
  the tag push (HTTP 403); not retried. Rollback points: `00ec78e` (before tonight, v0.86.1) and the last commit of
  tonight on main (v0.87.2).

### Next
- Night 2: one grouped main toolbar and one key map (merge items 3–4 above, listing every moved letter);
  mode switching on the map; strip/popover placement on small screens.
- Roads: curved centerlines, intersections with radii, driveways / curb cuts per home; offset a row of homes along a road.
- Parking: wheel stops / striping LF from the actual layout; lot-by-lot assignment to home groups.
- Water: pond on the map as water; swale ↔ pond flow; Rational Method runoff (cited) where used.
- Utilities: hydrants / manholes / meters as points; spacing and slope checks with cited sources.
- Project file size (2.7 MB for two options on this site): pack the brush layer.

### Needs Jacob
- Home type sizes, spacing and parking ratio per home are placeholders until he gives the real ones.
- His unit-cost table (CSV with `key,unit_cost`) — the app ships none.

## 2026-12-19/20 — night 2 (v0.87.2 → v0.88.0)
Run started 22:41 CST Dec 19 (04:41 UTC). Projects tool not available in this session — `claude/build-notes.md` not updated.

### What changed
- **One map toolbar for Site design and Sketch**, grouped Select · Grade · Roads · Parking · Buildings · Landscape ·
  Water · Utilities · Existing, two columns (three on short screens), under the zoom buttons. Both modes show the same
  bar; picking a tool of the other mode switches mode and tool in one click (the other mode's buttons are slightly
  dimmed). Diagram keeps its own annotation bar.
- **One key map** (no letter used twice; works from either mode and switches mode): V Select · B Brush (again: Raise →
  Lower → Flatten → Smooth) · G Slope · W Wall · P Pad · D Drive aisle · F Radius · E Sidewalk · K Lot · I Island ·
  H Home · M Shapes · L Draw · A Add point · U Push/Pull · Q Pitch · J Planting · T Tree · X Remove trees ·
  O Pond · S Swale · N Utility · C Demolish (remove buildings). Not in Walk, Present or Diagram.
- **One undo history**: Ctrl+Z / Ctrl+Y step back through changes in the order they were made across grading and
  sketching, switching to the mode of each change.
- **Brush**: the four brushes are one button; the kind is a 4-chip row at the top of its options (and `B` cycles).
- **Pond** button (Water): draws a pad that is already a detention pond. A pond whose bottom is typed sets the depth
  below ground that the next pond starts at (his figure, no default).
- **Grading under the Sketch**: once the site design has changes, Sketch shows the proposed contours, pads, ponds and
  walls (no handles) instead of the existing contours — the owner sees the pond while homes are placed.
- **Roads**: `Bends R` in a road's card rounds every bend with a circular curve of that centerline radius (blank =
  sharp; the corner points are kept, so blank puts them back). Intersections with curb returns already existed
  (Turn radius). Homes L / R / Both on a rounded road follow the curve.
- **Homes along a road** record the driveway length (back of curb to front wall); components "Driveway" (LF) and
  "Curb cut" (EA), off by default.
- **Utility structures**: Utility tool chips FH hydrant, WV valve, WM meter, MH manhole, CO cleanout, CI inlet,
  SMH storm manhole, TX transformer, LP light pole — click to place; card to retype / delete; each in the cost table.
  **FH reach** (his figure, blank = off): dashed reach circles, homes outside every hydrant's reach outlined red,
  "Hydrants n out" on the strip. Measured straight line to the home's centre.
- **Landscape areas**: the Planting tool draws a planting bed, lawn, patio / pavers, playground, dog park or
  community garden (chips before drawing, select in the card), each with its own colour, label and components
  (fence LF and gates for a dog park, pavers + base + edge restraint for a patio, …).
- **Impervious %** on the strip (roofs, paving, walks, patios drawn ÷ site area; overlaps not netted).
  Clicking it opens **C hard surface / C other / i (in/hr)** — his own figures — and the strip adds **Peak Q** =
  C·i·A (cfs, area-weighted C, A = site acres), the Rational Method as given in FHWA HEC-22; preliminary, feet
  sites only.
- **Proposed DXF** carries the Sketch on its own layers, draped on the proposed grade: A-BLDG-PROP (+TEXT "HOME TYPE
  A"), C-ROAD-CNTR, C-ROAD-EDGE, C-WALK, C-PRKG, L-PLNT-BED / L-PLNT-TURF / L-SITE-PAVR / -PLAY / -DOGP / -GRDN,
  L-PLNT-TREE, C-UTIL-WATR / -SSWR / -STRM / -POWR / -NGAS / -COMM (+TEXT, structures as small circles + code).
  Layer names follow the file's existing C-/L-/A- pattern; not checked against a CAD standard.
- **Image ▾** on the view bar: This view (the plan or 3D as shown — the former Diagram "Save image") or Print sheet
  (the former Existing-site "PNG map").
- **Less text in the UI**: removed or moved into hover tips — 3D / Walk key hints on the map, the lot card's
  "nearest the building — drag to move", Site design option hints (pad shape, pad north, slope mode, path), label
  sub-texts ("blank = ground…", "Alt+click…", "from where you start"), card notes (island radius, walk slope, flat
  shape, hand-edited, cut), status lines that gave instructions ("Type an elevation…", "Click Survey the site…",
  "Draw a new site boundary…"), empty states ("pick a tool and drag…", "use Slope, Wall or Pad").
- Strip: tighter cells, then a second row, when the numbers don't fit (Net was being cut off).
- Fixed: the strip used the home count as the unit system (`m.units`), so metric sites would have shown cy.

### Controls moved / removed (all functions still reachable)
| Control | Was | Now |
|---|---|---|
| Raise / Lower / Flatten / Smooth (R L F M) | 4 Site design buttons | Brush (B) + kind chips in its options; B cycles |
| Slope (Site design) | S | G |
| Swale | D | S |
| Remove buildings | B | C (label "Demolish") |
| Remove trees | X (label "Trees") | X (label "Remove") |
| Sketch Slope | S "Slope" | Q "Pitch" |
| Sketch Lot | P | K |
| Sidewalk | W | E |
| Planting | G | J |
| Mode switching for tools | side-panel tabs only | any tool on the map bar (tabs still there) |
| Earthwork Cut / Fill / Net cards | Site design panel | numbers strip (detail line kept) |
| Save design / Open design… | Site design › Save & export | project menu: Export site design / Import site design… |
| PNG map | Existing site export grid | Image ▾ › Print sheet |
| Save image | Diagram › Export image | Image ▾ › This view (its options stay in that step) |
| Clear (map control) | every mode | Existing site only |
| 3D / Walk key hints | text on the 3D view | 3D and Walk tab tips |

### Ease-of-use findings (owner-meeting run on the test site)
- Option C "add a pond and another row": before tonight Site design tab → P → drag → tick pond → type bottom →
  Sketch tab → H → drag (8 actions); now + → O → drag → type bottom → H → drag (6), 1.4–2.1 s scripted. A second
  pond now starts at the typed depth (one action fewer again).
- Cross-mode tool key: median 27–30 ms to switch mode + tool (scripted, software GL).
- Friction found and fixed tonight: the pond was invisible while placing homes (Sketch showed existing contours);
  the property card overlapped the wider bar; the bar covered the boundary Clear control and the 3D Proposed /
  Existing switch; Net cut off the strip; Ctrl+Z after switching mode undid the wrong thing.
- Still open: after placing a row of homes the last home stays selected and its card opens when the tool goes back
  to Select; homes on the inside of a tight curve sit closer than their spacing (spacing is along the centerline);
  the run-to-run lot count in the village scenario varies (503 / 340 spaces) with drag timing in the harness.

### Checks
- All 13 harness scenarios pass with no console errors (new: toolbar, roads, structures; tour now exports through
  Image ▾ in plan, 3D and print sheet).
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.87.2 on the synthetic site
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf; the empty Sketch adds nothing).
- Tour timings (ms, tonight vs night 1): mode-sketch 95–144 vs 115–130, block 672–768 vs 685–811, lot 469–573 vs
  606–709, pad 1314–1430 vs 1453–1541, 3D 1570–1641 vs 1635–1653, Walk 1791–2073 vs 1787.
- In-page medians (52–58 homes): metrics 5–6.5 ms (was 3–5; impervious area added, cached per change), take-off
  0.7–0.8, option switch 39–43 (was 31–38; same harness on v0.87.2 tonight gave 36–41), undo+redo 23–33, frame
  17–40 (software GL).
- Screenshots looked at: grouped bar in Sketch / Site design / 3D at 1600×950 and 1366×768, rounded road + walk,
  homes on a curve, structures + reach, landscape areas, runoff popover, strip.
- Not verified: live site with real USGS / imagery; Revit plugin round-trip; mobile; the new DXF layers opened in
  AutoCAD / Revit (checked only by reading the file).

### Ship
- Pushed to main (checks passed), v0.88.0 at `1a61f11`. The `nightly-2026-12-19` tag push was cut off by the
  session's git proxy and the API route is refused (HTTP 403), same as night 1. Rollback points: `a1a9174` (before
  tonight, v0.87.2) and `1a61f11`.

### Next
- Night 3: home selection/card noise after placing rows; homes on curves spaced at their own offset; swale → pond
  flow; utilities and structures in 3D; building pad (FFE + side slopes) on homes (overlap 1); research slice
  (city-builder road / zoning UX) — none done tonight.
- Parking: lot-by-lot assignment to home groups; wheel stops / striping LF from the actual layout.

### Needs Jacob
- Home type sizes, spacing and parking ratio per home are still placeholders until he gives the real ones.
- His unit-cost table (CSV `key,unit_cost`); new keys tonight: home.drive, home.curbcut, hydrant.each, valve.each,
  meter.each, manhole.each, cleanout.each, inlet.each, stormmh.each, transformer.each, light.each, lawn.*, pavers.*,
  play.*, dogpark.*, garden.* (Export CSV lists the exact keys).
- Runoff C values and design rainfall intensity, and the hydrant reach figure, are his to enter — none ship.
