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

## 2026-12-20/21 — night 3 (v0.88.1 → v0.91.0)
Run started 22:41 CST Dec 20 (04:41 UTC). Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Dimensions you can type into.** A selected item shows the length of its sides; click one, or `Tab`, and type (`24'-6 1/2"`,
  `24.5`, `24-6`, `,angle` on lines); `Tab` goes to the next side. On a line everything past the edited segment moves with it; a rectangle
  or L stays square; a rounded road is edited by its corners and keeps its curves. While dragging a rectangle, type `120,60` + Enter.
- **Dimension tool (`R`)**: click two points, then the line's place. Ends on corners / edges stay with the item; typing a new distance in
  its card moves the item at the second end (or resizes the edge). Shown in plan, 3D, images and the proposed DXF (C-ANNO-DIMS), can be hidden.
- **Grid (`Z`)** with typed spacing; **Copy** n @ distance, angle; **Offset** a line by a distance as a road, walk or any utility.
- **Rows of homes belong to their road**: type, spacing, setback and L / R on the road's card; drag, bend or widen the road, change the
  type, or draw another road or lot through it and the row lays out again, live. Moved or deleted homes leave their place open. On a
  curve the spacing is held where neighbours are closest. Offset lines follow their source the same way until edited.
- **Parking along a road**: 90° or parallel per side, in bays clear of corners, other roads and lots, with curbs; walks and homes move
  back behind it; counted as provided and in the take-off. Stall, aisle, island and accessible sizes can be typed per lot.
- **Grading that follows the sketch**: `Grade ≤ %` on a road (profile midway between the envelopes that keep to the limit, eased over
  ± 20 ft, tied to roads / lots it meets, level at a cul-de-sac) or a lot (fitted plane); **Pad** under a home (or all of a type) or a block —
  distance beyond the walls, elevation (blank = average grade), side slope. Cut / fill / net and 3D include them. They are derived from
  the Sketch, so they never appear as Site design features and undo with the Sketch.
- **Curbs in plan and 3D** by type, open at crossings, lots, returns and bays; walks carry around a cul-de-sac and stop at crossings, with
  curb ramps counted; no street apron at a cul-de-sac.
- **Utilities in 3D** and drawn over paving on plan; sewer / storm lines take inverts (start + end or slope) and show slope and cover against
  the proposed ground, red below his typed minimums (none ship).
- **Shared buildings** and `+` home types on the Home tool. Footprints are placeholders with no source.
- **Water**: To pond (acres inside the survey that drain to the ponds, steepest descent with fill-and-spill), and a lone pond's storage as
  inches over that area.
- **Image ▾ › Summary sheet** and **Fly** (3D). Images of the plan now include the proposed contours, pads and ponds (they were missing), and the
  aerial is only faded in the Diagram.
- **Cleaner cards**: a home's card is 216 px tall (was ~470); a road's shows the essentials; less-used settings are under More; the card opens on the
  side away from the selection. Home options are down to type, size, spacing and ▾. The strip uses the full width; Net sits beside Fill.
- The plan (homes, roads, lots) now shows under the grading tools in Site design — it used to vanish when a pond was being placed.

### Bugs found by using it
- A fast drag finished at the last mouse position the browser reported, not where the button came up: rows and lots came up short (this was
  the "503 / 340 spaces" variation logged on night 2). Fixed; the count is the same every run now.
- A click with a slightly moving hand nudged (and snapped) the item. Now 3 px before anything moves.
- Moving the end of a rounded road flattened its bend. Fixed by reshaping from the corners.
- Homes along a road could land on another road or a lot, or overlap at a sharp bend.
- An abandoned edit left a stray entry in the shared undo order.

### Controls moved / renamed (all functions still reachable)
| Control | Was | Now |
|---|---|---|
| Drive aisle (tool label) | Drive aisle | Road (same tool, `D`) |
| Roof form shortcut on a block | `R` | `Shift+R` (`R` is Dimension) |
| Road: turn radius, curb cuts, each bend, one way | road card | road card › More |
| Block: courtyard ring, step back; home: use, floors, roof | card | card › More |
| Home first floor | slider | typed number (± ft) |
| Home tool: parking per home, separation, turn | options row | options row › ▾ |
| Homes L / R / Both | places homes once | turns the side's row on or off |

### Ease-of-use run (scenario `meeting`, mouse and keys only, software GL)
Actions / scripted time including waits: road with bend, cul-de-sac, walk and 8 % limit 9 / 0.75 s · homes both sides (64) 2 / 0.4 s · parking along it
1 / 0.3 s · water main 8 ft off the centreline 5 / 0.4 s · community building + typed lot 6 / 0.75 s · pond 3 / 1.8 s · Option B, swing the road's end 4 / 1.3 s ·
Option C, swap the homes 2 / 0.4 s · compare 1 · back to A 1 / 0.5 s (numbers identical to before). On night 2 swinging the road meant deleting and
re-placing its homes by hand.
Still open: pads on steep ground step between neighbours with no wall; the numbers strip is two rows at three options plus every number; Site design's own
tools don't take the grid; a graded road's profile can't be edited point by point; the lot count tag covers small lots when zoomed out.

### Research
- TestFit's cut-and-fill page (read): solves early earthwork by recalculating cut / fill as a pad or parking changes. Our answer: the slope limit and the
  pad live on the road, lot or home itself, and the numbers tick on the strip.
- A Manor Lords forum thread on road snap points (read): players dislike snapping that forces odd shapes, can't be turned off, or grabs neighbouring points.
  Our answer: Alt skips snapping, a road never snaps to its own homes or mains, and a typed number always wins.
- Nothing copied. Sources: https://www.testfit.io/blog/how-to-calculate-cut-and-fill-volume ·
  https://steamcommunity.com/app/1363080/discussions/3/4355620303680191248/

### Checks
- All 21 harness scenarios pass with no console errors (new: dims, street, grading, rows, onstreet, shared, sheet, meeting); the ones touched by the last edits
  were run again after them.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.88.1 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- A proposed DXF with graded road, parking, pads, sewer and dimensions opens in ezdxf with 0 audit errors and the expected layers (not opened in AutoCAD / Revit).
- Independent numbers checked in the scenarios: walk around a bulb 1,897 sf, bend lengths, pad take-off, catchment on a tilted plane (1,600 nodes), inverts, homes' front walls from
  the centreline.
- In-page medians (58 homes, software GL; v0.88.1 the same night in brackets): metrics 2.5–5.7 ms (5.6), take-off 0.5–0.6 (0.6), option switch 30–37 (34), undo + redo 19–23 (18), frame
  16–34 (16). New: re-grading 45 pads + 2 roads + a lot 23–41 ms; dragging a road with ~48 homes and a main 26–34 ms a frame, worst ~110.
- One run on a metric site: grading and typed dimensions right. It showed two older errors, now fixed: the strip printed square feet as m², and road, lot and walk cards labelled feet as m.
- Screenshots looked at: cards, dimensions, street in plan and 3D, graded village, on-street parking, summary sheet, Fly, 1366 × 768.
- Not verified: the live site with real USGS / imagery (the page could not be opened from here), a real GPU, mobile, Revit plugin round-trip, summary sheet on paper, vertical curves
  (the road profile is eased, not designed to a K value).

### Ship
- Pushed to main in three steps (checks passed): v0.89.0 `d646268`, v0.90.0 `e72249e`, v0.91.0 `76ddef0`. The `nightly-2026-12-20` tag push was cut off by the session's git
  proxy, same as nights 1 and 2. Rollback points: `3f32ee6` (before tonight, v0.88.1) and `76ddef0`.

### Next
- Site design tools: grid, typed edge dimensions, and the same card side-switching.
- Services from mains to homes; hydrant / light spacing helpers; 45° / 60° and accessible spaces along a road.
- Retaining walls between stepped pads; editable road profile.
- Budget by phase; project file size.

### Needs Jacob
- Home types and shared-building footprints, spacing and parking per home are still placeholders.
- Unit costs, runoff C and i, hydrant reach, minimum pipe slope and cover, and grade limits are his to enter; none ship.
- New cost keys: home.pad, mass.pad, drive.ramp, drive.stalls, and community / laundry / mail / dumpster / shed / pavilion (.each .slab .pad .water .sewer .power).
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-21/22 — night 4 (v0.91.0 → v0.92.0)
Run started 22:41 CST Dec 21 (04:41 UTC). Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Services from mains.** A water, sewer, electric, gas or telecom line has a **Services** tick on its card: every home and shared building
  for which it is the nearest main of its kind (with Services on) gets a straight service from the main to its nearest wall. Lengths go into
  each building's components (water / sewer / electric / gas / telecom service line, LF) and the cost table; drawn on the plan, in 3D and in
  the proposed DXF (`C-UTIL-…-SVC`). The card reads "46 services, 1,380 ft". They follow every change (derived, nothing to redraw).
- **Structures along a line.** Copy · Offset on a road, walk or utility line now offers FH / WV / WM / MH / CO / CI / SMH / HW / TX / LP
  "every @": one every typed spacing along the line (first at half a spacing), on it or beside it at the typed offset. They keep their place
  along the line when it moves (hydrants on a main that follows a road follow both) until moved by hand. Spacing is his figure; none ship.
- **Phases.** Every item has a phase (chips beside Components on its card; a new number appears once the last is used). Rows of homes,
  parking along a road and offset mains take their road's or line's phase until given their own. The strip shows **Homes by phase** in phase
  colours; clicking it colours the plan by phase; with it on, new items go into the last phase picked. The cost table splits each line and the
  subtotal / contingency / total by phase; the CSV gets `phase.n` total rows (only when there is more than one phase, so single-phase CSVs
  are unchanged); the summary sheet lists phase totals under the total.
- **Earthwork, ponds, walls and swales in the cost table.** Cut and fill (cy, as the strip computes them — grid-based, no shrink / swell),
  haul-off / import (unticked), each pond (each, outlet structure, bottom seeding SF, perimeter fence LF unticked), Site design retaining walls
  (face SF, LF) and swales (LF). Tick them in or out in the cost table itself (kept with the project).
- **Cost table** grouped by kind with a subtotal per kind (and per phase).
- **Retaining walls at pad edges.** A pad's side slope typed as **0** (: 1) makes a wall all round the pad instead of a slope: card shows WALL,
  grading uses a near-vertical edge, wall length and face area (pad to the ground 2 ft outside — another pad counts at its own level) go into the
  components; drawn on the plan, as wall faces in 3D and in the DXF (`C-WALL-RETN`).
- **Parking along a road at 60° and 45°** (beside 90° and parallel): depth D·sin a + W·cos a from the curb, W / sin a along it, stalls lean with the
  traffic on their side; homes, walks and curbs move back as before. Geometry only — no code source for angles; stall W × D are the lot's.
- **Rain garden / bioretention** landscape area (media depth → media CY, mulch, plants, overflow structure; fabric and underdrain to tick / type)
  and a **headwall** structure.
- **One Select for both modes.** In the Sketch, Select on a pond, pad, wall or swale picks it in Site design (its editor opens); in Site design,
  Select on a sketched item picks it in the Sketch. Resizing the pond no longer needs the tab.
- **Grid in Site design.** `Z` (from either mode) turns on the Sketch's grid, and the points of pads, ponds, walls, slopes and swales land on it
  (`Alt` skips it; brushes stay free).
- **Compare** shows a small picture of each option's plan (click it to switch). Pictures are not saved in the project file.
- **Numbers strip**: right-click it to choose which numbers show (this browser only; Compare and the sheet keep them all). Click Homes / ac (or FAR)
  to type the **site area** (the parcel's acres) behind density, FAR, impervious % and Peak Q; blank = the surveyed area.
- **Project files are small**: the Site design's brush layer is written packed when mostly untouched (the test project: 2,776,905 → 7,981
  bytes); older files still open.
