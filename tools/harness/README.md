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
| toolbar | one grouped map toolbar: same layout in Site design and Sketch, no duplicate keys, every key lands on its tool and mode, Brush cycle, Pond proxy, undo / redo across modes |
| roads | L-shaped road by typed lengths, bends rounded at R 100 (checks 457 ft), homes along the rounded road with driveway lengths, impervious % and Rational Method peak Q |
| structures | hydrants / manholes from the Utility tool, take-off counts, retype, move, delete / undo, hydrant reach check, Sketch layers in the proposed DXF |
| dims | typed rectangle size, edge dimensions by click / Tab, placed dimensions, copy, offset, grid, spacing on a curve, stall sizes |
| street | crossing roads with curbs, cul-de-sac and its walk, curb ramps, utilities and structures in plan and 3D |
| grading | road held to 8 %, typed start / end elevations, dragging the profile's S dot (undo, double-click back), lot to 3 %, pads under a whole row: slope, level, tie-in, take-off, undo, rebuild time |
| rows | homes and an offset main follow their road; gaps; type change; a road drawn through; live-drag frame time |
| onstreet | 90° and parallel parking along a road: count, bays, homes behind it; accessible spaces by PROWAG Table R211 |
| shared | extra home type, shared buildings |
| sheet | summary sheet download, Fly |
| meeting | the owner meeting by mouse and keys only, with action counts and times (starts with a property line; 2-car drives; a playground and open space; To pond checked right after switching back; Compare differences; the strip on one row with four and five options at 1600 and 1366 px; Home fits the plan; Option E mixes two types in the rows, home mix on the Homes hover and in Compare) |
| services | services from mains to homes (lengths, nearest main, undo, DXF), hydrants / light poles every n ft along a line, rain garden |
| phases | phase from a road's card carries its rows; one home on its own; strip and phase view; cost table and CSV by phase; typed site area |
| padwall | pads with 0 : 1 sides: retaining wall length / face area, less earthwork, 3D, back to slopes |
| mix | mixed home types in a road's rows: Ctrl+click a type (A B alternating), typed pattern AAB, open lots AAAA-, spacing for the widest type, a home retyped by hand keeps its type, plain click back to one type, undo, project round-trip |
| driveways | 0- / 1- / 2-car drives on a road's rows: spaces count where a stall long and no parking along that side, area in impervious and take-off, short drives amber, type swap, Shift / Alt+click a type for one side's row, a home placed on its own with its own drive to the nearest road, undo, DXF, 3D |
| layout | the side panel folds away (\ or its tab) and comes back; the map takes the width |
| setbacks | property line (Y) by typed sides, typed side by Tab, setback, rows kept inside / let past, buildings over the setback line counted independently, per-edge setback, a home type's own setback, site area, DXF layers, undo, from a parcel, 3D dashes |
| trees | protected trees: Alt+click in the Trees tool, Trees kept / on the site on the strip, a road / a home in the drip line turn it red with the reason, undo, release, options keep it, a utility line through the zone (trees injected: no lidar here) |
| views | View tool: fan from a spot, open share on the plan / card / strip, a home blocking part of it, typed angle / length / bearing, undo, options |
| siting | a home on its own: fall tag, 0 turns it along the contours, the card's fall, 0 on a selected home, undo |
| types | editing a type resizes every copy (rows too), own homes kept, type floors / roof, undo |
| concept | the site-first owner meeting (Dec 25): protect a row of trees, a view, a lane, homes by hand along the contours, Option B into a drip line, Compare, 3D, DXF |
| timeline | Year on the strip: phase years, veiled phases, tree growth by year, service life in the cost table and replacements by year (bars, click a year) |
| landscape | meadow, woodland edge, gathering space: components, open space, hard surface, DXF; a line's length through the meadow |

`run.js` opens the road card's Homes ▸ fold before older scenarios (as for a user who opened it once); a scenario exporting
`foldsClosed = true` (meeting) starts with it closed. Playwright's `mouse.click` ignores `modifiers`: hold Alt with `keyboard.down('Alt')`.

The terrain is synthetic, the lidar point cloud is absent (that error is expected and filtered), and imagery
is a stand-in, so screenshots show layout and behaviour, not real site data.
