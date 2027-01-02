# Test harness

Playwright + headless Chromium against a local static server, with every outside service mocked
(`mock.js`: USGS 3DEP catalog + a synthetic hilly terrain served as a float32 GeoTIFF, a textured stand-in
for map / aerial tiles, empty JSON for everything else). The app is opened with `?harness`, which exposes
`window.__c2r` (sketch, options, design state, map) for checks.

    node tools/harness/run.js tools/harness/scenarios/village.js      # HARNESS_OUT=dir for screenshots
    HARNESS_W=1366 HARNESS_H=768 node tools/harness/run.js …          # laptop-size viewport

`run.js` seeds the Hot Springs test-site box (~1,550 ft, centre approximate), surveys it, then runs the
scenario. It exits non-zero on console errors or scenario failures (`SCENARIO: …`).

| Scenario | What it does |
|---|---|
| tour | every mode, a block, a lot, a pad, 3D, Walk, Diagram image |
| village | the owner-meeting scenario: rows of homes, separation check, parking per type, entry road with curbs and walk, lot, Option B, type swap, compare, Present |
| options | Options A/B, compare, rename, project file save → fresh browser → open |
| budget | right-click components, cost table, CSV export / import, planting bed mix and plants |
| precision | typed lengths and angles for a road and a lot (checks 300.5 ft and 18,000 sf) |
| precision-design | Site design polygon pad from typed sides (checks 9,600 sf) |
| pond | pad as detention pond, typed size, storage checked against the formula |
| utilities | sewer by typed lengths, water by clicks, take-off keys |
| perf | in-page medians: metrics, take-off, option switch, undo/redo, frame |
| exports | existing-site DXF / CSV and proposed DXF / CSV hashes — compare with the previous build |
| planning | Sketch and Planning tabs: every tool on at least one bar, keys go to the tab that has the tool, selection kept across the two, short drive card in Sketch, undo and a project file return to the right tab, 3D |
| toolbar | Site design's grouped map toolbar, no duplicate keys, every key lands on its tool and mode, Brush cycle, Pond proxy, undo / redo across modes |
| roads | L-shaped road by typed lengths, bends rounded at R 100 (checks 457 ft), homes along the rounded road with driveway lengths, impervious % and Rational Method peak Q |
| structures | hydrants / manholes from the Utility tool, take-off counts, retype, move, delete / undo, hydrant reach check, Sketch layers in the proposed DXF |
| dims | typed rectangle size, edge dimensions by click / Tab, placed dimensions, copy, offset, grid, spacing on a curve, stall sizes |
| street | crossing roads with curbs, cul-de-sac and its walk, curb ramps, utilities and structures in plan and 3D |
| grading | road held to 8 %, typed start / end elevations, dragging the profile's S dot (undo, double-click back), lot to 3 %, pads under a whole row: slope, level, tie-in, take-off, undo, rebuild time |
| rows | homes and an offset main follow their road; gaps; type change; a road drawn through; live-drag frame time |
| onstreet | 90° and parallel parking along a road: count, bays, homes behind it; accessible spaces by PROWAG Table R211 |
| shared | extra home type, shared buildings |
| sheet | summary sheet download (landscape areas by type, every table fits), Fly |
| meeting | the owner meeting by mouse and keys only, with action counts and times (starts with a property line; 2-car drives; a playground and open space; To pond checked right after switching back; Compare differences; the strip on one row with four and five options at 1600 and 1366 px; Home fits the plan; Option E mixes two types in the rows, home mix on the Homes hover and in Compare; porches on type A; walks timed on the meeting plan) |
| services | services from mains to homes (lengths, nearest main, undo, DXF), served by phase with a demand per home, hydrants / light poles every n ft along a line, rain garden |
| phases | phase from a road's card carries its rows; one home on its own; strip and phase view; cost table and CSV by phase; typed site area |
| padwall | pads with 0 : 1 sides: retaining wall length / face area, less earthwork, 3D, back to slopes |
| mix | mixed home types in a road's rows: Ctrl+click a type (A B alternating), typed pattern AAB, open lots AAAA-, spacing for the widest type, a home retyped by hand keeps its type, plain click back to one type, undo, project round-trip |
| driveways | 0- / 1- / 2-car drives on a road's rows (and a drive angle for a home on its own): spaces count where a stall long and no parking along that side, area in impervious and take-off, short drives amber, type swap, Shift / Alt+click a type for one side's row, a home placed on its own with its own drive to the nearest road, undo, DXF, 3D |
| layout | the side panel folds away (\ or its tab) and comes back; the map takes the width |
| setbacks | property line (Y) by typed sides, typed side by Tab, setback, rows kept inside / let past, buildings over the setback line counted independently, per-edge setback, a home type's own setback, site area, DXF layers, undo, from a parcel, 3D dashes |
| trees | protected trees: Alt+click in the Trees tool (and the Protect toggle), Trees kept / on the site on the strip, a road / a home in the drip line turn it red with the reason, undo, release, options keep it, a utility line through the zone (trees injected: no lidar here) |
| views | View tool: fan from a spot, open share on the plan / card / strip, a home blocking part of it, typed angle / length / bearing, a tall target at the far end, undo, options |
| siting | a home on its own: fall tag, 0 turns it along the contours, the card's fall, 0 on a selected home, undo; ≈ (along the contours) for three homes by one click each |
| types | editing a type resizes every copy (rows too), own homes kept, type floors / roof, type name, type first floor, undo |
| concept | the site-first owner meeting (Dec 25): protect a row of trees, a view, a lane, homes by hand along the contours (≈, one click each), Option B into a drip line, Compare; Option C slides the east cluster 30 ft (box + typed move); street trees along the lane, a woodland edge with trees, a gravel trail; the lane's street trees kept out of the view, a gap clicked, the slope layer, a gathering space and a home's walk; 3D, DXF |
| timeline | Year on the strip: phase years, veiled phases, 3D shows only what is built by then, tree growth by year, service life in the cost table and replacements by year (bars, click a year) |
| landscape | meadow, woodland edge, gathering space: components, open space, hard surface, DXF; a line's length through the meadow |
| porch | porch and deck per home type: every copy (rows too), porch on the wall facing the road, take-off sf, impervious (porch only), DXF layers, undo |
| systems | systems named on a home type (roof, HVAC…): one cost-table line each per home, by phase; life and cost in the cost table → replacement bars and the replacements CSV; CSV import of the system key; typing fires no shortcuts; undo |
| fold | `|` or the bar's tab folds the map toolbar to icons only (Sketch and Site design), tools still pick by click and key, remembered after a reload |
| woodland | woodland edge Trees count: spread inside (plan, 3D, DXF, take-off), even spacing, crown / form, growth by year, blocks a view, undo; species palette in the Tree tool (a tree and the woodland follow its edits and growth; delete keeps sizes; undo); species CSV in / out |
| paths | Sidewalk tool surface (gravel from the tool's options), own take-off line, mulch out of impervious, undo, DXF |
| streettrees | street trees from a road's card: count at 40 ft o.c., setback from the centreline, one side / 10 ft back, a road through, the road moved, 3D; none inside a home's drive |
| streetgaps | gaps in a row of street trees: the Tree tool clicks one out (and its dashed ring back), undo / redo, the road card's *views* box leaves out the trees inside a view fan (count checked against the wedge), *n gaps ×* plants them back, saved with the plan |
| slope | Slope layer (Layers ▸ Ground & aerial): off → nothing drawn; on → classes drawn, the colour under the site centre matches its slope class; a level pad in Site design reads as the flat class; 3D ground; off again |
| walks | walks from each home to the nearest parking and commons: straight-line lengths against an independent point-to-polygon distance, along a path (to it, along it, across) against a hand calculation, the Home tool ghost's walks, porches facing the commons (type setting), To parking / To commons off the strip until ticked, the home card row, Compare, phases by year |
| group | group selection in Planning: Shift+click homes and a tree, drag the group, a length typed after the drag, typed move 20<90, arrow nudges, typed turn 90°, retype, phase, floor area and his costs on the card, Copy, copies at a spacing, Alt+drag copy, Esc, a length typed after dragging one home, Shift+drag box (a road's row homes stay out and follow the road), Del / undo, a home under a selected area's dimension label takes the click (Tab still opens it), Shift+click two plain blocks still joins |
| vcurve | vertical curves on a graded road: only the short curves lengthen (K just above the eased one moves under half the profile; bands on the road profile), the least K over crests and sags (placeholder), typed K met by the solver and checked from the graded surface, amber where a typed K can't be met, undo, saved with the plan, blank gives the eased profile back |
| detention | storage needed by HEC-22 Eq. 10.4 from his C, i, C before, tc (or a typed release): Detention reads provided / needed, green / red, checked by hand; the pond card names it; a swale's full capacity with his n (Manning, HEC-22 Eq. 6.5) against a hand figure and the site peak Q; a storm pipe's full capacity; undo |
| grouptouch | the Select tool's Group toggle (shown after a touch): taps build a group, a tap on open ground keeps it, dragging a member moves all, one undo, a tap takes a member out, off ends the group |
| catchment | ground draining to each pond / swale / rain garden / storm line's inlets: one pond = the ground draining to ponds, two ponds each ≤ all ≤ both; tint on the plan while selected (pixels checked), off when not; each pond's Q in and own storage need (Eq. 10.4 from C before / tc) by hand; a swale's drainage area and Q by hand, capacity colour against it; Carried 1 / 1 green, 0 / 1 red with a 3 in storm line; two inlets on a line (a third 40 ft off left out); a rain garden; Layers ▸ Drainage areas on / off |

`run.js` opens the road card's Homes ▸ fold before older scenarios (as for a user who opened it once); a scenario exporting
`foldsClosed = true` (meeting) starts with it closed. Playwright's `mouse.click` ignores `modifiers`: hold Alt with `keyboard.down('Alt')`.

The terrain is synthetic, the lidar point cloud is absent (that error is expected and filtered), and imagery
is a stand-in, so screenshots show layout and behaviour, not real site data.