- **Smaller things**: the Site design pond / pad editor can no longer run off the right edge; while a feature's editor is open the tool's own
  options panel hides (it showed the same fields); typing straight after drawing a pad sets its elevation in the editor; the To-pond area no
  longer sticks at an old value after quick changes (it waited for one change, missed the next); small lots on screen show only their count;
  the toolbar goes to four columns on short screens (at 1366 × 768 Demolish was under the numbers strip and couldn't be clicked).
- **Less text in the UI**: the Layers panel's "Shown layers go into the preview, PNG & DXF" and the pad readout's "Shift to turn" moved into hover tips.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| "Shown layers go into…" note | Layers panel foot | Layers title tip |
| "Shift to turn" | status line while drawing a pad | Grading tip |
| Pad / pond tool options | always beside the toolbar | hidden while a feature's editor is open (Esc brings them back) |
| Pad elevation focus after drawing | tool options field | the new pad's editor |
| Grid `Z` | Sketch only | Sketch and Site design |
| Selecting a pond from the Sketch | Site design tab → click | Select → click |

### Ease-of-use run (scenario `meeting`, mouse and keys only, software GL; actions / scripted time)
Road with bend, cul-de-sac, walk, 8 % limit 9 / 0.74 s · homes both sides (64) 2 / 0.42 s · parking along 1 / 0.32 s · water main 5 / 0.51 s ·
**services to all 64 homes + hydrants every 300 ft 7 / 0.62 s (new)** · community building + lot 6 / 0.98 s · pond 3 / 2.15 s · Option B, swing
the road 4 / 1.57 s (hydrants stayed on the main, 0.00 ft off) · Option C, swap the homes 2 / 0.50 s · **Option D, bigger pond from the Sketch
4 / 1.34 s (new; before tonight it needed the Site design tab)** · compare 1 / 0.36 s · back to A 1 / 0.57 s (numbers identical, To pond included).
Friction found and fixed: pond editor cut off at the right edge; Select in the Sketch ignored the pond; Demolish unreachable at 1366 × 768;
To pond stuck at Option D's figure after going back to A; lot tags covering small lots; two panels with the same pond fields.
Still open: after a road swing the strip's cut / fill take ~0.2 s to settle (the graded road rebuilds on a short delay); Compare pictures show
the current selection's handles; services are straight runs (no routing round other buildings).

### Checks
- All 24 harness scenarios pass with no console errors (new: services, phases, padwall; added to: meeting, onstreet, pond, precision-design).
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.91.0 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Project file: saved, reopened in a fresh browser, every option's numbers the same (options scenario), at 7,981 bytes.
- Numbers checked in the scenarios: service lengths 19.5 / 40.5 ft (front walls 27.5 / 32.5 ft from the centreline, main 8 ft right), hydrants at
  ± 150 ft for 300 ft spacing on 600 ft, poles 16.0 ft off, 60° / 45° depth and homes behind, phase totals = (homes × price + paving) × 1.1,
  earthwork lines = strip cut / fill, rain-garden media = SF × 1.5 / 27, pad side snapped to 250 × 170 on a 10 ft grid.
- In-page medians, v0.92.0 vs v0.91.0 run side by side tonight (ms): metrics 2.6–6.4 vs 6.0–6.1, take-off 0.6–0.9 vs 0.6–0.7, option switch
  54–60 vs 47–64, undo + redo 24–34 vs 27–29, frame 19.5–19.9 vs 17–19 (one 47.7 during the full suite run); dragging a road with its rows 45 vs 53
  median. This machine ran slower than on night 3 for both builds.
- Screenshots looked at: services in plan, phase view, cost table by phase and by kind, pond costs, padwall plan / 3D / card, angled parking in 3D,
  pond pick from the Sketch, Site design grid pad, number picker, Compare pictures, 1366 × 768 toolbar.
- Not verified: the live site with real USGS / imagery, a real GPU, mobile, Revit plugin round-trip, the new DXF layers in AutoCAD / Revit
  (read back only by the harness), the summary sheet's phase rows on paper.

### Ship
- Pushed to main (checks passed), v0.92.0 at `bcf39ae` (17 commits, rebased on origin/main — nothing new there). The `nightly-2026-12-21` tag push
  was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–3. Rollback points: `06c2395` (before
  tonight, v0.91.0) and `bcf39ae`.

### Next
- Accessible spaces along a road (needs a source; PROWAG / local rules), swale ↔ pond sizing, editable road profile, setbacks from a parcel line.
- Services that bend round buildings; meters / cleanouts placed with services.

### Needs Jacob
- Home types and shared-building footprints, spacing and parking per home are still placeholders.
- Unit costs, runoff C and i, hydrant reach and spacing, light spacing, minimum pipe slope and cover, and grade limits are his to enter; none ship.
- New cost keys: home.wsvc / ssvc / esvc / gsvc / tsvc, home.rwall / rwlf (and the same on shared buildings), earth.cut / fill / export / import,
  pond.each / outlet / seed / fence, dwall.face / lf, swale.lf, rain.media / mediasf / fabric / mulch / plants / overflow / underdrain, headwall.each.
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-22/23 — night 5 (v0.92.0 → v0.93.0)
Run started 22:41 CST Dec 22 (04:41 UTC). Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Property line (`Y`, Site group of the toolbar, beside Demolish).** Drag a rectangle or click the corners; typed lengths / angles, Tab-typed
  sides and snaps work as for lots (snaps include the Existing site's parcel lines). **Parcel** in the tool's options, then a click inside a parcel,
  takes that parcel's whole outline. The card opens on its own with the **setback** focused; each edge can take its own under More (blank = the
  line's). The setback line shows dashed inside it. Buildings (homes, shared buildings, blocks) past the setback line, or outside every property line,
  turn red and count on the strip (**Setbacks n over / ok**, also in Compare and the summary sheet). **Rows of homes keep inside** the setback line
  (a home that would cross it is left out and the row fills back in when the road, line or setback moves); untick *rows inside* to let them run past.
  Its area becomes the **site area** behind Homes / ac, FAR, impervious % and Peak Q unless one is typed. Drawn in 3D (dashes on the ground) and in
  the proposed DXF (`C-PROP`, `C-PROP-SBCK`). No setback values ship.
- **Graded road: typed start / end elevations** (`EL S … E …` under Grade ≤). The profile reaches them as nearly as the grade limit allows; where it
  can't, the elevations used show in amber beside them. Blank = the profile's own (shown as the placeholder).
- **Bend elevations** (v0.93.1): a graded road's More has *Bend EL* for each bend, held the same way (placeholder = the elevation there now).
- **Road profile** in a graded road's card: existing ground (grey) and the road as graded (orange) from S to E, high / low elevations at the left.
- **Compare**: under each option's figures, its difference from the option on screen (+9, −73,228 …); rows that are the same in every option fade.
- **To pond** shows the right figure straight after switching options or undoing (it is remembered per ground and ponds); before, the previous
  option's acreage showed for ~0.5 s.
- **Compare pictures**: no selection handles, and the Site design layer is in every option's picture (Option A's used to differ by the mode it was
  taken in).
- **Toolbars** pick their columns from where they actually sit, Site design's bar included, and again when switching to 3D (in 3D the Site row was
  under the numbers strip at 1600 × 950).

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Demolish | toolbar group "Existing" | toolbar group "Site" (with Property) |
| Property line | — | `Y`, Site group; card: setback, rows inside, per-edge setbacks under More |
| Road end elevations, profile | — | road card under Grade ≤ (only when graded) |
| Road bend elevations | — | road card › More › Bend EL (only when graded) |

### Ease-of-use run (scenario `meeting`, mouse and keys only, software GL; actions / scripted time)
**Property line 1,400 × 700 by typed sides + 20 ft setback 8 / 0.40 s (new)** · road with bend, cul-de-sac, walk, 8 % 9 / 0.72 s · homes both sides (64)
2 / 0.34 s · parking along 1 / 0.28 s · water main 5 / 0.37 s · services + hydrants 7 / 0.58 s · community building + lot 6 / 0.96 s · pond 3 / 1.81 s ·
Option B, swing the road 4 / 1.47 s (**63 homes now, was 72: the swung end runs past the property line and its homes stay inside**) · Option C, swap
the homes 2 / 0.42 s · Option D, bigger pond 4 / 1.07 s · compare 1 / 0.39 s · back to A 1 / 0.66 s (To pond right at once). Same run at 1366 × 768: same
counts, all steps pass.
Friction found and fixed: no property line, so density and FAR ran over the whole 1,550 ft survey box (Homes / ac 1.2; 2.8 over the drawn 22.5 ac);
B's homes beyond any likely property counted as units; To pond showed the previous option's figure; Compare made you subtract by eye; a
selected road's handles in the Compare pictures; the 3D toolbar's last row under the strip.
Still open: the numbers strip wraps to a second row at 1600 px with four options and every number on (right-click to hide some); homes can't be
told apart from shared buildings in the setback count.

### Checks
- All 25 harness scenarios pass with no console errors (new: setbacks; added to: meeting, grading); meeting also at 1366 × 768. The scenarios touched
  after the full run (meeting, exports, setbacks, toolbar) were run again after the version bump.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.92.0 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: property line 400 × 300 = 120,000 sf (2.75 ac on the strip), typed side 450 → 135,000 sf; buildings over a 25 ft
  setback counted independently (16 of 38) = the app's count; east edge at 0 → 14; parcel outline 200 × 150 = 150,000 sf; typed road start EL held
  exactly at 8.00 %; blank goes back to the profile's elevation.
- In-page medians, v0.93.0 vs v0.92.0 alternated on this machine (ms): metrics 6.1–8.7 vs 4.9–7.7, take-off 1.0–1.5 vs 0.8–1.5, option switch 57–95
  vs 56–106, undo + redo 27–47 vs 28–42, frame 18–25 vs 23–25. A split timing of metrics showed the same spread for both builds (5.2–8.7 vs 5.4–7.7):
  machine noise, no measured slowdown.
- Screenshots looked at: property line and setback line in plan and 3D, red buildings over it, card, parcel pick, meeting Options A–D with the property,
  Compare with differences and cleaned pictures, road card with EL and profile (typed end out of reach → amber), 3D toolbar columns, toolbars at 1600 and
  1366 wide.
- Not verified: the live site with real USGS / imagery / parcels (the parcel pick ran on a stand-in parcel), a real GPU, mobile, Revit plugin round-trip,
  the new DXF layers in AutoCAD / Revit (read back only by the harness).

### Ship
- v0.93.1 (bend elevations) pushed after it: grading (typed bend 1.5 ft above the profile held within 0.07 ft at 8.00 %), meeting, roads, rows, street,
  onstreet, exports (hashes unchanged), toolbar, setbacks, options, padwall, services, phases, budget, pond, village, tour and sheet re-run, all passing.
- Pushed to main (checks passed), v0.93.0 at `3c10fb2` (13 commits, rebased on origin/main — nothing new there). The `nightly-2026-12-22` tag push
  was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–4. Rollback points: `6531d56` (before
  tonight, v0.92.0), `3c10fb2` (v0.93.0) and `8b51ed8` (v0.93.1).

### Next
- Dragging the profile on the card; vertical curves to a K value only with a cited source.
- Accessible spaces along a road (needs a source; PROWAG / local rules), swale ↔ pond sizing.
- Numbers strip: one row at 1600 px with four options.

### Needs Jacob
- Setbacks for the Hot Springs site (front / side / rear by zoning district) are his to enter; none ship. Parcel outlines are the Arkansas GIS Office
  layer, for reference, not a boundary survey.
- Home types and shared-building footprints, spacing and parking per home are still placeholders.
- Unit costs, runoff C and i, hydrant reach and spacing, light spacing, minimum pipe slope and cover, and grade limits are his to enter; none ship.
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-23/24 — night 6 (v0.93.1 → v0.94.1)
Run started 22:41 CST Dec 23. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Driveways on a road's rows of homes** (road card, beside *ft back*: **0-car / 1-car / 2-car**). Each home in the road's rows gets a drive from its
  front wall to the back of the curb, 9 ft wide per space (the usual starting stall width, not a code). Spaces **count as parking provided** where
  the drive is at least 18 ft long (usual starting stall length, not a code) and that side of the road has no parking along it (the drive would
  cross the stalls); a drive too short is still paved and drawn with an amber edge. Drive area counts in impervious %, in the take-off
  (`home.dwsf`, on by default), in plan, 3D and the proposed DXF (`C-PRKG-DRWY`). The road's readout says *n in drives · n short · n behind stalls*.
  In the owner meeting this took parking from **58 / 102 (red) to 120 / 102** in one action.
- **Accessible spaces along a road** (road card › More › *Accessible spaces (R211)*): the count from **PROWAG Table R211** (36 CFR 1190, final rule
  Aug 8 2023; 1–25 → 1 … 151–200 → 6, over 200 → 4 %) over that road's stalls, spread along them, blue in plan and 3D, added to the ADA count, and
  accessible signs in the take-off (`drive.adasign`). The hover tip says PROWAG is voluntary until an agency adopts it, residents-only spaces are exempt
  (R211.1 Exc. 1), and that R310 space / aisle dimensions and crosswalk placement are not drawn. Off by default.
- **Drag the road profile**: on a graded road's profile, dots at S, each bend and E drag up / down to set that elevation (the same field as typing it;
  Shift for fine steps; filled = set by you; double-click lets it go back). Undoable.
- **Home type per side**: in the road card, Shift+click a type for the left-hand row only, Alt+click for the right; with two types a small L / R shows
  which side has which (how-to in the hover tip only).
- **Numbers strip on one row at 1600 px with four options** (open since night 5): when tight, units move into the labels (CUT CY 8,339), long labels
  shorten (full label on hover), then the option buttons slim, and only then a second row. The full text is kept in `#ms-nums[data-text]` for the
  harness. *Blocks* now reads **Other bldgs**. **Open space %** added (every landscape area drawn ÷ site area; the hover says it is not a code
  definition) — also in Compare and on the summary sheet. Hovering Parking gives *lots · along roads · driveways — required*.
- **Fit the plan**: a button beside the zoom (+ − ⤢) and the **Home** key zoom to everything drawn — Sketch, property lines and Site design features —
  at a quarter zoom step; in 3D it frames the plan; **Present** now starts framed on the plan.
