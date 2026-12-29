# Contours to Revit

**Live app:** https://amrjacob.github.io/Contours-to-Revit/

Select a site on a map and download preliminary topography ready for Revit — for feasibility and early design before a survey exists.

> **Preliminary only — not survey data.** Elevations are USGS 3DEP bare-earth DEMs, interpolated under buildings and trees.

## Outputs
| File | Use |
|---|---|
| `*_points.csv` | X,Y,Z (no header) for Revit Toposolid → *Create from Import → Specify Points File* |
| `*_contours.dxf` | AutoCAD R12, 3D polylines with true Z; layers `C-TOPO-MAJR`, `C-TOPO-MINR`, `C-TOPO-TEXT` |
| `*_points.dxf` | Same grid as the CSV, as 3D points (`C-TOPO-PNTS`) |
| `*_map.png` | Printable contour map over aerial imagery, north arrow, scale bar |
| `*_README.txt` | Source datasets & collection dates, resolution, datum, zone, units, disclaimer |

## How it works
Runs entirely in the browser — no server.
- **Elevation:** USGS 3DEP ImageServer (`elevation.nationalmap.gov`). The app queries the catalog for datasets covering the site and requests the 1 m lidar DEM first, filling any gaps from 1/9″, 1/3″ and 1″ DEMs, and reports the share of the site each resolution covers.
- **Coordinates:** NAD83 State Plane zones (feet) generated from the EPSG registry (`js/zones.js`). The zone is auto-detected from the county (OpenStreetMap reverse geocoding) and can be overridden.
- **Contours:** marching squares on a regular State Plane grid, optional light smoothing (contours only).
- **Imagery:** every service that may cover the site is checked — Arkansas GIS Office statewide sets and its city/county flights, city and county services (PAgis, Rogers, Fayetteville, Fort Smith, Hot Springs, Russellville, NW Arkansas, …), Esri and USGS. Sources that come back blank or patchy are skipped, the real detail in each is measured from sample pixels, and the sharpest is used (Settings › Aerial imagery shows the comparison and lets you pick another, or prefer newer photos). The catalog is grouped by state in `js/imgcatalog.js` so other states can be added. Falls back to hillshade if nothing answers.
- **Trees:** existing trees found in the USGS lidar canopy (height above the lidar's own ground, treetops as local highs, crowns grown from each top) — shown on the map and in 3D, casting shade in the sun study, and in the DXF (L-PLNT-TREE). Estimates for context and diagrams, not a tree survey.
- **Planning tab** (the slim bar under the four tabs): the same drawing as Sketch with the large-scale tools — roads, homes and repeated buildings, property lines and setbacks, view corridors, utilities.
- **Sketch tab:** brainstorm on the real site (drawing snaps to corners, midpoints, edges, parcel lines and buildings; lines pull square to what's drawn, Shift locks), on the map or in the 3D view — SketchUp-style solids (draw on the ground or any face, push/pull, Ctrl+drag points / edges / faces, slope arrows, join / intersect / cut; floors counted by slicing at the floor-to-floor height), quick massing shapes (box, round, L, U, courtyard; step-backs; flat, gable, hip or shed roofs) and parking lots that lay out stalls live (90°/60°/45°, edge buffer, end and every-N-stall islands, planter islands, drive aisles with turn radii and curb cuts, rounded island corners) with accessible counts per the 2010 ADA Standards (Table 208.2, 208.2.4). Floor area, parking provided vs required (your ratios) and colour schemes travel with the project. **Diagram tab:** the same sketch over a faded / white site with arrows (straight or curved), lines, regions and labels on the ground or any block face, laid flat or stood upright; saves the plan or 3D view as a PNG. Parking dimensions are typical defaults, not any one jurisdiction's code.

## Development
Static site — no build step. Libraries are vendored in `lib/` (Leaflet 1.9.4, Leaflet.draw 1.0.4, proj4 2.11.0, geotiff.js 2.1.3, JSZip 3.10.1, earcut 2.2.4, manifold-3d 3.3.2, Esri LERC decoder 4.0.4; licenses in `lib/licenses`).
Serve the folder with any static server (ES modules don't load from `file://`), e.g. `python -m http.server`.