- **Fold the side panel**: `\` or the slim tab at the map's left edge hides the 400 px panel so the map takes the whole width (remembered in this
  browser). At 1600 px the map goes from 1200 to 1600 px wide.
- **Zoom / GPS controls in a row** in Site design and Sketch: the GPS locate button used to sit hidden under the grouped toolbar; it is now reachable.
- **Summary sheet**: the plan is framed on what's drawn (and the property lines) with a margin instead of the whole 1,550 ft survey box — the village
  fills the plan panel (scale bar 200 ft instead of 300 ft on the harness project).
- **Property line components** (to tick in): perimeter fence (LF = its perimeter), entry gate, entry sign / monument, boundary survey.
- **Sewer cleanout** on each home's drawn sewer service (`home.sco`).
- **Shared-building labels**: a shared building narrower on screen than its name shows its code (CB, LN…) so the label no longer covers the playground
  or lot beside it; selected, the full label.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Driveways | — (driveway LF only in the take-off) | road card, after *ft back*: 0-car / 1-car / 2-car |
| Accessible spaces along a road | — | road card › More (when the road has parking along) |
| Road elevations | typed only | typed, or drag the dots on the profile |
| Home type per side | both sides only | Shift / Alt + click a type in the road card |
| Fit the plan | — | ⤢ beside the zoom, `Home` |
| Side panel | always shown | `\` or the tab at the map's left edge folds it |
| Zoom + −, GPS | stacked (GPS under the toolbar) | in a row in Site design and Sketch (stacked in Existing site, as before) |
| Strip *Blocks* | label | *Other bldgs* |

### Ease-of-use run (scenario `meeting`, mouse and keys only, software GL; actions / scripted time)
Property line 8 / 0.47 s · road with bend, cul-de-sac, walk, 8 % 9 / 0.72 s · homes both sides (64) 2 / 0.35 s · parking along 1 / 0.30 s ·
**2-car drives 1 / 0.15 s (new)** · water main 5 / 0.39 s · services + hydrants 7 / 0.70 s · community building + lot 6 / 1.05 s · **playground 4 / 1.06 s
(new)** · pond 3 / 1.99 s · Option B, swing the road 4 / 1.44 s · Option C, swap the homes 2 / 0.64 s · Option D, bigger pond 4 / 1.12 s · compare 1 / 0.39 s ·
back to A 1 / 0.53 s · **fit the plan 2 / 0.58 s (new)**. Parking now **120 / 102 green** in A (58 / 102 red before drives); Open space 1.1 %.
Same run at 1366 × 768: all steps pass; the strip still takes a second row there with four options and every number on (only *To pond* wraps).
Friction found and fixed: parking red all meeting with no way to count the homes' own drives; village small in the corner of the plan with no way to
frame it but the wheel; the side panel taking a quarter of the screen in a meeting; strip wrapping with four options; the community building's label
hiding the playground drawn beside it; no Open space figure (it is in the target list); the summary sheet's plan showing mostly empty survey box.
Still open: home types can't be mixed within one side of a road; drives only for homes in a road's rows (not homes placed one by one); at
1366 px the strip wraps with four options.

### Checks
- All 27 harness scenarios pass with no console errors (new: driveways, layout; added to: meeting, grading, onstreet, setbacks, services). Run two or three
  at a time, `dims` and `setbacks` each failed once on typing timing under load and passed twice each when run alone; meeting also at 1366 × 768.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.93.1 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: 2-car drives at 20.5 ft (5 walk + 0.5 + 15) = 2 spaces and 369 sf each, impervious up by the same; drives behind
  parking along don't count; 10.5 ft drives hold none; R211 count for 31 stalls = 2 (and signs 2); profile drag sets el0 and the graded start meets it
  within 0.06 ft; Open space = landscape sf ÷ 22.5 ac; perimeter fence 1,400 lf on a 400 × 300 line; cleanouts = homes with a sewer service.
- In-page medians, v0.94.1 run alone twice (ms): metrics 3.4–5.0, take-off 0.6–1.1, option switch 40–59, undo + redo 25–30, frame 17–32; v0.93.1 vs
  v0.94.0 alternated earlier tonight: option switch 50–51 vs 50–59, undo + redo 27–28 vs 22–23, frame 16–35 vs 18–42 (machine noise). Dragging a road with
  its rows: 30–41 ms median (v0.93.1) vs 40–42 (v0.94.0).
- Screenshots looked at: drives in plan (2-car, short / amber), strip at 1600 and 1366 with four options, Fit result, zoom / GPS row, folded panel,
  profile dots after a drag, R211 stalls in 3D, compact CB label beside a playground, summary sheet before / after framing, Present in 3D.
- Not verified: the live site with real USGS / imagery / parcels, a real GPU, mobile, Revit plugin round-trip, the new DXF layer in AutoCAD / Revit
  (read back only by the harness), the sheet on paper, fractional zoom after Fit on real map tiles (stand-in tiles only).

### Ship
- Pushed to main (checks passed): v0.94.0 at `378c328`, then v0.94.1 at `e5826f9` (rebased on origin/main — nothing new there). The
  `nightly-2026-12-23` tag push was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–5. Rollback points:
  `4af390b` (before tonight, v0.93.1), `378c328` (v0.94.0), `e5826f9` (v0.94.1).

### Sources
- PROWAG final rule, Table R211: Federal Register 88 FR 53604 (Aug 8, 2023), https://www.govinfo.gov/content/pkg/FR-2023-08-08/html/2023-16149.htm
  (effective Sept 7, 2023; "voluntary until adopted by other agencies"); also https://www.access-board.gov/prowag/scoping.html

### Next
- Home types mixed within one side (every n-th home, or by hand without the row resetting it).
- Drives for homes placed one by one beside a road; drive width per type.
- Strip on one row at 1366 px with four options.
- Vertical curves only with a cited K source; swale ↔ pond sizing only with a cited method.

### Needs Jacob
- Whether the village's internal roads are public right-of-way (PROWAG R211 would apply once adopted) or private (residents-only spaces are exempt);
  the R211 option is off by default.
- Drive width (9 ft per space) and the 18 ft minimum length are usual starting figures, not code; his figures can replace them later.
- Setbacks, home types and shared-building footprints, spacing and parking per home are still placeholders; unit costs, runoff C and i and the
  other limits are his to enter; none ship. New cost keys: home.dwsf, home.sco, drive.adasign, bound.fence / gate / sign / survey.
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-24 — night 7 (v0.94.1 → v0.95.0)
Run started 22:41 CST Dec 24. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Mixed home types within a road's rows** (open since night 6). In the road card, **Ctrl+click** (Cmd on a Mac) a type to add it to the rows,
  which then alternate (A B A B…); Ctrl+click it again to take it out. Under **More › Pattern**, type the order, one letter per home: `AAB` puts a B
  every third home. **`-` is an open lot**: `AAAA-` gives clusters of four with a gap. The rows are spaced for the widest type in the pattern, so
  any type fits any place, and each home keeps its front wall on the setback line. A home retyped by hand keeps its type until the pattern
  changes. A plain click (or Shift / Alt + click for one side) goes back to one type. Saved in the project, undoable.
- **Drives for homes placed on their own** (open since night 6): the home card has 0-car / 1-car / 2-car for a home that is not in a road's
  rows. The drive runs straight out from whichever wall faces the nearest road (within 200 ft) to that road, 9 ft per space. Spaces count as parking where the drive
  is at least 18 ft long (the same usual starting figures as the road's drives, not a code). With *all* ticked, every home of that type placed
  on its own gets the setting. Counts in parking, impervious %, take-off (`home.dwsf`), plan, 3D and DXF (`C-PRKG-DRWY`).
- **Setback per building type** (open since night 5): Home tool ▾ › **SB**, for a home type or a shared building. The type's own distance from
  the property line, on every edge, replaces the property's setbacks in the Setbacks check and for rows of homes. Blank = the property's
  setbacks. None ship.
- **Drive width per home type**: Home tool ▾ › **Drive** (ft per car) for a home type; blank = 9 ft. Applies to that type's drives in rows and on
  their own (area and take-off follow; the space count doesn't change).
- **Home mix by type**: once a plan has two or more home types, the Homes number's hover reads *by type: A 29 · B 27*, and Compare and the
  summary sheet get a *Home mix* row (no difference figure on that row).
- **Numbers strip on one row at 1366 px with four or five options and every number on** (open since night 5). Before it wraps, pairs share a cell
  (Cut · fill, Floor sf · FAR, Parking · ADA, Det. cf · pond ac, worse state of the two shown), then the type gets smaller and three or more
  option chips sit 2 × 2. Clicking the Floor · FAR cell still opens the site area.
- **Hover tips near the bottom open above their anchor.** Before, the Option tip opened over the strip and blocked the `+` button (found in the
  meeting run: a click on `+` timed out under it).
- **Compare**: each difference sits beside its figure instead of under it. The whole table fits at 1366 × 768 with no scroll (the To pond row
  was hidden below the fold before).
- **A new option goes at the end of the strip**: before, Option E landed between A and B.
- **Faster drawing**: within one draw, each solid's derived data and the map transform are worked out once instead of once per vertex. Option
  switch ~60 → ~36 ms, undo + redo ~30 → ~10 ms, one road-drag move with its rows 25.5 → 12.7 ms of script (CPU profile).
- Settings: three how-to / explanatory lines moved into hover tips (colour swatches, hosted data refresh, local imagery catalogs). The GPS-walk
  note stays, because hover tips don't open on touch screens and that dialog is used on a phone.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Mixed types in a row | — (one type per side) | road card: Ctrl / Cmd + click a type; More › Pattern |
| Open lots in a row | — (delete homes by hand) | `-` in the pattern |
| Drive for a home on its own | — | home card, beside *all n* |
| Setback by building type | — | Home tool ▾ › SB |
| Drive width by home type | — (9 ft per space) | Home tool ▾ › Drive |
| Home mix | left panel list only | also Homes hover, Compare, sheet |
| New option position | after the current one | at the end |
| Settings hints (swatches, hosted data, imagery catalogs) | paragraph | hover tips |

### Ease-of-use run (scenario `meeting`, mouse and keys only, software GL; actions / scripted time)
Property line 8 / 0.48 s · road with bend, cul-de-sac, walk, 8 % 9 / 0.93 s · homes both sides (64) 2 / 0.39 s · parking along 1 / 0.29 s · 2-car drives
1 / 0.15 s · water main 5 / 0.41 s · services + hydrants 7 / 0.59 s · community building + lot 6 / 0.78 s · playground 4 / 0.87 s · pond 3 / 2.11 s ·
Option B, swing the road 4 / 1.37 s · Option C, swap the homes 2 / 0.50 s · Option D, bigger pond 4 / 1.11 s · compare 1 / 0.34 s · back to A 1 / 0.59 s ·
fit the plan 2 / 0.57 s · **Option E, mix B into A's rows 4 / 0.93 s (new; 56 homes, A 29 · B 27)**. Same run at 1366 × 768: all steps pass, strip on
one row with five options.
Friction found and fixed: the Option hover tip covered the strip and blocked `+`; Option E placed between A and B; Compare needed a scroll for its
last row; strip on two rows at 1366 px; no way to vary home types along a row (or leave gaps for green space) without hand edits; homes placed
one by one had no drives; a shed or dumpster enclosure had to meet the homes' setback.
Still open: Site design edits (a pond's elevation, a pad) take ~90 ms each, most of it in Site design's own tie-in rebuild (`design.js` `_auto`).
A drive goes straight out from the wall facing the road, so a home well off to one side of a road's end gets a drive square to that wall, not
angled to the road.

### Checks
- All 28 harness scenarios pass with no console errors (new: mix; added to: meeting, driveways, setbacks). Run three at a time, `dims` failed once
  on typing timing and `utilities` once on a refused local-server connection; both passed when run alone. After the version bump: meeting (1600 and
  1366 × 768), mix, driveways, setbacks, exports, toolbar, options, sheet and layout re-run, all passing.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.94.1 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: AB / AAB / AAAA- sequences along both rows; spacing 30 ft = widest type (B, 20 ft) + 10; open lots 52 ft = two
  places of 26; a hand-retyped home stays C after the road moves; a home on its own 50 ft from the road centre: drive 50 − 12 (half depth) − 12
  (half road) = 26 ft (25.9 measured), 2 spaces, 466 sf, parking +2; turned 90°: 50 − 8 − 12 = 30 ft (29.9) off the side wall, ending at the road edge; type setback 10 ft: 14 over by an independent count = the app's 14 (16 at the
  property's 25 ft), blank goes back to 16; 12 ft per car on a 2-car drive 25.9 ft long = 622 sf.
- In-page medians (ms), alternated v0.94.1 / before the draw change / v0.95.0: option switch 38–51 / 48–67 / 18–37, undo + redo 20–30 / 30–39 /
  7–13, metrics 2.4–3.2 / 2.3–7.8 / 2.4–6.0, take-off ~1 for all. The *frame* figure read higher on v0.95.0 (41–52 vs 20–34) because the
  debounced work after the faster undo test now lands inside the frame test; measured 1.5 s later it is the same (19.3 vs 19.7). Road drag in
  `rows` (rAF intervals, noisy): 46–64 vs 38–49 on v0.94.1, while a CPU profile of the same drag shows the script per move halved (12.7 vs 25.5 ms):
  not settled which way the frame figure moves on a real GPU.
- Screenshots looked at: A B rows and the road card, the pattern under More, open lots, a home on its own with its drive, the strip at 1366 with four
  options (before / after each squeeze step), Option E in plan, Compare at 1366 × 768 with inline differences.
- Not verified: the live site with real USGS / imagery / parcels, a real GPU, mobile, Revit plugin round-trip, the sheet on paper, Cmd+click on a Mac
  (tested Ctrl+click in Chromium on Linux).

### Ship
- Pushed to main (checks passed): 12 commits after `4ab1e51` (rebased on origin/main — nothing new there); v0.95.0 at `cd46a32`, then the turned-home
  drive and drive width per type up to `95c9a91` (still v0.95.0). The `nightly-2026-12-24` tag push was cut off by the session's git proxy and the API
  route is refused (HTTP 403), same as nights 1–6. Rollback points: `4ab1e51` (before tonight, v0.94.1), `cd46a32`, `95c9a91`.
- Late in the run a hover-tip edit left an unescaped apostrophe in `js/tips.js` that stopped the app loading; every harness run caught it (the
  page never started) and it was fixed before the push. `node --check` on the file had passed it (it doesn't parse the file as a module);
  modules are now checked with `node --input-type=module --check < file`.
- Harness note: a run that crashes leaves its local `http.server` running, and later runs that pick the same random port can load a stale or
  deleted folder (`ERR_CONNECTION_REFUSED`, or the app never starting). Stray servers were stopped before the final runs.

### Next
- A typed drive angle for a home on its own.
- Site design edit time (~90 ms): the tie-in rebuild in `design.js`.
- Vertical curves only with a cited K source; swale ↔ pond sizing only with a cited method.

### Needs Jacob
- Setbacks by building type (accessory structures vs homes) are his to enter from the zoning code; none ship.
- Home types and shared-building footprints, spacing, drive width (9 ft per space unless he types one per type) and the 18 ft drive length are still placeholders, not code.
- Unit costs, runoff C and i, hydrant reach and spacing, light spacing, minimum pipe slope and cover, and grade limits are his to enter; none ship.
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-25 — night 8 (v0.95.0 → v0.96.0), first night on the Dec 25 direction
Run started 22:41 CST Dec 25. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated.

### What changed
- **Protected trees** (A). In the Trees tool (X), **Alt+click** a tree, or **Alt+drag** along a row, to protect it (Alt again releases). A
  protected tree is never removed by grading or parking paving. Its drip line (the crown drawn) is dashed green, and turns red, filled, when
  anything the plan builds is inside it: a home or building, a pad, a road, parking, a drive, a walk, a utility line or service, or a grade
  change. The sweep takes every crown within ~5 px of the cursor's path. One undo step; saved with the option and the project. Shown in plan,
  on the 3D ground and in the proposed DXF (`L-PLNT-TREE-PROT`, `-HIT`). The tool button reads *Trees* now (it was *Remove*).
- **Trees leads the strip**: existing trees kept / on the site, green while every protected tree is clear, red when one is reached; the hover
  names what reaches it (*Road*, *Home A*, *grade change*…). Open space moved up beside it. Yield numbers keep their place after these
  (right-click still picks what shows). Compare and the summary sheet carry both.
- **View tool** (A), Landscape group: drag from a spot toward what it should look at. Rays across the fan stop at the first building, tree
  (new, or existing and kept) or rise of ground above the line from the eye to the ground at the ray's far end; the open part is tinted, the
  blocked part dashed grey, the share open on the plan, in its card and on the strip (*Views*, the average). Card: angle, length, bearing (typed),
  eye height (blank = 5.5 ft, an assumed standing eye height, not from a standard — said so in the hover). DXF `L-ANNO-VIEW`. A view follows
  the timeline year (buildings not yet built don't block; trees at that year's size).
- **Siting a single home against the slope** (A). The Home tool's ghost carries a tag: the ground's fall under the footprint and its slope
  across the width ↔ and depth ↕. **`0`** turns the home along the contours (width across the fall line) before you click; with a home on its
  own selected, `0` turns it (undoable). The home card reads the same fall / slopes.
- **Rows of homes folded** (A): in the road card, the Homes buttons and the spacing / setback / drive row sit under **Homes ▸**, closed for a
  road with no rows, open for one that has them (and once opened it stays open).
- **Building types that repeat** (B). Editing a type's width × depth in the Home tool now resizes every placed copy, on its own or in a road's
  rows, each keeping its centre and turn; before, only homes placed afterwards changed. New in the Home tool ▾: the type's **floors, roof
  shape and pitch**, followed by every copy. A home on its own can be ticked **own** in its card: type edits leave it. Type edits are one undo
  step; home and shared-building types are now part of each option and the project's plan (before, they were global across options).
- **One timeline, first cut** (C). A **Year** cell on the strip (once there are phases, tree growth figures or service lives): click it for a
  slider (0–60), a typed year, *now*, and the year each phase is built (phase 1 = 0 unless typed; a phase with no year counts as built). At a
  year, what isn't built yet is veiled on the plan, and planted trees take their size for that year from the tree card's **Planted ⌀** and
  **grows ft / yr** (his figures; none ship) up to the crown ⌀; in 3D the height scales with the crown. The hover: homes built by then.
- **Service lives and replacements** (C). The cost table has a **life** field (years) beside each unit cost; CSV export adds `life_years`, and
  import reads it. None ship. Under the Year popover, a row of bars shows what is replaced in each year 0–60 (from its phase's year, every
  life), by cost where priced, else by count; click a bar to show that year; the Year hover reads *that year: n replaced ($…)*.
- **Utilities for concept decisions** (D): a utility line's card names the protected trees whose zone it crosses (in red) and the length it runs
  through each landscape area (*through meadow 322 ft*).
- **Landscape concept areas** (E): Planting tool types **Meadow**, **Woodland edge** and **Gathering space** (hard surface), each with its own
  components (seed mix, blanket, mown edge / trees, mulch, groundcover / paving, base, seating, shade, lighting; no costs), in Open space,
  plan and DXF (`L-PLNT-MDOW`, `L-PLNT-WOOD`, `L-SITE-GATH`).
- **Tool options open at the top of the toolbar** instead of beside the tool's button: the Home tool's bar used to sit across the middle-left of
  the map (with ▾ open it ran the full width), where clicks meant for the site landed on it.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Homes along a road (type buttons, L / R / Both, spacing, setback, drives) | road card, always shown | road card › Homes ▸ (open when the road has rows) |
| Remove trees tool | toolbar *Remove* | toolbar *Trees* (same key X; Alt protects) |
| Tool option bars | beside each tool's button | at the top of the toolbar |
| Trees, Open space on the strip | Open space after Impervious | first two cells |
| Type width × depth | homes placed after | every copy (own homes excepted) |
| View, Year, life, own, planted ⌀ / growth, 0 (turn along contours), type floors / roof | — | new |

### Ease-of-use run
Owner meeting as before (`meeting`, developer path, mouse and keys): property line 8 / 0.50 s · road 9 / 0.81 s · **homes 3 / 0.50 s (one more:
opening Homes ▸)** · parking along 1 / 0.25 s · drives 1 / 0.15 s · main 5 / 0.43 s · services + hydrants 7 / 0.60 s · community + lot 6 / 0.84 s ·
playground 4 / 0.84 s · pond 3 / 2.04 s · B swing road 4 / 1.26 s · C swap type 2 / 0.45 s · D bigger pond 4 / 1.00 s · compare 1 / 0.39 s · back to A 1 /
0.60 s · fit 2 / 0.52 s · E mix 4 / 0.90 s — all passing.
New site-first run (`concept`; 24 stand-in trees, since the harness has no lidar): protect a row 2 / 1.06 s (8 trees) · view from the gathering
spot 2 / 0.90 s · lane 5 / 0.25 s · 8 homes by hand along the contours (hover, 0, click each) 18 / 1.0 s · Option B, one home into a drip line 4 /
0.29 s (Trees red, *Home A* on the hover) · compare 1 / 0.19 s · back to A 1 / 0.28 s.
Friction found and fixed: the sweep only took crowns directly under the cursor (3 of 8 in a row); the Trees tool said *Remove* and protection had
no place; automatic rows were the first thing in the road card; nothing showed how a home sits on the slope before placing it; type size edits
reached only homes placed later and weren't undoable; the Home tool's option bar covered the map where homes were being placed (clicks fell on
it); adding the View tool to the Site group widened the toolbar to three columns (moved to Landscape, back to two).
Still open: Compare shows the Trees state by colour only (how many protected trees are reached is on the hover); the view fan looks at the
ground at its far end, so a one-storey home in front of a rising slope doesn't block it (geometrically right, but a distant-view target
height may be wanted); the existing-tree layer isn't redrawn for trees injected after a survey (harness only).

### Checks
- All 36 harness scenarios pass with no console errors (new: trees, views, siting, types, concept, timeline, landscape; changed: meeting opens
  Homes ▸; `run.js` opens that fold for the older scenarios, as for a user who opened it once). Run three at a time, `budget`, `dims` and
  `setbacks` timed out once under load and passed alone; `structures` and `village` failed on the three-column toolbar (clicks under the Home bar)
  and passed after the View tool moved. After the version bump: exports, meeting, concept, toolbar, trees re-run, passing.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.95.0 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: protected zone = crown radius; a road / a home / a grade change inside it named on the hover; a protected
  tree survives a click and the road's grading; tree 6 ft + 1.5 ft / yr = 13.5 ft at year 5 and capped at its 30 ft crown at year 20; phase 2 at
  year 8: 2 of 4 homes at year 5, 4 of 4 at 20; life 10 yr: replacements at 10, 20 … 60 (phase 1) and 18, 28 … 58 (phase 2), $200 at year 20 for
  two homes at $100; a line across a 322 ft meadow reads 322 ft; `0` leaves 0.01 % across the width (6 % before); type width 16 → 22 ft on 32
  copies, the own home 16, centres unchanged, undo back to 16; a typed view of 90° × 600 ft at bearing 0 points due north 600.0 ft.
- In-page medians (ms), v0.95.0 / v0.96.0 alternated: metrics 6.3 / 5.9, 5.9 / 6.2 · take-off 0.8 / 0.8, 0.7 / 1.3 · option switch 32.8 / 31.2,
  32.5 / 32.4 · undo + redo 10.9 / 9.9, 10.9 / 8.8 · frame 16.2 / 17.7, 21.5 / 25.8 — same within noise.
- Screenshots looked at: protected rings green / red in plan and on the 3D ground, the strip with Trees first, the view fan (blocked by ground,
  then typed), the fall tag and a home turned along the contours, the Home option bar at the top, the Year popover with phase years and
  replacement bars, veiled phase-2 homes, meadow / woodland / gathering areas, Compare with Trees and Views.
- Not verified: real lidar trees on the live site (the harness has none; trees were injected), a real GPU, mobile / touch (Alt+drag has no touch
  equivalent yet), the Revit plugin, the new DXF layers in AutoCAD / Revit, the sheet on paper, Cmd on a Mac.

### Ship
- Pushed to main (checks passed): 15 commits after `63d100a` (rebased on origin/main — nothing new there), v0.96.0 at `aa9887c`. The
  `nightly-2026-12-25` tag push was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–7. Rollback
  points: `63d100a` (before tonight, v0.95.0), `aa9887c` (v0.96.0).

### Sources
- None new tonight. The 5.5 ft eye height is an assumption (said so in its hover), not a sourced figure.

### Next
- (B) porch / decks, FFE and components per type; a type editor card of its own.
- (C) Year in 3D (phasing), lifespans for components / MEP by building type (his figures), replacement CSV by year.
- (D) capacity and length per phase per line; (E) concept areas on the summary sheet; touch equivalent for Alt+drag protect.

### Needs Jacob
- Service lives, tree growth figures and unit costs are his to enter; none ship.
- Whether the protected zone should be the drip line (as built) or a radius from trunk size (needs a cited method and a trunk size per tree;
  lidar gives crowns, not trunks).
- Eye height for views (5.5 ft assumed until he types one).
- His professional-control rule in his own words (see NIGHTLY.md; the text never reached the file).

## 2026-12-26 — night 9 (v0.96.0 → v0.97.1)
Run started 22:41 CST Dec 26. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`830ad35`); the add_repo tool was not offered in this session.

### What changed
- **Home types carry more (B).** In the Home tool ▾ (the type editor), for the type selected: **Name** (side list, cost table, hovers; the
  letter stays on the plan), **FF** (first floor above average grade; every copy follows, homes ticked *own* keep theirs; a type FF clears
  per-home values on its copies), **Porch** and **Deck** depth (ft, full width: porch on the wall facing the nearest road — its own road
  for a home in a row — deck on the back). Porches and decks are drawn in plan and 3D, go to the proposed DXF (`A-BLDG-PRCH`,
  `A-BLDG-DECK`), count in the take-off (`home.porchsf`, `home.decksf`), are veiled by year with their home, and count inside a protected
  tree's zone. Porches count as impervious (roofed); decks don't. All undoable, saved with the option. None of the figures ship.
- **Systems per home type (B/C).** Home tool ▾ › **Systems**: name the components / MEP a home of the type has, comma-separated (roof,
  HVAC, water heater…). Each becomes a cost-table line under *Type A systems* (`sys:A.hvac`), one per home of the type, split by phase.
  Service life and cost are typed there (his figures, CSV in / out; the import now reads these keys), and the Year's replacement bars
  follow. No lives or costs ship.
- **Replacements as CSV** (C): a CSV button beside the replacement bars (Year popover): year, key, item, quantity, unit, cost.
- **3D follows the year** (C): at a year, homes, buildings, lots, roads, walks, planting, porches, utilities and structures of phases not
  yet built are left out of 3D (they were veiled in plan only). Exports to Revit / CAD still carry every phase whatever year is shown.
  The summary sheet's title names the year when one is shown.
- **≈ along the contours** (A): a toggle in the Home tool's bar. On, each home turns to lie along the contours wherever it is hovered or
  clicked, so a site-first placement is one click per home (was hover, `0`, click). The turn (for `0` too) now levels the footprint's width:
  the centre's slope is the first guess, then the turn within ±45° with the least slope across the width wins (on curved ground the centre
  slope alone left up to 4 % across the width).
- **Protect toggle in the Trees tool** (A): a click or drag protects / releases with it on, the same as Alt; for touch screens.
- **Trees cell counts the hits**: *24 / 24 · 1 hit* on the strip and in Compare (Compare showed it by colour only).
- **View: what it looks at** (A): the View card's *Looking at* height (ft up at the far end; blank = the ground). A distant ridge or
  tower stays open over a near rise.
- **Drive angle** for a home on its own: home card **∠** (±60°) once it has a drive; sides run at the angle, it still ends at the road,
  area stays width × distance (open since night 7).
- **Utility card: served by phase** (D): for a line with services, *Ph 1: 43 homes · Ph 2: 3 homes (+ n other)*; type a demand per
  home (gpd water / sewer, kVA power, cfh gas — his figure, none ship) and each phase shows its total and the line *in all*.
- **Summary sheet** (E): a *Landscape* table (area and share of the site by type: meadow, lawn, beds…). The 3D view now gives up height
  and the table rows tighten so options, landscape and the whole budget fit; before, with options listed, the budget's contingency and
  total fell off the bottom of the page.
- **Tool option bars wrap inside the map**: at 1366 px the Home tool's bar with ▾ open ran off the right edge (floors, roof, setback and
  everything after them could not be reached). The bars now wrap in groups and stop short of the Layers panel.
- Status line after protecting trees read "8 trees protected · 8 protected." — now "… · 8 protected in all."

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Type name, FF, porch, deck, systems | — (FF per home, "all n" in the home card) | Home tool ▾ (FF per home still in the home card) |
| Along the contours | `0` before each click | `0` still; ≈ toggle in the Home tool bar |
| Protect trees | Alt+click / Alt+drag | also the Trees tool's Protect toggle |
| Replacements CSV | — | Year popover, beside the bars |
| View target height | — | View card, *Looking at* |
| Drive angle (home on its own) | — | home card ∠ |
| Demand per home | — | utility card (lines with services) |
| Tool option bars | one row, ran off the map edge | wrap in groups inside the map |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, mouse and keys; actions / scripted time): property line 8 / 0.45 s · road 9 / 0.82 s · homes 3 / 0.45 s ·
parking along 1 / 0.25 s · drives 1 / 0.15 s · main 5 / 0.42 s · services + hydrants 7 / 0.61 s · community + lot 6 / 0.75 s · playground 4 / 0.68 s ·
pond 3 / 1.91 s · B swing road 4 / 1.26 s · C swap type 2 / 0.36 s · D bigger pond 4 / 1.01 s · compare 1 / 0.27 s · back to A 1 / 0.49 s · fit 2 / 0.48 s ·
E mix 4 / 0.74 s · **F porches on type A 7 / 0.62 s (new)** — all passing.
Site-first (`concept`): protect a row 2 / 1.0 s · view 2 / 0.70 s · lane 5 / 0.23 s · **8 homes by hand along the contours 12 actions / 0.80 s (was
18: ≈ on, eight clicks, ≈ off)** · Option B into a drip line 4 / 0.23 s (*24 / 24 · 1 hit*) · compare 1 / 0.21 s · back to A 1 / 0.26 s.
Friction found and fixed: the Home tool's ▾ bar ran off the right edge at 1366 px; three clicks per home to site it along the slope; the
centre-slope turn left 4 % across the width on curved ground; the sheet dropped the budget total when options were listed; the protect
status line repeated itself; Compare gave no count of protected trees hit.
Found: the type editor edits the type selected in the Home tool — after Ctrl+clicking B into a row, the selection is B, so the meeting
step has to click A first (now also reachable from any home's card: Type ▸).
Still open: Site design edits (pond / pad) still ~90 ms (design.js `_auto`
re-grades every road and lot tie-in on each edit). The ▾ fields wrap as groups; "ft / car" and "Fl" can land side by side.

### Checks
- All 38 harness scenarios pass with no console errors (new: porch, systems; added to: meeting, concept, trees, views, siting, types,
  timeline, services, sheet, driveways). Run three at a time, `dims` failed once each round on typing timing and passed alone (as on
  nights 7–8). After the version bump: exports, systems, porch, toolbar, meeting re-run, passing.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.96.0 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: 38 homes × 16 ft × 8 ft porch = 4,864 sf (take-off and impervious +4,864), × 10 ft deck = 6,080 sf,
  every porch nearer the road than its home; HVAC on 3 type-A homes (one in phase 2 at year 8), life 15 yr at $100: bars at 15, 23, 30, 38,
  45, 53, 60, $200 in year 30, CSV first row `15,sys:A.hvac,…,2,EA,200`; 46 homes × 150 gpd = 6,900 gpd, split 43 / 3 → 6,450 / 450;
  type FF 2 ft raises every copy's base 2.00 ft, the own home 0; three ≈ clicks leave 0.00 / 0.03 / 0.07 % across the width; drive at 30°:
  sides at 60° to the wall, 466 sf before and after; a 300 ft target opens a view from 81 % to 100 %; 3D at year 5 shows 2 of 4 homes,
  exports 4; meadow 19,500 sf and lawn 18,000 sf on the sheet's table.
- In-page medians (ms), v0.96.0 / v0.97.0 alternated: metrics 5.5 / 5.5, 6.2 / 5.8 · take-off 0.7 / 0.7, 0.7 / 0.8 · option switch 29.6 / 28.5,
  29.4 / 28.0 · undo + redo 7.5 / 9.9, 6.9 / 6.2 · frame 37.6 / 18.8, 16.1 / 17.8 — same within noise.
- Screenshots looked at: porches and decks along a row, the Home tool bar at 1366 (before: off the edge; after: wrapped), the Trees tool
  options with Protect, the cost table with *Type A systems*, the summary sheet with Landscape and the full budget, concept B with
  *1 hit*.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, mobile / touch (the Protect toggle is meant for it; not run on
  a touch device), the Revit plugin, the new DXF layers in AutoCAD / Revit, the sheet on paper, Cmd on a Mac.

- **Type ▸ on the home card** (v0.97.1): opens the Home tool's type editor on that home's type, so editing a type no longer depends on which
  type the Home tool last had (the friction noted in the meeting run).

### Ship
- Pushed to main (checks passed): v0.97.0 at `8cfd2a7` (21 commits after `830ad35`; origin/main had nothing new), then Type ▸ and v0.97.1
  (exports, types, porch, toolbar, meeting, driveways, siting, systems re-run after the bump, passing). The `nightly-2026-12-26` tag push
  was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–8. Rollback points: `830ad35` (before
  tonight, v0.96.0), `8cfd2a7` (v0.97.0). The live site could not be opened from this session (host not allowed), so the deploy itself is
  not verified.

### Sources
- None new tonight. No lives, costs, demands or growth figures ship; porch and deck counting as impervious / not is a drawing
  convention chosen here (roofed porch, slatted deck), not from a standard.

### Next
- (C) plant growth by species only with a cited source.
- Site design edit time (~90 ms): limit the tie-in re-grade to items near the edit.
- Vertical curves and swale ↔ pond sizing only with cited methods.

### Needs Jacob
- Systems' service lives and costs, demand per home (gpd / kVA / cfh), porch / deck depths and type first floors are his to enter; none ship.
- Whether a porch should count as impervious (as built: yes; decks no).
- Carried over: protected zone as drip line vs. a trunk-size radius (needs a cited method), eye height for views (5.5 ft assumed), his
  professional-control rule in his own words.

## 2026-12-27 — night 10 (v0.97.1 → v0.98.0)
Run started 22:41 CST Dec 27. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`30c0df1`); the add_repo tool was not offered in this session.

### What changed
- **Folded toolbar** (A): `|` or the small tab on the bar's lower right edge folds the grouped map toolbar to icons only (names and keys stay
  in the hover tips), in Sketch and Site design. At 1366 × 768 the bar goes from 216 × 604 px to 78 × 538 px; in 3D it no longer covers a
  fifth of the scene. Remembered per browser (localStorage, wrapped in try/catch). Tools still pick by click and key.
- **Woodland edge with trees** (E): the woodland card's *Trees* count spreads that many trees evenly inside the area (a Halton sequence: the
  same spots every time, max 600), with crown ⌀ / height / form (blank: 25 ft and the Tree tool's height rule) and planted ⌀ + ft / yr for the
  Year. Drawn in plan (darker crowns that read on the woodland fill), 3D, the proposed DXF (`L-PLNT-TREE`), counted in the take-off
  (`woodland.trees`) and they block views like any tree.
- **Plant species palette** (C): the Tree tool's options carry a species row (— / names / +). A species holds name, form, mature crown ⌀ and
  height, planted ⌀ and growth ft / yr — all his figures, none ship. New trees take the species picked; a tree's or woodland's card (and a
  road's street trees) can be set to one. A species' figures win over the item's own (those fields grey out); editing the species moves every
  tree of it; 🗑 deletes the species and its trees keep their sizes. CSV out / ⇪ in (`name, form, crown_ft, height_ft, planted_ft,
  growth_ft_yr`; a name already there is updated). Saved with each option, undoable.
- **Path surfaces** (E): the Sidewalk tool's options and a walk's card pick concrete (the sidewalk as before), asphalt, pavers, gravel, mulch,
  boardwalk or mown path. Each has its colour in plan / 3D, its own take-off lines (`gravelpath.surface`, `boardwalk.rail`…; keys without
  underscores so the cost CSV import reads them) and its name in the side list. Mulch and mown paths are left out of impervious area; the
  others count — a drawing convention chosen here, stated in the hover tip, not from a code.
- **Street trees** (E): road card *Trees @ n o.c.*, set back from the pavement edge (blank: the walk width + 3 ft, a drawing convention),
  both sides / left / right, species. From half a spacing in, skipping other roads (their half width + 3 ft), the cul-de-sac bulb, and the drives
  to the road's homes (3 ft clear). They follow the road when it moves, are veiled by year with it, count in the take-off (`drive.trees`),
  plan, 3D, DXF and views.
- **New trees** on the summary sheet's Landscape table, and the Trees cell's hover counts woodland and street trees too.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Toolbar fold | — | `|` or the tab on the bar's edge |
| Woodland trees, crown, height, form, growth | — (count only in components) | woodland card |
| Species | — | Tree tool options (row + fields + CSV); tree / woodland card; road card |
| Walk surface | concrete only | Sidewalk tool options; walk card |
| Street trees | — | road card (under Walk) |
| Tree tool crown ⌀ | its own bar | same bar, now with the species row |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, run alone at the start of the night on v0.97.1; actions / ms): property line 8 / 456 · road 9 / 721 · homes
3 / 378 · parking along 1 / 259 · drives 1 / 141 · main 5 / 324 · services + hydrants 7 / 522 · community + lot 6 / 628 · playground 4 / 740 ·
pond 3 / 1,651 · B swing road 4 / 1,258 · C swap type 2 / 368 · D bigger pond 4 / 1,033 · compare 1 / 223 · back to A 1 / 527 · fit 2 / 448 ·
E mix 4 / 779 · F porches 7 / 527. On v0.98.0 it passes with the same steps (times when run three at a time on two cores are about double and
not comparable).
Site-first (`concept`): protect 2 / 950 · view 2 / 648 · lane 5 / 200 · 8 homes by hand 12 / 614 · B into a drip line 4 / 251 · compare 1 / 218 ·
back to A 1 / 266, then **new: street trees on the lane 4 actions (46 trees) · woodland edge with 30 trees 10 · gravel trail 8**.
Found: the full toolbar covers about a fifth of the map at 1366 × 768 (folded now); a woodland edge looked the same with or without trees and
3D showed it as flat paint; trails could only be concrete sidewalks; growth had to be typed tree by tree; a woodland's tree count could only be
typed in its components; woodland tree crowns first drew green-on-green and could not be seen at site scale (fixed: darker crown, light rim,
2.5 px minimum).
Seen in the run: the street trees along the lane took the gathering spot's view from 24 % to 0 % on the strip the moment they went in — the
plan tells you right away, but there is no way yet to leave a gap in a row of street trees.
Rebuild time measured tonight: a full Site design `rebuild()` on the meeting plan is ~32 ms (`_auto` ~30 ms of it), so the ~90 ms noted on
night 9 is not in `rebuild()` itself; not chased further.

### Checks
- All 43 harness scenarios pass with no console errors (new: fold, woodland, paths, streettrees; added to: concept, sheet). Run three at a
  time, `dims` failed on typing timing and passed alone (as on nights 7–9); `setbacks` failed once while files were being edited mid-run
  and passed on the next full run. After the version bump: exports, toolbar, meeting, concept, woodland, streettrees re-run, passing.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.97.1 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: 40 woodland trees all inside, nearest-neighbour spacing min 31 ft / mean 52 ft, 40 DXF circles,
  `woodland.trees` 40; crown 30 → r 15; planted 6 + 2 / yr at year 5 → 16 ft; species 40 ft on a placed tree and 40 woodland trees (41), edited to
  30 ft → all 41 at 30; species growth 8 + 3 / yr at year 4 → 20 ft; deleting the species keeps 30 ft; street trees on a 600 ft road at 40 ft o.c.
  from 20 ft in → 15 a side less the one at a joining road = 29, 20.5 ft from the centreline (12 + 0.5 + 5 + 3); left only 10 ft back → 15 at
  22.5 ft; moved 50 ft → follows; 46 homes with 2-car drives → 0 trees inside a drive; a gravel path → mulch drops impervious 9,982 → 4,849 sf.
- In-page medians (ms), v0.97.1 / v0.98.0 alternated: metrics 4.9 / 3.3, 5.1 / 5.1 · take-off 0.9 / 1.0, 0.9 / 1.1 · option switch 31 / 23.7,
  29.9 / 28.8 · undo + redo 9.9 / 9.3, 8.8 / 12.1 · frame 42.1 / 40.6, 34.1 / 19.1 — same within noise.
- Screenshots looked at: folded bar (plan), woodland trees in plan and 3D, the woodland card, the Sidewalk tool with Gravel, street trees in
  plan, the concept plan and 3D with street trees, woodland and trail, the summary sheet with New trees.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, touch, the Revit plugin, `L-PLNT-TREE` circles for woodland /
  street trees in AutoCAD / Revit, the sheet on paper, Cmd on a Mac, the fold state in Safari private mode.

### Ship
- Pushed to main (checks passed): v0.98.0 at `33d6910` (4 commits after `30c0df1`; origin/main had nothing new). The `nightly-2026-12-27`
  tag push was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–9. Rollback point: `30c0df1`
  (before tonight, v0.97.1). The live site could not be opened from this session, so the deploy itself is not verified.

### Sources
- None new. No species, sizes, growth rates or costs ship. The 25 ft default crown is the Tree tool's existing default; the street-tree
  setback (walk + 3 ft), 3 ft clearances, and which path surfaces count as impervious are drawing conventions chosen here, named in the tips.

### Next
- A gap in a row of street trees (skip a stretch or a single tree) — the view case above.
- Plant growth defaults by species only with a cited source per species.
- Vertical curves and swale ↔ pond sizing only with cited methods.

### Needs Jacob
- His species list (sizes, growth) — the palette and CSV are ready; none ship.
- Whether gravel and boardwalk should count as impervious (as built: yes; mulch and mown: no).
- Street-tree setback default (walk + 3 ft as built).
- Carried over: protected zone as drip line vs. a trunk-size radius (needs a cited method), eye height for views (5.5 ft assumed), whether a
  porch counts as impervious, his professional-control rule in his own words.

## 2026-12-28 — night 11 (v0.98.0 → v0.99.1)
Run started 22:41 CST Dec 28 (04:41 UTC). Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The
repo was already cloned in the workspace and level with origin/main (`4a8a932`); the add_repo tool was not offered in this session.

### What changed
- **Slope layer** (A): Layers ▸ Ground & aerial ▸ *Slope* shades the ground in six classes — under 2 %, 2–5 %, 5–8.33 %, 8.33–15 %, 15–25 %,
  over 25 %. Breaks 2 % and 5 % from the 2010 ADA Standards 403.3 (cross slope 1:48, running slope 1:20) and 8.33 % from 405.2 (ramp 1:12);
  15 % and 25 % are drawing conventions — all named in the hover tip. It reads the proposed grade wherever that is shown (Site design, Sketch
  over a graded design, 3D *Proposed*), else the existing ground, and follows grading edits (at most every 200 ms). Drawn on the plan under the
  design and the Sketch, and on the 3D ground; a legend sits by the scale bar (hover a colour: that class's share of the ground). Off by default;
  not in exports. The Site design readout under the cursor now also gives the slope there (`… · 14.2 % slope`).
- **Gaps in street trees** (E, the view case from night 10): with the Tree tool, a click on a street tree takes it out of its row; the gap shows
  as a dashed ring while the Tree tool is on, and a click on the ring plants it back. Undoable, saved with the plan (`stree.skip`, by side and
  slot, so gaps stay put when the road moves). The road card gets *views* (leave out every street tree whose crown reaches a view fan — the spots
  show as blue rings) and *n gaps ×* (plant every clicked gap back). The woodland card gets the same *views* box; the take-off counts the trees
  left.
- **Walks** (A / E, new): each home's walk to the nearest **parking** (a lot, a bay along a road, or its own drive = 0) and the nearest
  **commons** (community building, pavilion, gathering space, playground, community garden, dog park). It goes along the sidewalks, trails and
  roads where there are any (lines joined where they cross or where an end comes within 30 ft of another line), from the home to its nearest
  point on a path, along it, then across to the target — straight across when the target is nearer than the nearest path. Built by the year
  shown, like everything else. Shown: a *Walk P … ⌂ …* row on the home card; the routes drawn dashed (blue parking, gold commons) with their
  lengths while a home is selected; the same live on the Home tool's ghost before a home is placed; *To parking* / *To commons* (farthest
  home, average in the hover) in Compare and on the summary sheet, and on the strip once ticked in its right-click list (they start off there,
  so the strip still fits one row at 1366 px); a click on either selects the farthest home. Only measured lengths — no limit or target ships.
- **Porch faces** (B): per home type in the Home tool ▾ (`→ road` / `→ commons`): the porch goes on the wall nearer the commons instead of the
  road (the deck opposite). For pocket-neighbourhood layouts around a shared green.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Slope layer + legend | — | Layers ▸ Ground & aerial ▸ Slope; legend by the scale bar |
| Slope under the cursor | — | Site design readout |
| Street tree gap | — | Tree tool: click a street tree / its ring |
| Keep views clear | — | road card (street trees) and woodland card: *views* |
| Plant gaps back | — | road card: *n gaps ×* |
| Walks | — | home card row; plan while selected; Home tool ghost; Compare, sheet; strip by right-click |
| Porch faces | road only | Home tool ▾ type editor: → road / → commons |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, run alone at the start on v0.98.0; actions / ms): property line 8 / 431 · road 9 / 630 · homes 3 / 347 ·
parking along 1 / 222 · drives 1 / 135 · main 5 / 313 · services + hydrants 7 / 482 · community + lot 6 / 467 · playground 4 / 515 · pond 3 /
1,561 · B swing road 4 / 931 · C swap type 2 / 310 · D bigger pond 4 / 873 · compare 1 / 238 · back to A 1 / 400 · fit 2 / 426 · E mix 4 / 711 ·
F porches 7 / 398 (the pond and option steps include fixed waits in the scenario). Same steps pass on v0.99.1; walks on that plan (56 homes) take
~0.6 ms after a change; farthest home to the commons 701 ft.
Site-first (`concept`, v0.98.0 alone): protect 2 / 631 · view 2 / 447 · lane 5 / 204 · 8 homes by hand 12 / 488 · B into a drip line 4 / 230 ·
compare 1 / 183 · back to A 1 / 229 · street trees 4 / 183 · woodland 10 / 499 · gravel trail 8 / 223; **new tonight (v0.99.1, run alone
earlier in the night): views kept clear 4 / 262 (Views 0 % → 24 %) · one street tree out 3 / 154 · slope layer 2 / 240 · gathering space 5 /
390 · a home's walk 3 / 154 (⌂ 113 ft along the lane).**
Found: (1) the street trees closing the view had no answer (fixed: *views* box, gaps); (2) the steepness of the ground could only be read from
contour spacing — on this synthetic site 47 % of the ground is 8.33–15 %, which the contours don't say at a glance (fixed: Slope layer and
shares); (3) the "gathering spot" in the concept meeting was only a view point, so nothing said how far the homes were from it or from
parking (fixed: walks; the scenario now draws a gathering space); (4) after drawing an area it stays selected and its edge dimensions sit over
small homes nearby — a click meant for a home opened the dimension box instead (needed Esc first). Not changed: the dimension labels are the
click-to-type precision feature; noted for a later look.

### Checks
- All 44 harness scenarios pass with no console errors (new: streetgaps, slope, walks; added to: concept, meeting). In the first full run
  `dims` failed on typing timing with three running at once and passed alone (as on nights 7–10); the final full run on v0.99.1's files passed
  all 44.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.98.0 on the synthetic site with an empty Sketch
  (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c / 9098e3c68bbf).
- Numbers checked in the scenarios: street trees 30 → one click 29 (take-off 29) → ring 30 → undo / redo 30 / 29; *views* removed exactly the
  5 trees whose 25 ft crowns reach the 30° × 320 ft fan (independent wedge test) and the view went 18 % → 100 %; woodland of 40 with *views*
  → 14 left, take-off 14; slope at the site centre 14.17 % drawn in the 8.33–15 % colour, a level pad drawn flat, class shares add to 100 %;
  walks straight-line equal to an independent point-to-polygon distance (to 0.01 ft) for three homes, along a path equal to a hand
  calculation (to the path + along + across: 360.3 / 177.3, 240.4 / 299.8, 120.4 / 419.1 ft); a lot in a later phase is not parking at an
  earlier year; porches of all three homes moved to the wall facing the commons; the farthest home selected by a click on To commons.
- In-page medians (ms), v0.98.0 / v0.99.1 alternated: metrics 4.4 / 4.5, 4.2 / 4.5 · take-off 0.7 / 0.6, 0.6 / 0.6 · option switch 23.9 / 22.2,
  21.6 / 20.4 · undo + redo 7.2 / 5.1, 5.3 / 6.6 · frame 27.9 / 27.5, 28.1 / 25.5 — same within noise.
- Screenshots looked at: slope layer on the existing ground, in Site design under a pad, and in 3D; the legend; street-tree gaps and the view
  fan with rings; a selected home's walks (straight and along a path); the Home tool ghost's walks; the concept plan with slope, gathering
  space and a home's walk.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, touch, the Revit plugin, the sheet on paper, Cmd on a Mac, the
  slope layer over a polygon (masked) survey, walks on a site with many crossing roads (tested: one path, one lane).

### Ship
- Pushed to main (checks passed): v0.99.0 at `882f18b`, then v0.99.1 at `471aed9` (origin/main had nothing new). Between them `1f5c8bd` was
  on main for a few minutes without its version stamp (the bump commit was missed and added right after). The `nightly-2026-12-28` tag push
  was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–10. Rollback point: `4a8a932` (before
  tonight, v0.98.0). The live site could not be opened from this session (the fetch needed a permission no one was there to give), so the
  deploy itself is not verified.

### Sources
- 2010 ADA Standards for Accessible Design, 403.3 (walking surface running slope not steeper than 1:20, cross slope not steeper than 1:48)
  and 405.2 (ramp running slope not steeper than 1:12) — the slope layer's first three breaks; text checked tonight on the U.S. Access
  Board's copy, chapter 4: https://www.access-board.gov/ada/chapter/ch04/
- Looked at for cited growth defaults by species, not used: USDA Forest Service Urban Tree Database (McPherson, van Doorn, Peper 2016,
  PSW-GTR-253; data RDS-2016-0005) — growth equations by species and climate region. Which region covers Hot Springs and the coefficients were
  not checked tonight, so nothing ships from it. https://research.fs.usda.gov/treesearch/52933 · https://www.fs.usda.gov/rds/archive/Product/RDS-2016-0005
- No costs, sizes, growth rates or walk limits ship. The 30 ft join distance for paths and the 15 % / 25 % slope breaks are drawing
  conventions chosen here, named in the tips.

### Next
- Dimension labels of a selected area covering nearby small objects (finding 4).
- Plant growth defaults by species only with a cited source (the Urban Tree Database above is a candidate once its region and coefficients are
  checked).
- Vertical curves and swale ↔ pond sizing only with cited methods.

### Needs Jacob
- Whether walks should count walking across open ground or only along paths (as built: along paths, straight when the target is nearer than
  the nearest path), and which buildings count as commons (as built: community building and pavilion; mail kiosk and laundry not).
- Slope classes: the 15 % and 25 % breaks are conventions; his own breaks if he uses others.
- Carried over: his species list, gravel / boardwalk as impervious, street-tree setback default, protected zone as drip line vs. a trunk-size
  radius, eye height for views (5.5 ft assumed), porch as impervious, his professional-control rule in his own words.

## 2026-12-29 — daytime, with Jacob (v0.99.1 → v0.100.0): Planning tab
- **Planning**: a slim bar under the four tabs. Same drawing as Sketch (inside the app both are mode `sketch`; `dz.plan` says which toolset),
  its own colour, backdrop and banner. A project saved on Planning reopens there. Selection and view stay when switching between the two.
- **Sketch bar 27 → 14 tools**; Planning has 13.

| Tool | Sketch | Planning |
|---|---|---|
| Select, Dimension, Shapes, Radius, Lot, Road (named Drive in Sketch), Sidewalk, Planting, Tree | yes | yes |
| Draw, Push/Pull, Pitch, Add point, Island | yes | by key |
| Home, Property, View, Utility | by key (View has no key) | yes |
| Brush, Slope, Wall, Pad, Pond, Swale, Trees, Demolish | by key | by key — on the Site design bar as before |

- Every key still works from every one of these tabs and goes to the tab that has the tool. Site design's bar is unchanged.
- A drive's card in Sketch leaves out Homes, Park and Trees @ unless that road already has them; all rows show in Planning.
- Checks: all 45 harness scenarios pass (new: planning; 14 scenarios now start on Planning; toolbar reads the Site design bar). Looked at:
  both bars, both cards, 1366 × 768, the classic style, phone width. Not verified: a real GPU, touch, the Revit plugin panel.

## 2026-12-29 — night 12 (v0.100.0 → v0.101.0)
Run started 22:41 CST Dec 29. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`9a5f15e`, the daytime Planning tab); the add_repo tool was not offered.

### What changed
- **Group selection** (Planning, Sketch and wherever Select is on): **Shift+click** homes, shared buildings, shapes, trees, view spots,
  planting / landscape areas, lots, islands, paths, roads, utility lines and structures to put them in a group (again takes one out);
  **Shift+drag a box** over open ground to add everything whose centre is inside. A click on open ground or Esc ends the group. The group:
  - drags as one (drag any member; Shift = straight; **Alt+drag = a copy**), a live `length < angle` tag beside it;
  - **arrows nudge 1 ft** (Shift 10 ft), **[ ]** turn 15°, **Del** deletes, Ctrl+Z / Ctrl+Y as one step each;
  - its card: what is in it (*4 selected · 3 homes · 1 tree*), **Copy** (20 ft over; the copy becomes the group), 🗑, **Move** by a typed
    `20<90` (length < angle as when drawing: 0° east, counter-clockwise), **Turn** ↺ / ↻ 15° or typed degrees about the centre of its
    extent, **Homes A B C** (retype every home in it, each keeps its centre and turn), **Phase**, ▸ More: **copies at a spacing**
    (n copies, each `120<0` further on; the group then holds the original and every copy);
  - its **totals**: floor area of its buildings and — only once he has entered unit costs — the cost of everything in it at his costs with
    his contingency, *n unpriced* for lines with no cost of his.
  - Homes in a road's rows don't join on their own (they follow their road); a road in the group brings its rows along (they re-lay as it
    moves) and deleting the group deletes them with it. Two plain blocks Shift+clicked still give join / intersect / cut, as before.
- **A length typed right after a move** (one item or a group): type `30` (or `30<90`) and Enter straight after the drag, and the move
  becomes exactly that far — the same way, or the typed angle. Same undo step as the drag. Starts on 1–9 or `.` (0 keeps turning a home
  along the contours); ends at the next click or Esc.
- **Dimension labels no longer steal clicks** (finding 4 of night 11): when a selected item's edge dimension sits over a home, another
  building, a tree, a structure or a view spot, a click there selects that item; Tab still opens the dimensions.
- **Parking-ratio notice shortened**: the side panel's sentence *Required spaces use example ratios — no verified code for this site.
  Set ratios* is now one amber link *Required spaces: example ratios ▸* (same action); the full sentence is its hover tip.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Group | — | Select: Shift+click / Shift+drag a box; group card; arrows, [ ], Del, Alt+drag |
| Typed length after a move | — | type + Enter right after a drag |
| Edge dimension under a small item | click opened the dimension | click selects the item; Tab opens the dimension |
| Example-ratios notice + Set ratios | sentence + link in the side panel | one amber link; sentence in its tip |
| Shift+drag on the map (Leaflet box zoom) | zoomed to a box in every tab | Sketch / Planning: the group box; other tabs unchanged |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, v0.100.0 at the start; actions / ms): property line 8 / 509 · road 9 / 734 · homes 3 / 408 · parking
along 1 / 285 · drives 1 / 143 · main 5 / 356 · services + hydrants 7 / 526 · community + lot 6 / 625 · playground 4 / 641 · pond 3 / 1,869 ·
B swing road 4 / 1,110 · C swap type 2 / 398 · D bigger pond 4 / 975 · compare 1 / 265 · back to A 1 / 477 · fit 2 / 467 · E mix 4 / 692 ·
F porches 7 / 502 (pond and option steps include fixed waits). Planning tab looked at: both bars, the road card at 1366 px.
Found: (1) **moving a cluster of hand-placed homes** — the owner's most likely ask once homes are placed by hand (Dec 25 direction) — took
one select + drag per home, never exact (fixed: group, typed move; site-first meeting Option C *slide the east cluster 30 ft east* is now
4 actions / 488 ms with all four homes exactly 30.00 ft over and Option A untouched); (2) no way to repeat a cluster (a pocket of homes
around a green) except home by home (fixed: Copy / copies at a spacing); (3) a dimension label over a small home took the click (fixed);
(4) the side panel's example-ratios sentence was explanatory text (shortened); (5) at 1366 × 768 the Site design Pad panel (shape,
elevation, side slopes) covers the left of the site while drawing — it folds with its − button; not changed tonight.
Group timings (`group`, 1366 × 768): Shift+click four items 221–279 ms · drag the group 339–383 ms · box over a road, 6 homes, 2 trees
408–534 ms (each including the scenario's fixed waits).

### Checks
- All 46 harness scenarios pass with no console errors at 1600 × 950 (new: group; added to: concept). In the parallel run `dims`, `phases`
  and `pond` failed on timing with three running at once and passed alone (as on nights 7–11). At 1366 × 768 everything passed except
  `precision-design`, which also fails on v0.100.0 at that size: its first click lands on the Pad panel (a harness geometry issue).
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to v0.100.0 / night 11 (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c /
  9098e3c68bbf).
- Numbers checked in the scenarios: every member of a dragged group moved by the same vector (to 0.01 ft); typed `50` after the drag → 50.000
  ft along the drag's direction, one undo back to the start; `20<90` → (0.000, 20.000) ft; arrows → (1.000, −10.000); typed turn 90.00°
  with member spacing kept; retype to B keeps every centre; group floor area 1,680 sf = footprints × floors computed separately; with costs
  of 2 per unit and 10 % the card's $3,725 = the app's whole take-off for phase 2 (only the group is in phase 2) × 2 × 1.1; copies at
  100 ft → 6 new homes at +100 / +200 ft, group of 12, one undo; a road's 124 row homes stay out of a box and move 30.00 ft with their road;
  the click test for dimension labels fails on the old behaviour and passes on the new.
- In-page medians (ms), v0.100.0 / v0.101.0 alternated: metrics 5.7 / 5.6, 5.2 / 6.2 · take-off 0.7 / 0.6, 0.6 / 0.8 · option switch
  29.2 / 29.4, 21.1 / 30.3 · undo + redo 6.6 / 6.5, 6.7 / 7.5 · frame 23.1 / 37.5, 38.9 / 37.9 — same within noise.
- Screenshots looked at: the group card (homes + tree), a box over a road with its rows, the concept plan's Option C with the cluster selected.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, touch (no Shift on a touch screen: the group is keyboard +
  mouse only), Cmd on a Mac, the Revit plugin, the group in the 3D view (Shift+click works there; the box is plan only).

### Ship
- Pushed to main (checks passed): v0.101.0 at `fe3547f` (3 commits after `9a5f15e`; origin/main had nothing new). The `nightly-2026-12-29`
  tag push was cut off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–11. Rollback point: `9a5f15e`
  (before tonight, v0.100.0).

### Sources
- None new. No costs, sizes or rates ship; the group's cost appears only from his cost table.

### Next
- A touch way into the group (a toggle on the Select tool, like Protect on the Trees tool).
- Plant growth defaults by species only with a cited source (Urban Tree Database still to be checked for region / coefficients).
- Vertical curves and swale ↔ pond sizing only with cited methods.

### Needs Jacob
- Whether deleting a road on its own should also delete its rows of homes (as before tonight: they stay as homes on their own; deleting a
  road in a group takes its rows with it).
- Carried over: walks along paths vs. open ground and which buildings count as commons, slope breaks, his species list, gravel / boardwalk
  as impervious, street-tree setback default, protected zone as drip line vs. a trunk-size radius, eye height for views (5.5 ft assumed),
  porch as impervious, his professional-control rule in his own words.

## 2026-12-30 — night 13 (v0.101.0 → v0.102.1)
Run started 22:41 CST Dec 30. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`af0a770`); the add_repo tool was not offered.

### What changed
- **Vertical curves on a graded road** (road card ▸ More, shown once *Grade ≤* is set): **K ≥ crest / sag** — K = horizontal length per
  1 % change of grade. The placeholder is the least K the profile has now (faint); a typed K lengthens the eased curves until both are met.
  Where a typed K can't be met (a typed elevation, a cul-de-sac or the grade limit in the way) the K reached shows in amber beside it.
  Blank = eased over ± 20 ft as before. No K values ship (hover tip says so). Saved with the plan, undoable.
  - The profile's easing now runs past each end at the end grade, so the first and last 20 ft are eased like the middle (before, the ends
    kept a sharp break). A graded road's end elevations move by a few hundredths of a foot (grading scenario: E 590.05 → 590.00).
  - Limitation: the curves lengthen evenly along the whole road (the tightest spot sets the length), so a high K adds earthwork everywhere,
    not only at the tight crest or sag.
- **Road profile shows grades**: the grade from one dot to the next (S, bends, E, as graded) written over each stretch where there's room.
- **Group on touch screens**: the Select tool gets a **Group** toggle beside the toolbar after the first touch (hidden for mouse + keyboard,
  which have Shift). On: a tap adds or takes out, dragging any member moves all of it (one undo), a tap on open ground keeps the group,
  turning it off ends the group.
- **Site design tool options compact** (finding 5 of night 12): label beside its control, short labels (*Side slopes* `3:1 · 33%`,
  *Shape*, *Elevation*, *Removed by grading*, *Show removed*, *High side*); the long wording moved to hover titles. The Pad panel is ~80 px
  tall instead of ~235 at 1366 × 768. The Pond tool no longer shows the elevation box (a pond ignored it; its bottom is typed in its card).
- Earthwork card: *Preliminary — grid-based, no shrink/swell* moved from the card text into the Earthwork hover tip. Trees status no longer
  repeats itself (*8 trees protected · 8 protected in all* → *8 trees protected*).

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| K ≥ crest / sag | — | road card ▸ More (graded roads) |
| Group (touch) | Shift only | Select tool's Group toggle (after a touch) |
| Side-slope option wording (steep / mowable / gentle) | in the option text | ratio and % only |
| Tree auto-removal / show-removed wording | long labels | short labels, full text in hover titles |
| Pond tool elevation box | shown, no effect | hidden for ponds (pads keep it) |
| Earthwork caveat | card text | Earthwork hover tip |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, v0.101.0 at the start; actions / ms): property line 8 / 362 · road 9 / 508 · homes 3 / 354 · parking
along 1 / 212 · drives 1 / 139 · main 5 / 318 · services + hydrants 7 / 474 · community + lot 6 / 460 · playground 4 / 509 · pond 3 / 1,538 ·
B swing road 4 / 1,032 · C swap type 2 / 295 · D bigger pond 4 / 948 · compare 1 / 233 · back to A 1 / 407 · fit 2 / 409 · E mix 4 / 706 ·
F porches 7 / 527 (pond and option steps include fixed waits). Site-first meeting (`concept`, 1366 × 768): protect 2 / 617 · view 2 / 449 ·
lane 5 / 192 · homes by hand 12 / 486 · B into a drip line 4 / 210 · compare 1 / 170 · back 1 / 206 · C cluster 30 ft 4 / 409 · street trees
4 / 183 · woodland 10 / 427 · trail 8 / 222 · views clear 4 / 249 · gap 3 / 169 · slope 2 / 275 · gathering 5 / 389 · walk 3 / 154.
Found: (1) the Site design Pad / Wall / Swale option panels covered the top-left of the site at 1366 × 768 (fixed: compact rows);
(2) the Pond tool showed an elevation box that did nothing (hidden); (3) a graded road's profile was eased with no way to say how gently
it may break over a crest — a professional control missing (added: K); (4) the group had no touch path (added); (5) explanatory text in the
earthwork card and the side-slope options (moved to tips); (6) the trees status repeated its number.

### Checks
- All 48 harness scenarios pass with no console errors at 1600 × 950 (new: vcurve, grouptouch). At 1366 × 768 `precision-design` now passes
  (it failed last night because its first click landed on the tall Pad panel); `pond`, `toolbar`, `trees` pass there too.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to night 12 (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c /
  9098e3c68bbf).
- Numbers checked: K measured independently from the graded surface (20 ft centred chords every 2 ft over the middle 80 %) equals the app's
  least K (6 / 7 as eased; 36 / 36 after typing 30); grade limit kept (6.56 % ≤ 8 %); typed 2000 → amber 115; undo restores K 30; blank
  gives back the eased profile (K 6 / 7); the profile's grade label −1.6 % = (z1 − z0) / L −1.57 %; touch group: three taps → 3, a drag moved
  all three by the same vector (to 0.01 ft), one undo back, a tap takes one out, off ends it.
- In-page medians (ms), v0.101.0 / v0.102.0 alternated: metrics 5.0 / 5.2, 5.7 / 5.5 · take-off 0.7 / 0.7, 0.7 / 0.6 · option switch
  18.2 / 25.2, 27.1 / 26.2 · undo + redo 7.7 / 7.7, 8.1 / 8.3 · frame 30.1 / 30.5, 33.8 / 32.0 — same within noise. Regrade with 45 pads,
  2 roads, 1 lot: 28.9 / 42.6, 22.0 / 21.2 ms — same within noise.
- Screenshots looked at: every Site design tool's options at 1366 × 768 (both themes for Pad / Wall), the road card with K and the profile,
  the touch Group toggle and group card.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, a real touch screen (touch simulated by a synthetic pointer
  event and mouse clicks), Cmd on a Mac, the Revit plugin.

### Ship
- Pushed to main (checks passed): v0.102.0 at `ba84ff0` (vertical curves, touch Group, compact options), then v0.102.1 (grades on the
  profile, this log). Rollback point: `af0a770` (before tonight, v0.101.0). The `nightly-2026-12-30` tag push was cut off by the session's git proxy and the API route
  is refused (HTTP 403), same as nights 1–12; rollback by commit instead.

### Sources
- None new; no figures ship. Looked at again for cited growth defaults by species: USDA Forest Service Urban Tree Database (McPherson, van
  Doorn, Peper 2016, PSW-GTR-253) — https://research.fs.usda.gov/treesearch/52933 · its region for Hot Springs and the coefficients were
  not checked, so nothing ships from it.

### Next
- Vertical curves set per crest / sag (lengthened only where needed) rather than one easing length for the whole road.
- Plant growth defaults by species only with a cited source.
- Swale ↔ pond sizing only with a cited method.

### Needs Jacob
- His K values per design speed if he wants a default (none ship).
- Carried over: deleting a road alone vs. its rows, walks along paths vs. open ground and which buildings count as commons, slope breaks, his
  species list, gravel / boardwalk as impervious, street-tree setback default, protected zone as drip line vs. a trunk-size radius, eye
  height for views (5.5 ft assumed), porch as impervious, his professional-control rule in his own words.

## 2026-12-31 — night 14 (v0.102.1 → v0.103.0)
Run started 22:41 CST Dec 31. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`12daea3`); the add_repo tool was not offered.

### What changed
- **Vertical curves lengthen only where they fall short** (the open item from night 13). With a typed K ≥ crest / sag, the profile eased at
  ± 20 ft stays wherever it already meets K; around each short station it blends (cosine ramp) into the same profile eased longer, lengthened
  step by step until both Ks are met. Stations still short after a step join the blended stretches. **The road profile shows those stretches
  as faint amber bands.** Where the ground curves all along the road (as on the synthetic test terrain at a high K) the result equals the
  old whole-road easing; the gain is at a K just above what the road has: at K ≥ 7 on the vcurve road, 7 of 61 samples moved instead of 23;
  at K ≥ 8, 30 instead of 34 (the sag, already meeting K, no longer moves).
- **Storage needed** (Detention number on the strip, runoff popover, pond card). Preliminary, by the triangular hydrograph method of HEC-22,
  *Urban Drainage Design*, 4th ed. (FHWA-HIF-24-006, Feb 2024), §10.3.1.3 Eq. 10.4: Vs = 0.5 · ti · (qi − qo), ti = 2 × tc. qi = the
  existing Peak Q (his C hard / C other / i); qo = his typed **Release (cfs)**, or blank = his **C before** × i × site area; his **tc (min)**.
  With those in, Detention reads *provided / needed cf* — green when the ponds hold it, amber within 10 %, red short — and its hover gives
  qi, qo and the source. Clicking Detention opens the same popover as Impervious / Peak Q (three new rows and a *Storage needed* readout).
  The pond card adds *site needs n cf in all*. No figures ship; blank tc = as before.
- **Swale capacity running full** (swale card: **n**, his). Manning's equation, HEC-22 4th ed. §6.1.4 Eq. 6.5, Q = (1.486 / n) A R^(2/3)
  S^(1/2), over the swale's own parabolic section (A = ⅔ T y; wetted perimeter = the parabola's arc length, computed) at its slope; velocity
  too; with the site's Peak Q beside it, green / red. Saved with the design, undoable.
- **Storm / sewer pipe capacity flowing full** (utility card, gravity lines: **n**, his; size and slope from the card): same equation, full
  circle.
- The runoff popover moves to the left end of the strip while a pond / swale card is open, so the card's storage line stays readable
  (it covered it at 1366 × 768).

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| C before, tc, Release, Storage needed | — | runoff popover (click Impervious, Peak Q or Detention) |
| Detention (strip) | storage only, no state | provided / needed with a state once tc etc. are in |
| n (swale) | — | swale card, beside Side slope |
| n (gravity pipe) | — | utility card (sewer / storm), under Min. |
| Lengthened-curve bands | — | road profile |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, v0.102.1 at the start; actions / ms): property line 8 / 376 · road 9 / 630 · homes 3 / 357 · parking
along 1 / 229 · drives 1 / 142 · main 5 / 323 · services + hydrants 7 / 468 · community + lot 6 / 531 · playground 4 / 563 · pond 3 / 1,540 ·
B swing road 4 / 907 · C swap type 2 / 324 · D bigger pond 4 / 957 · compare 1 / 240 · back to A 1 / 459 · fit 2 / 470 · E mix 4 / 644 ·
F porches 7 / 453. Site-first (`concept`, 1366 × 768): protect 2 / 705 · view 2 / 589 · lane 5 / 198 · homes by hand 12 / 536 · B drip line
4 / 233 · compare 1 / 166 · back 1 / 211 · C cluster 4 / 461 · street trees 4 / 188 · woodland 10 / 454 · trail 8 / 218 · views clear 4 / 262 ·
gap 3 / 187 · slope 2 / 270 · gathering 5 / 461 · walk 3 / 163. After the changes (v0.103.0, 1366 × 768) the meeting ran within noise
(pond 3 / 1,693, D bigger pond 4 / 956, compare 1 / 265).
Found: (1) *"Is the pond big enough?"* — the owner's obvious question at step D (bigger pond) — had no answer: Detention showed storage with
no target (fixed: provided / needed, cited method, his inputs); (2) a swale and a storm pipe said nothing about what they carry (fixed:
capacity with his n); (3) a typed K lengthened every curve on the road, not just the tight one (fixed: local); (4) the runoff popover covered
the pond card's storage line at 1366 × 768 (fixed: moves left); (5) harness-only: a road card open while its plan is replaced through
`setPlan` kept the profile drawn before the regrade (typing in the card refreshes it; not changed).

### Checks
- All 49 harness scenarios pass with no console errors at 1600 × 950 (new: detention; added to: vcurve). In the parallel run `dims` failed
  on timing and passed alone (as on nights 7–13). At 1366 × 768: meeting, precision-design, pond, toolbar, detention, vcurve pass.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to nights 12–13 (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c /
  9098e3c68bbf).
- Numbers checked against hand calculations: needed 12,228 cf = 0.5 × 1,800 s × (37.59 − 24.00) cfs (qi from an independently summed
  impervious share over the typed 20 ac); typed release 25 cfs → 11,328 cf; tc 200 → 151,041 cf > 118,178 cf provided → red; swale
  10 × 1 ft at 1 %, n 0.03: 24.8 cfs vs 24.76 by the usual perimeter approximation P ≈ T + 8y²/(3T); 18 in pipe at 1 %, n 0.013: 10.50 cfs,
  5.94 ft/s = hand; vertical curves: typed K met (9.0 / 9.6 ≥ 8; 36 / 36 ≥ 30), the surface check from night 13 still passes, amber when
  unreachable, blank gives the eased profile back.
- In-page medians (ms), v0.102.1 / v0.103.0: metrics 4.9 / 4.9, 5.1 / 5.0 · take-off 0.9 / 0.8, 0.7 / 0.9 · option switch 25.3 / 26.5,
  26.6 / 27.0 · undo + redo 7.4 / 10.0, 9.2 / 10.0 · frame 32.0 / 15.8, 35.0 / 17.6 — same within noise.
- Screenshots looked at: the strip red / green with the popover at 1600 and 1366 px, the pond card with *site needs*, the swale card with n
  and capacity, the storm pipe card, the road card with bands at a local K.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, touch, the Revit plugin; metric sites (needed storage is shown for
  feet sites only, like Peak Q).

### Ship
- Pushed to main (checks passed): v0.103.0 at `129eb67` (origin/main had nothing new). Rollback point: `12daea3` (before tonight,
  v0.102.1). The `nightly-2026-12-31` tag push was cut off by the session's git proxy and the API route is refused (HTTP 403), same as
  nights 1–13; rollback by commit instead.

### Sources
- FHWA, *HEC-22 Urban Drainage Design*, 4th ed., FHWA-HIF-24-006 (Feb 2024): §10.3.1.3 *Rational Method Triangular Hydrograph Method*,
  Eq. 10.4 (Vs = 0.5 ti (qi − qo); "the duration of basin inflow equals two times the time of concentration"); §6.1.4 *Manning's
  Equation*, Eq. 6.5 (Ku = 1.486 CU). Read from the Kentucky Transportation Cabinet's copy:
  https://transportation.ky.gov/Highway-Design/Drainage%20Manual/HEC-22(2024-02).pdf
- Cross-check of Eq. 10.4 (citing HEC-22 §8.4, 3rd ed.): Montana DOT Hydraulics Manual ch. 15, Eq. 15.4-3 —
  https://www.mdt.mt.gov/other/webdata/external/hydraulics/manuals/Chapter-15-Storage-Facilities.pdf
- No C, i, tc or n values ship; all are his.

### Next
- Each swale's and pipe's own drainage area (flow routing to it) so its capacity can be set against the flow it actually takes, not the
  site's whole Peak Q.
- Plant growth defaults by species only with a cited source.

### Needs Jacob
- Whether the triangular hydrograph estimate (HEC-22 Eq. 10.4) is the preliminary method he wants, or a local ordinance's method (none
  checked for Hot Springs).
- Carried over: his K values per design speed, deleting a road alone vs. its rows, walks along paths vs. open ground and which buildings
  count as commons, slope breaks, his species list, gravel / boardwalk as impervious, street-tree setback default, protected zone as drip
  line vs. a trunk-size radius, eye height for views (5.5 ft assumed), porch as impervious, his professional-control rule in his own words.

## 2027-01-01 — night 15 (v0.103.0 → v0.104.1)
Run started 22:41 CST Jan 1. Projects tool not available — `claude/build-notes.md` and the zoning notes not read or updated. The repo was
already cloned in the workspace and level with origin/main (`cbe9d82`); the add_repo tool was not offered.

### What changed
- **Drainage area to each pond, swale, rain garden and storm line's inlets** (the open item from night 14). The same fill-and-spill routing
  over the proposed surface as *To pond*, worked out once per design change when the page is idle (~350 ms after the last edit); each item's
  share is then one downstream-first pass.
  - **Tinted on the plan while it is selected** (light blue, a firmer edge): a pond or swale in Site design, a storm line (the ground
    draining to its inlets) or a rain garden in Sketch / Planning.
  - **Layers ▸ Ground & aerial ▸ Drainage areas**: every one at once, one colour each (off by default).
  - **Pond card** now on three lines: storage / depth; *Drains n ac · Q in n cfs · holds n in*; *Its ground needs n cf · site needs n cf
    in all*. With two or more ponds each card gives its own drainage area (before, only a single pond showed one).
  - **Each pond's own storage need**: HEC-22 Eq. 10.4 as for the site, over the ground draining to that pond — qi = C·i·A of it, qo = his
    C before × i × A of it, his tc. Only with his C before and tc and no typed release (a release is for the whole site). The card turns
    green when the pond holds it, red when not.
  - **Swale card**: *Drains n ac · Q n cfs · Full n cfs*; the green / red now compares the swale with the flow from its own ground, not the
    site's whole peak Q (the site peak still shows until the drainage area is worked out, or without C / i).
  - **Storm line card** (gravity, storm): storm inlets within 5 ft of the line are its inlets — *2 inlets · drains n ac · Q n cfs*; the
    full-capacity figure turns green / red against that Q.
  - **Rain garden card**: *n sf · drains n ac · Q n cfs*.
  - **Carried n / n** on the strip (only once he has typed an n on a swale or a storm line with inlets, and C / i): how many carry the flow
    from their own ground running full; red names the short ones in its hover.
  - Q everywhere here is the Rational Method with his C hard / C other weighted by the **site's** hard share (not the hard share inside each
    drainage area), as the hover tips say. No figures ship.
- **Revit building card**: the sentence *Placed where Revit puts it…* and *No floors in what was sent — type the floor area for parking*
  moved to the card's hover tip; the floor count / area stays as a readout.

### Controls moved / added (all existing functions still reachable)
| Control | Was | Now |
|---|---|---|
| Drainage area tint | — | shown while a pond, swale, storm line with inlets or rain garden is selected |
| Drainage areas layer | — | Layers ▸ Ground & aerial |
| Pond card readout | one run-on line | three lines; *drains* replaces *holds n in over the n ac draining to it*; own need added |
| Swale capacity colour | against the site peak Q | against its own drainage area's Q |
| Storm line inlets / drainage / Q | — | storm line card, under n |
| Carried | — | strip (right-click to hide, like the others) |
| Revit card explanation | card text | card hover tip |

### Ease-of-use run
Owner meeting (`meeting`, 1366 × 768, v0.103.0 at the start, run two at once with `concept` so slower than alone; actions / ms): property
line 8 / 842 · road 9 / 1,137 · homes 3 / 537 · parking along 1 / 295 · drives 1 / 155 · main 5 / 415 · services + hydrants 7 / 606 · community +
lot 6 / 674 · playground 4 / 904 · pond 3 / 2,409 · B swing road 4 / 1,642 · C swap type 2 / 630 · D bigger pond 4 / 1,388 · compare 1 / 383 ·
back to A 1 / 672 · fit 2 / 637 · E mix 4 / 1,010 · F porches 7 / 592. After the changes, alone (v0.104.1): property line 8 / 405 · road
9 / 667 · homes 3 / 335 · parking along 1 / 247 · drives 1 / 146 · main 5 / 299 · services 7 / 557 · community 6 / 554 · playground 4 / 600 ·
pond 3 / 1,728 · B 4 / 1,111 · C 2 / 342 · D 4 / 1,049 · compare 1 / 254 · back 1 / 496 · fit 2 / 470 · E 4 / 728 · F 7 / 592 — in line with
nights 12–14. Site-first (`concept`, after, alone): protect 2 / 744 · view 2 / 504 · lane 5 / 253 · homes by hand 12 / 524 · B 4 / 220 ·
compare 1 / 235 · back 1 / 213 · C cluster 4 / 477 · street trees 4 / 192 · woodland 10 / 489 · trail 8 / 249 · views clear 4 / 258 · gap 3 / 182 ·
slope 2 / 257 · gathering 5 / 506 · walk 3 / 166.
Found: (1) *"Where does the water go — what drains to this pond?"* had no picture, and with two ponds no number at all (fixed: tint, layer,
own area per pond); (2) the swale check compared one swale with the whole site's peak Q, so a small swale always read red (fixed: its own Q);
(3) a storm line said nothing about what it takes in (fixed: inlets, drainage, Q); (4) the pond card ran on as one five-line sentence at
1366 × 768 (three short lines now); (5) the Revit building card carried two explanatory sentences (moved to its tip).

### Checks
- All 50 harness scenarios pass with no console errors at 1600 × 950 (new: catchment; changed: detention — the swale now reads its own Q;
  pond — *drains n ac*). In the parallel run `dims` failed on timing and `precision-design` on a port clash (ERR_CONNECTION_REFUSED) and both
  passed alone (as on nights 7–14). At 1366 × 768: meeting, concept, catchment pass.
- Existing-site DXF / CSV and proposed DXF / CSV byte-identical to nights 12–14 (sha1 a7bc2cbca356 / 9098e3c68bbf / 6494dfbb699c /
  9098e3c68bbf).
- Numbers checked: one pond — its own drainage area = the ground draining to ponds (49,248 sf both); two ponds — 49,248 + 40,680 = 89,928 sf
  = all ponds (each ≤ all ≤ both); pond Q in 2.1 cfs = hand 2.07; its own need 641 cf = hand 0.5 × 1,800 s × (qi − qo) 641; swale 4.27 ac,
  Q 7.8 cfs = hand 7.81 (hard share 0.8 %); storm line 2 inlets (a third 40 ft off left out), 0.10 ac, Q 0.19 cfs = hand, the same area as
  asking the routing for those two points directly; rain garden 0.49 ac ≥ its own 2,400 sf, Q 0.89 = hand; Carried 1 / 1 green, 0 / 1 red
  with a 3 in line (full 0.09 < 0.19 cfs); the tint changes ≥ 60 % of sampled catchment pixels while selected and none after; the layer
  93 %, back to the same pixels when off.
- In-page medians (ms), v0.103.0 / v0.104.0 alternated: metrics 5.0 / 6.8, 3.4 / 5.4, 6.0 / 6.8 · take-off 0.8 / 1.0, 1.0 / 0.8 · option
  switch 20.0 / 33.5, 22.4 / 30.4, 32.0 / 32.2 · undo + redo 7.0 / 14.1, 7.8 / 7.3, 12.1 / 7.9 · frame 30.7 / 16.4, 35.6 / 34.0, 15.2 / 14.5 —
  within the run-to-run spread.
- Screenshots looked at: a swale with its tint and card (1600 and 1366 px), the storm line card with inlets, the rain garden card, the
  Drainage areas layer with ponds / inlets / rain garden, the pond card on three lines with the runoff popover open.
- Not verified: the live site with real lidar / USGS / imagery, a real GPU, touch, the Revit plugin; metric sites (areas show in ha, no Q,
  as for Peak Q); how closely the 5 ft inlet radius matches real inlet capture (it is a concept-stage stand-in, not an inlet design).

### Ship
- v0.104.0 pushed to main at `5d4866f` (checks passed; origin/main had nothing new), then v0.104.1 (each pond's own need, the pond card on
  three lines, this log) at `583cac4`. Rollback point: `cbe9d82` (before tonight, v0.103.0). The `nightly-2027-01-01` tag push was cut
  off by the session's git proxy and the API route is refused (HTTP 403), same as nights 1–14; rollback by commit instead.

### Sources
- Same as night 14: FHWA, *HEC-22 Urban Drainage Design*, 4th ed., FHWA-HIF-24-006 (Feb 2024), §10.3.1.3 Eq. 10.4 and §6.1.4 Eq. 6.5 —
  https://transportation.ky.gov/Highway-Design/Drainage%20Manual/HEC-22(2024-02).pdf . The Rational Method Q = C·i·A was already in the
  app. No C, i, tc, n or inlet figures ship; the 5 ft inlet radius is a drawing tolerance, not a design value.

### Next
- Flow carried from one storm line into the next (a network: each line carrying its own inlets plus every line upstream).
- Hard share inside each drainage area (rather than the site's) for its C.
- Plant growth defaults by species only with a cited source.

### Needs Jacob
- Whether C per drainage area should follow the hard surface inside it (more exact, slower) or stay the site's weighted C.
- Carried over: whether HEC-22 Eq. 10.4 is the preliminary method he wants, his K values per design speed, deleting a road alone vs. its
  rows, walks along paths vs. open ground and which buildings count as commons, slope breaks, his species list, gravel / boardwalk as
  impervious, street-tree setback default, protected zone as drip line vs. a trunk-size radius, eye height for views (5.5 ft assumed), porch
  as impervious, his professional-control rule in his own words.
