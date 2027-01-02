// Hover help, strategy-game style: hover anything with data-tip (a key in TIPS) or data-tip-text (plain text) and a
// tooltip appears; after a moment it "locks" (the bar along its top fills) so you can move into it and hover the
// highlighted terms for nested tips. Moving away closes it. Also: coach(), a short note at the bottom of the map
// when a tool is picked (replaces the always-on instructions).

const term = (k, w) => `<span class="tip-term" data-tip="${k}">${w}</span>`;
const K = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(' ');

/** Help text by key: { t: title, b: body (HTML; terms nest), k: keys line }. */
export const TIPS = {
  // ---- terms (nested)
  '3dep': { t: 'USGS 3DEP', b: 'The U.S. Geological Survey\'s 3D Elevation Program — public bare-earth elevation models from airborne lidar. The app uses the 1 m DEM where it exists and fills gaps with the coarser 1/9″, 1/3″ and 1″ models.' },
  lidar: { t: 'Lidar', b: 'Laser scanning from aircraft: millions of measured points per site, each classified (ground, building, vegetation…). The app reads the USGS point clouds to measure building heights and roofs.' },
  navd88: { t: 'NAVD88', b: 'North American Vertical Datum of 1988 — the elevation reference for 3DEP data. Elevations here are NAVD88 unless you set your own ' + term('datum', 'datum') + '.' },
  datum: { t: 'Elevation datum', b: 'An elevation subtracted from every Z so Revit levels read as you want (for example, finished floor = 0).' },
  stateplane: { t: 'State Plane coordinates', b: 'Flat survey coordinates for each state zone (US survey feet here). Revit and CAD work in flat X/Y, so points are projected from latitude/longitude into the site\'s zone. Pick another zone in Settings › Topography if the auto-detected one is wrong.' },
  origin: { t: 'Local origin', b: 'Revit warns when geometry is miles from its origin, and State Plane coordinates are millions of feet out. A local origin moves (0,0) to a point on the site; the real coordinates stay in the README and the ' + term('revitcoords', 'Revit coordinates') + ' card.' },
  revitcoords: { t: 'Revit coordinates', b: 'The numbers to type into Manage › Coordinates › Specify Coordinates at Point, so the model\'s shared coordinates match State Plane.' },
  pn: { t: 'Project north', b: 'Revit\'s project north can be turned from true/grid north so the building sits square on the sheet. Set the angle here (or pick a direction on the map) and exported geometry is rotated to match.' },
  toposolid: { t: 'Toposolid', b: 'Revit 2024+ topography element. Build it with Create from Import › Specify Points File using the CSV points.' },
  dxfunits: { t: 'DXF units', b: 'When linking the DXF in Revit, set Import units to the export units (Feet or Meters) — Auto-Detect guesses wrong for DXF.' },
  floors: { t: 'How floors are counted', b: 'A block is sliced every floor-to-floor height from its base. A level counts when at least half of its floor still has the full storey above it — so pitched-roof attics don\'t, a tall shed roof might. Floor area is the sum of the floor plates.' },
  snap: { t: 'Snapping', b: 'While drawing, points catch ' + term('snapkinds', 'corners, midpoints and edges') + ' of the sketch and of the site (parcel lines, buildings, road edges). Lines also pull gently square to what\'s already drawn. Hold ' + K('Shift') + ' to lock square; hold ' + K('Alt') + ' to draw freely.' },
  snapkinds: { t: 'Snap markers', b: '<b class="c-g">□</b> corner · <b class="c-c">△</b> midpoint · <b class="c-r">×</b> on an edge · <b class="c-m">— —</b> square / locked to a direction · <b class="c-p">· · ·</b> in line with a corner.' },
  ada: { t: 'Accessible parking count', b: 'Counted per lot from the 2010 ADA Standards for Accessible Design, Table 208.2, with one van space for every six accessible spaces (208.2.4). Spaces pair up on a shared access aisle at the row ends nearest the nearest building.' },
  ratios: { t: 'Parking ratios', b: 'Required spaces = floor area of each use ÷ 1,000 × ratio, or units (floor area ÷ average unit size) × ratio. The starting numbers are examples only — set them to the local code in Settings › Sketch.' },
  solid: { t: 'Solids', b: 'Blocks are made of flat faces, like SketchUp. Quick shapes keep their roof / courtyard / step-back settings until you change them by hand with Draw, Push/Pull, Slope or Ctrl+drag.' },
  scheme: { t: 'Colour scheme', b: 'Colours for building uses and site elements, shared by the Sketch and Diagram tabs. Edit or copy one in Settings › Sketch; each project keeps the scheme it was saved with. Click a swatch to change it; changing a built-in scheme saves your own copy.' },

  // ---- Existing site
  'mode-existing': { t: 'Existing site', b: 'Pick a site, generate ' + term('3dep', 'USGS 3DEP') + ' topography with buildings, roads and parcels, then export for Revit.' },
  'mode-design': { t: 'Site design', b: 'Sculpt proposed grades — brushes, slopes, walls, pads and swales — with live cut / fill, then export new-construction contours.' },
  'mode-sketch': { t: 'Sketch', b: 'Brainstorm on the real site: massing ' + term('solid', 'solids') + ' with live ' + term('floors', 'floor area') + ', and parking lots with live counts against your ' + term('ratios', 'ratios') + '.' },
  'mode-planning': { t: 'Planning', b: 'The site at a large scale: roads, homes and repeated buildings, property lines and setbacks, view corridors and utilities. Same drawing as Sketch — everything shows and can be edited in both tabs.' },
  'mode-diagram': { t: 'Diagram', b: 'Site analysis and concept diagrams over a faded site — arrows, lines, regions and labels on the ground or on any block face, flat or standing up.' },
  site: { t: '1 · Site', b: 'Search a place, then drag a rectangle or click a polygon around the site (click the first point to close). Edit the boundary with the pencil tool on the map. Then set the survey detail and click Survey the site.' },
  rect: { t: 'Rectangle', b: 'Drag a box over the site.' },
  poly: { t: 'Polygon', b: 'Click the corners; click the first point (or double-click) to close; Esc cancels. Leaves out areas you don\'t need.' },
  gps: { t: 'Use my location', b: 'For phones and tablets on site. Box around me puts a square site box centred where you stand. Walk the boundary: stand on each corner, tap Add corner (it averages a few seconds of GPS), then Finish. Phone GPS is usually within 10–30 ft in the open and worse under trees or beside buildings, so check the corners against the aerial and drag them if needed. The blue dot on the map is your position; the faint circle is its accuracy.' },
  topo: { t: 'Survey detail', b: 'Point spacing (finer = more detail, more points — Revit works best under about 50,000) and contour interval and contour interval for the exports. Buildings, roads, parcels (Arkansas) and FEMA flood zones come along automatically — choose what\'s shown in the map\'s Layers panel. Smoothing, buildings in the surface, lidar roofs and the ' + term('stateplane', 'coordinate system') + ' are in Settings › Topography.' },
  spacing: { t: 'Points every', b: 'Grid spacing of the CSV points. Revit handles about 50,000 points comfortably; contours are always drawn from the full-resolution surface.' },
  interval: { t: 'Contours every', b: 'Contour interval; every fifth line is a major (index) contour on its own DXF layer.' },
  place: { t: '2 · Place in Revit', b: 'Where the site lands in Revit: a ' + term('origin', 'local origin') + ', ' + term('pn', 'project north') + ' and an elevation ' + term('datum', 'datum') + '. The ' + term('revitcoords', 'Revit coordinates') + ' card gives the numbers for shared coordinates.' },
  export: { t: '3 · Export', b: 'DXF (3D contours with true Z, buildings and the layers shown), CSV points for a ' + term('toposolid', 'Toposolid') + ', the aerial with an underlay, a printable PNG, and a README. Remember the ' + term('dxfunits', 'DXF import units') + '. More options in Settings › Export.' },
  generate: { t: 'Survey the site', b: 'Downloads the elevation, imagery and site context for the boundary and builds the surface. Larger sites and lidar roofs take longer.' },
  'opt-chip': { t: 'Option', b: 'One iteration of the plan — its site design and sketch. Click to switch (instant); double-click to rename. Every option is saved together in the project.' },
  'panel-fold': { t: 'Side panel', b: 'Folds the side panel away so the map has the whole width; again to bring it back.', k: K('\\') },
  r211: { t: 'Accessible spaces along a road', b: 'Count from PROWAG Table R211 (36 CFR 1190, final rule 2023) over this road\'s stalls: 1–25 → 1, 26–50 → 2, 51–75 → 3, 76–100 → 4, 101–150 → 5, 151–200 → 6, over 200 → 4 %. Shown blue, spread along the stalls, and added to the ADA count. PROWAG is voluntary until an agency adopts it, and spaces kept only for residents are exempt (R211.1 Exc. 1). The stalls keep this road\'s size; R310 space and aisle dimensions and placement near crosswalks are not drawn.' },
  'view-card': { t: 'View', b: 'Field of view (degrees), how far it reaches, and the bearing of its centre line (clockwise from the top of the plan). Each ray across the fan stops at the first building, tree or rise of ground above the line from the eye to the ground at its far end; the share left open shows on the plan and on the strip (Views). Eye height blank = 5.5 ft, an assumed standing eye height, not from a standard.' },
  'type-form': { t: 'Floors and roof of the type', b: 'Floors, roof shape and pitch (in 12) for every home of this type — placed ones follow, rows included, except a home ticked own.' },
  'year-shown': { t: 'Year', b: 'Shows the plan that many years from now: what its phase hasn\'t built yet is veiled, planted trees take their size for that year (from the planted ⌀ and growth per year in each tree\'s card, up to its crown ⌀; height in 3D scales with the crown). now = everything as drawn.' },
  'phase-year': { t: 'Year this phase is built', b: 'Years from now. Phase 1 is year 0 unless you type one; a phase with no year counts as built in every year.' },
  'type-front': { t: 'Porch faces', b: 'Which wall of this type takes the porch (the deck goes on the opposite wall): the one nearer its road, or the one nearer the commons — community building, pavilion, gathering space, playground, community garden, dog park. Turn a home so the wall you want faces that way.' },
  walks: { t: 'Walks', b: 'From the middle of this home to the nearest parking (P: a lot, a bay along a road, or its own drive) and to the nearest commons (⌂: community building, pavilion, gathering space, playground, community garden, dog park). Along the sidewalks, trails and roads where there are any (joined where they cross or an end comes within 30 ft of another line); straight across when the target is nearer than the nearest path. Drawn dashed on the plan while the home is selected. The farthest of all homes: To parking / To commons — right-click the numbers strip to show them; always in Compare.' },
  'wood-views': { t: 'Keep views clear', b: 'Leaves out the woodland trees that stand inside a view fan (with their crown), so the woodland never closes a view drawn with the View tool. The take-off counts the trees left.' },
  'street-views': { t: 'Keep views clear', b: 'Leaves out the street trees that stand inside a view fan (with their crown), so a row never closes a view drawn with the View tool. The spots left open show as blue dashed rings while the Tree tool is on.' },
  'street-gaps': { t: 'Gaps', b: 'Trees taken out of this row by clicking them with the Tree tool. Click here to plant them all back.' },
  'street-trees': { t: 'Street trees', b: 'A tree every n ft on centre along the road (blank = none), set back from the pavement edge (blank: the walk width + 3 ft, a drawing convention), on both sides or one, of a species from your palette. They skip other roads, the cul-de-sac and the drives to its homes (3 ft clear), follow the road when it moves, and count in the take-off, plan, 3D, DXF and views.' },
  'species-csv': { t: 'Species table', b: 'CSV saves the palette; ⇪ reads one in (columns: name, form, crown_ft, height_ft, planted_ft, growth_ft_yr). A name already in the palette is updated, a new one added.' },
  'walk-surf': { t: 'Surface', b: 'What the walk or path is made of: concrete (sidewalk), asphalt, pavers, gravel, mulch, boardwalk or mown path. Each has its own colour and take-off lines for your costs. Mulch and mown paths are left out of impervious area; the others count (a drawing convention here, not from a code).' },
  'species': { t: 'Species', b: 'Your plant palette: + adds a species, then name it and type its form, mature crown ⌀ and height, planted ⌀ and growth per year (your figures — none ship). New trees take the species picked here; a tree or woodland edge set to a species follows every figure the species has, so editing the species updates them all. — places trees with no species. 🗑 deletes the species; its trees keep their sizes.' },
  'wood-trees': { t: 'Woodland trees', b: 'How many trees the woodland edge has: they are spread evenly inside it in plan, 3D and the DXF, and block views like any tree. Crown ⌀ and height (blank: 25 ft, and the Tree tool\'s height for that ⌀) and the tree form. Counted in the area\'s components.' },
  'tree-growth': { t: 'Growth', b: 'Crown ⌀ when planted and how many feet it grows per year — your figures (none ship). The crown ⌀ above is the mature size it grows to. With both filled in, the strip\'s Year shows the tree at that age.' },
  'life': { t: 'Service life', b: 'Years each item lasts before it is replaced — your figures; none ship, and none are filled in for you. The strip\'s Year then shows what is replaced in which year (from the year its phase is built), with its cost where you have priced it. In the CSV as life_years.' },
  'replacements': { t: 'Replaced by year', b: 'Each bar is a year from now (0–60): what reaches the end of the service life you entered, by cost where priced, else by count. Click a bar to show that year.' },
  'home-apart': { t: 'Own', b: 'Set this home apart from its type: editing the type (width × depth in the Home tool) leaves it as it is. Untick to bring it back to the type.' },
  'rows-fold': { t: 'Rows of homes', b: 'Fills one or both sides of this road with homes of a type, spaced on centre and set back; the rows follow the road when it moves. For placing homes one at a time, use Home ' + K('H') + '.' },
  'row-type': { t: 'Home type for the rows', b: 'Click: both sides take this type. Shift+click: the left-hand row only (L, looking from S); Alt+click: the right-hand row only. Ctrl+click: add the type to the rows (they alternate), again to take it out. With two types, the small letter says which side has which.', k: K('Shift') + ' / ' + K('Alt') + ' / ' + K('Ctrl') },
  'home-drive': { t: 'Drive for this home', b: 'A home on its own (not in a road\'s rows) gets a drive from its front wall straight to the nearest road within 200 ft, 9 ft wide per space (or the type\'s own width, Home tool ▾). Spaces count as parking where the drive is at least 18 ft long (usual starting sizes, not a code). With "all" ticked, every home of this type on its own. Homes in a road\'s rows take the road\'s setting.' },
  'type-dw': { t: 'Drive width per car', b: 'Width of each space in this type\'s driveways (a 2-car drive is twice this). Blank: 9 ft, the usual starting stall width, not a code.' },
  'util-demand': { t: 'Served by phase', b: 'The homes (and other buildings) this line serves, by the phase each is built in. Type a demand per home (your figure: gpd for water and sewer, kVA for power, cfh for gas; none ship) to see the total per phase — for sizing the line or the tap at each phase. Applies to every line of that utility.' },
  'type-sys': { t: 'Systems of this type', b: 'Name the building components and MEP systems a home of this type has, separated by commas (e.g. roof, HVAC, water heater). Each becomes a line in the cost table, one per home of the type, by phase. Type its service life and cost there (your figures; none ship) and the Year shows when each comes up for replacement.' },
  'repl-csv': { t: 'Replacements as CSV', b: 'Every replacement in years 0–60, one row per item per year: year, key, item, quantity, unit and cost (blank where you have not priced it). From the service lives in the cost table.' },
  'home-along': { t: 'Along the contours', b: 'On: each home turns to lie along the contours wherever you hover (its width across the fall line), so one click places it. Off: the turn you set ([ ] or 0) stays.' },
  'type-name': { t: 'Name of this type', b: 'Shown in the side list, the cost table (its systems), hover cards and the summary sheet; the letter stays as its short mark on the plan. Blank: Type A, B…' },
  'type-ff': { t: 'First floor of this type', b: 'Finished floor above the average grade under each home of this type (ft; blank = 0). Every copy follows it, including ones set by hand before; a home ticked own keeps its own.' },
  'view-tgt': { t: 'What the view looks at', b: 'Height above the ground at the far end of the view (blank = the ground there). For a distant ridge, tree line or tower, type its height: a ray stays open as long as nothing rises above the line from the eye to that point.' },
  'home-dwa': { t: 'Drive angle', b: 'Turns the drive off square to the wall, in degrees (− the other way; blank = square), e.g. to reach the road past a tree or at an angle. Its sides run at that angle; it still ends at the road, and its area stays width × distance to the road.' },
  group: { t: 'Group', b: 'Everything in the group moves, turns, copies, changes phase or (homes) changes type together. ' + K('Shift') + '+click an item to add it or take it out; ' + K('Shift') + '+drag a box over open ground to add all inside. Drag any of them to move all (' + K('Shift') + ' = straight; ' + K('Alt') + ' = a copy) · arrows nudge 1 ft (' + K('Shift') + ' 10 ft) · ' + K('[') + ' ' + K(']') + ' turn 15° · ' + K('Del') + ' deletes · ' + K('Esc') + ' or a click on open ground ends it. Homes in a road\'s rows come with their road.' },
  'group-sum': { t: 'Group totals', b: 'Floor area of the buildings in the group (a road brings its rows of homes) and, once you have entered unit costs, the cost of everything in it with your contingency — your costs only; lines with no cost of yours are counted as unpriced.' },
  'group-array': { t: 'Copies at a spacing', b: 'Repeats the whole group: the number of copies, each one spacing further along — ' + K('120<0') + ' = 120 ft east (angles as when drawing: 0° east, counter-clockwise). The group then holds the original and every copy. ' + K('Enter') + ' or + makes them.' },
  'group-move': { t: 'Move by', b: 'Type a length and angle, then ' + K('Enter') + ': ' + K('20<90') + ' moves the group 20 ft north (angles as when drawing: 0° east, counter-clockwise). A length alone moves it east.' },
  'group-turn': { t: 'Turn', b: 'Turns the group about the centre of its extent: ↺ / ↻ 15°, or type degrees (counter-clockwise; negative = clockwise) and ' + K('Enter') + '.' },
  'group-copy': { t: 'Copy', b: 'A copy of the whole group, 20 ft over, becomes the group — drag it into place or type a move. ' + K('Alt') + '+drag a member also copies.' },
  'edit-type': { t: 'Edit this type', b: 'Opens the Home tool on this home\'s type with its settings showing (size, name, first floor, porch, deck, systems, floors, roof, setback). Changes reach every home of the type.' },
  'group-touch': { t: 'Group', b: 'On: a tap puts an item in the group or takes it out, and dragging any item of the group moves all of it — the same as Shift+click with it off, for touch screens. A tap on open ground keeps the group; turning it off ends the group. Shows on touch screens.' },
  'tree-prot': { t: 'Protect trees', b: 'On: a click or drag over trees protects them (again releases them), the same as Alt+click / Alt+drag with it off — for touch screens. Protected trees are never removed by grading or paving; their drip line turns red when anything is built inside it.' },
  'type-porch': { t: 'Porch and deck', b: 'Depth in feet, full width of the home: the porch on the front (the wall facing the road), the deck on the back. Every home of this type gets them; blank or 0 = none. Drawn in plan, 3D and DXF, and counted in the take-off (sf).' },
  'type-sb': { t: 'Setback for this type', b: 'This building type\'s own distance from the property line, on every edge, in place of the property\'s setbacks (e.g. a smaller one for sheds or dumpster enclosures, if the zoning allows it). Blank: the property\'s setbacks. Rows of homes keep to it too. None ship — enter the figures from the zoning code.' },
  'row-mix': { t: 'Pattern of home types', b: 'Type the order the rows repeat, one letter per home: AB alternates, AAB puts a B every third home, AAAA- leaves every fifth place open (clusters of four). Blank or one letter: one type. The rows are spaced for the widest type in the pattern. A home retyped by hand keeps its type until the pattern changes.' },
  'fit-plan': { t: 'Fit the plan', b: 'Zooms to everything drawn — the Sketch, property lines and the Site design (the surveyed site when nothing is). In 3D it frames the plan. Present starts with it.', k: K('Home') },
  'opt-add': { t: 'New option', b: 'Copies the option you\'re on and switches to the copy, so the next iteration starts from this one.' },
  'opt-more': { t: 'Options menu', b: 'Duplicate, start a blank option, rename or delete the current one.' },
  'opt-compare': { t: 'Compare options', b: 'Every option\'s numbers side by side; under each, its difference from the option on screen. Faded rows are the same in every option. Click a column heading or picture to switch to that option.' },
  metrics: { t: 'Live numbers', b: 'Update as you draw. Right-click them to pick which ones show here (Compare and the summary sheet keep them all). Impervious = roofs (porches included, decks not), paving and walks drawn in the Sketch ÷ site area (overlaps not netted out). Click Impervious to enter your runoff C values and rainfall intensity i; Peak Q = C·i·A in cfs (A in acres, C area-weighted) — the Rational Method as given in FHWA HEC-22, preliminary, feet sites only. Parking is provided / required from your ' + term('ratios', 'ratios') + ' — green meets it, amber within 10%, red short. ADA is accessible provided / required (2010 ADA Standards, Table 208.2). To pond = ground inside the survey that drains to the detention ponds on the proposed surface (steepest descent on the grid, low spots filling and spilling; water arriving from outside the survey isn\'t counted). Cut and fill are grid-based, preliminary, no shrink / swell. FAR = floor area ÷ site area inside the boundary; Homes / ac is gross density over the same area.' },
  'opt-cost': { t: 'Quantities and costs', b: 'The take-off from every item\'s components (right-click an item to choose them). Unit costs are yours: type them or import a CSV — the app has no built-in prices, so unpriced lines show “no source” and the total covers priced lines only (amber in the strip while some are unpriced).' },
  'cost-import': { t: 'Import costs', b: 'A CSV with a <b>key</b> column and a <b>unit_cost</b> column (the keys are the first column of an exported CSV, e.g. <code>lot.surface</code>). Imported costs replace those keys and keep the rest. Costs are saved with the project.' },
  'cost-export': { t: 'Export CSV', b: 'Every line — key, item, quantity, unit, your unit cost, total and whether the cost is yours — plus subtotal, contingency and total. Fill in the unit_cost column and import it back.' },
  components: { t: 'Components', b: 'What this item is built from. Tick what it has; the quantities feed the cost table ($ on the numbers strip). For homes a choice applies to every home of the same type.' },
  pond: { t: 'Detention pond', b: 'Uses this pad as a basin: its elevation becomes the bottom, side slopes as set. Storage is measured from the bottom up to the water surface you type (blank = the existing ground at its centre): V = A·h + P·r·h²/2 + π·r²·h³/3 (bottom area A, perimeter P, depth h, side slope r:1) — exact for a convex basin with even side slopes. While it is selected, the ground that drains to it (following the proposed surface downhill, low spots filling and spilling) is tinted on the plan, and its card gives that area; with C and i set (click Impervious), Q in = C·i·A of it (Rational Method; C = your C hard / C other weighted by the site\'s hard share). With C before and tc set too (and no typed release), the storage that ground needs by the same HEC-22 Eq. 10.4 as the site\'s (qo = C before × i × that area): the card turns green when the pond holds it, red when not. Preliminary; no outlet design.' },
  present: { t: 'Present', k: '`', b: 'Hides the side panel, toolbars and editors so the plan or 3D fills the screen — the views, options and numbers stay. Click Present again, or ' + K('`') + ' / ' + K('Esc') + ', to come back.' },
  phase: { t: 'Phase', b: 'Which construction phase this item is built in. Rows of homes, parking along a road and offset mains take their road\'s or line\'s phase until given their own (outlined = taken from its road or line). The cost table splits the total by phase; a new number appears once the last phase is used.' },
  'phase-view': { t: 'Homes by phase', b: 'Homes in each phase, in the phase\'s colour. Click to colour the plan by phase; click again to go back. While it is on, what you draw goes into the last phase you picked on a card. Set an item\'s phase from the numbers beside Components on its card.' },
  padwall: { t: 'Wall', b: 'Side slope 0 : 1 — a retaining wall all round the pad instead of a slope. Its length and face area (pad to the ground 2 ft outside, another pad counting at its own level) go into the components.' },
  services: { t: 'Services', b: 'Runs a service from this main to every home and shared building it is the nearest main (of its kind, with Services on) for — straight from the main to the nearest wall. Lengths go into each building\'s components and the cost table.' },
  'site-area': { t: 'Site area', b: 'The area behind homes / ac, FAR, impervious % and Peak Q. Blank = the area inside the property lines (' + K('Y') + '), or the surveyed site with none; type the parcel\'s acreage to use yours (shown beside Homes / ac).' },
  'parcel-pick': { t: 'From a parcel', b: 'Then click inside a parcel of the Existing site (Arkansas GIS Office parcels, where they loaded): its whole outline becomes the property line. Parcel lines are for reference, not a boundary survey.' },
  'rows-in': { t: 'Rows inside', b: 'Rows of homes along a road keep inside this property\'s setback line: a home that would cross it is left out, and the row fills back in when the road, the line or the setback moves. Untick to let rows run past it (those homes then show red).' },
  'road-els': { t: 'End elevations', b: 'Type the finished elevation at the road\'s start (S) and end (E); blank = what the profile gives (shown faint). The profile reaches a typed elevation as nearly as the Grade ≤ limit allows; where it can\'t, the elevations actually used show in amber beside them. Bend EL under More does the same at each bend (numbered from S). Roads or lots it meets still tie in.' },
  'swale-n': { t: 'Swale capacity', b: 'Type your Manning\'s n for the swale lining to see what it carries running full: Q = (1.486 / n) · A · R^(2/3) · S^(1/2) — HEC-22, Urban Drainage Design, 4th ed. (FHWA-HIF-24-006, 2024) §6.1.4 Eq. 6.5 — over the swale\'s own section (top width, depth, parabolic) at its slope, with the velocity. The ground that drains to the swale (following the proposed surface downhill) is tinted on the plan while it is selected, and its area shows here. With C and i set (click Impervious), its Rational Method Q = C·i·A shows too (C = your C hard / C other weighted by the site\'s hard share): green when the swale carries it, red when not. No n values ship. Preliminary.' },
  'drain-layer': { t: 'Drainage areas', b: 'The ground that drains to each detention pond, swale, rain garden and storm line\'s inlets, one colour each, following the proposed surface downhill (low spots fill and spill). Where one drains through another (a swale into a pond), the later one in the list is drawn on top. Click one of them to see its own area and flow. Preliminary.' },
  'rain-drain': { t: 'Rain garden drainage', b: 'The ground that drains to this rain garden (following the proposed surface downhill, low spots filling and spilling) is tinted on the plan while it is selected; its area shows here. With C and i set (click Impervious), its Rational Method Q = C·i·A (C = your C hard / C other weighted by the site\'s hard share). Preliminary.' },
  'pipe-n': { t: 'Pipe capacity', b: 'Type your Manning\'s n for the pipe to see what it carries flowing full at its size and slope, and the velocity: Q = (1.486 / n) · A · R^(2/3) · S^(1/2), full circle A = πD²/4, R = D/4 — HEC-22, Urban Drainage Design, 4th ed. (FHWA-HIF-24-006, 2024) §6.1.4 Eq. 6.5. Needs the size (in) and a start invert with a slope or end invert. A storm line with storm inlets on it (within 5 ft) also shows the ground draining to those inlets (following the proposed surface downhill) and, with C and i set (click Impervious), its Rational Method Q = C·i·A (C = your C hard / C other weighted by the site\'s hard share): the full capacity turns green when it carries that Q, red when not. No n values ship. Preliminary.' },
  'det-need': { t: 'Storage needed', b: 'Preliminary detention volume by the triangular hydrograph method of HEC-22, Urban Drainage Design, 4th ed. (FHWA-HIF-24-006, 2024), §10.3.1.3 Eq. 10.4: Vs = 0.5 · ti · (qi − qo), with ti = 2 × tc. qi = Peak Q from your C and i; qo = your Release, or blank = C before × i × site area. Type C before, tc and either one to see it; the Detention number then reads provided / needed (green when the ponds hold it). No figures ship — every input is yours. Not for final design.' },
  'road-k': { t: 'Vertical curves', b: 'K = horizontal length per 1 % change of grade, the measure of how gently the profile rounds over a crest and through a sag. Type the least K you allow for each (your figures, e.g. from your street standard for its design speed); each curve that falls short lengthens — only there — until both are met; a faint band on the profile marks those stretches. Blank = eased over ± 20 ft as before. Faint = the least K the profile has now; amber = what was reached where a typed K could not be met (a typed elevation, a cul-de-sac or the Grade ≤ limit is in the way). No K values ship.' },
  'road-profile': { t: 'Profile', b: 'Along the centreline from its start (S, left) to its end (E, right): existing ground grey, the graded road orange; highest and lowest elevations at the left; the grade from one dot to the next written over it where there\'s room. Vertical scale exaggerated. Drag a dot (S, each bend, E) up or down to set the elevation there (Shift for fine steps) — filled = set by you; double-click a dot to let it go back.' },
  setback: { t: 'Setback', b: 'Distance in from the property line that buildings must keep (homes, shared buildings, blocks). Each edge can take its own under More (edges numbered in drawing order; blank = this one). Buildings past the setback line, or outside every property line, turn red and count on the strip. Setbacks are yours to enter from the zoning that applies; none ship.' },
  'slope-layer': { t: 'Slope', b: 'Shades the ground by slope — the proposed grade wherever it is shown, else the existing. Green under 2 %, light green 2–5 %, yellow 5–8.33 %, orange 8.33–15 %, red 15–25 %, dark red over 25 %. Sources: 2 % and 5 % — 2010 ADA Standards 403.3 (cross slope 1:48, running slope 1:20); 8.33 % — 405.2 (ramp 1:12). 15 % and 25 % are drawing conventions. Plan and 3D ground; not in exports.' },
  layers: { t: 'Layers', b: 'Shown layers go into the preview, the PNG and the DXF. Click a group to show or hide it; ▾ opens its layers.' },
  projects: { t: 'Projects', b: 'Saving is manual — Save overwrites the open project, Save as new makes another. A project keeps the site, options, origin and north, layers, the site design and the sketch, in this browser on this computer. For a file you can move or send, use Save project file.' },
  'proj-file-save': { t: 'Save project file', b: 'Downloads the whole project — site, settings, every option\'s design and sketch — as one .c2r.json file to keep, send or open on another computer.' },
  'dz-save': { t: 'Export site design', b: 'Downloads only the grading of the current option (pads, walls, slopes, swales, brush work) as a design .json — into the project folder when one is chosen. The project file holds this too.' },
  'dz-open': { t: 'Import site design', b: 'Loads a design .json into the current option. A design made for a different site restores that site\'s boundary and settings, and opens after the survey.' },
  'img-export': { t: 'Image', b: 'One place for pictures of the plan. This view — exactly what is on screen (plan or 3D) as PNG or JPG; background, size, file type and legend are set in the Diagram tab\'s Export image step. Summary sheet — an 11 × 17 page with the plan, a 3D view, the numbers, every option side by side and the budget. Print sheet — the printable existing-site map with north arrow and scale (letter-proportioned, 300 dpi).' },
  'proj-file-open': { t: 'Open project file', b: 'Opens a .c2r.json project file, adds it to this browser\'s projects and re-surveys its site.' },

  // ---- Site design
  grading: { t: '1 · Grading tools', b: 'One toolbar on the map for grading and sketching — picking any tool switches to its mode. Brush ' + K('B') + ' (press again: Raise → Lower → Flatten → Smooth), Slope ' + K('G') + ', Wall ' + K('W') + ', Pad ' + K('P') + ', Pond ' + K('O') + ', Swale ' + K('S') + ', Trees ' + K('X') + ' (' + K('Alt') + '+click protects one), Remove buildings ' + K('C') + '. Their options open beside the toolbar. They work in plan and in 3D (right-drag orbits there). ' + K('Ctrl') + '+wheel brush size · right-click a feature to edit it · ' + K('Shift') + ' locks lines square and turns a rectangle pad while you drag · ' + K('Z') + ' grid (the Sketch\'s; ' + K('Alt') + ' skips it) · Select ' + K('V') + ' picks pads, ponds and sketched items alike · ' + K('Ctrl Z') + ' undo · ' + K('Esc') + ' stops. Wheel-drag (or hold ' + K('Space') + ') pans.' },
  earthwork: { t: '2 · Earthwork', b: 'Cut, fill and net volume of the changes so far — preliminary: measured on the grid, no shrink / swell. Display options (existing contours, labels, cut / fill colours) are in Settings › Site design.' },
  features: { t: '3 · Features', b: 'Pads, walls and slope runs stay editable: click one on the map (with a Slope, Wall or Pad tool) or in this list, change its numbers or drag its handles. ' + K('Del') + ' removes it.' },
  dzexport: { t: '4 · Save & export', b: 'Same origin, project north, datum and project folder as the Existing site tab. In Revit, link the new DXF next to the existing one, or build a second ' + term('toposolid', 'Toposolid') + ' from the CSV and set its phase to New Construction. The design also saves automatically in this browser for this site.' },
  'wall-elev': { t: 'Wall elevations', b: 'Start is where you began dragging. Leave End blank for a level top or bottom; different values make it slope. The high side is graded to TW, the low side to BW.' },

  // ---- Sketch
  planning: { t: '1 · Planning', b: 'Live totals for the whole plan. Tools are on the map\'s toolbar — hover each for its keys. A key for a tool that lives in another tab goes to that tab.' },
  sketch: { t: '1 · Sketch', b: 'Live totals for what you\'ve drawn. Tools are on the map\'s toolbar — hover each for its keys. Drawing ' + term('snap', 'snaps') + '. Floors: ' + term('floors', 'how they\'re counted') + '. Accessible spaces: ' + term('ada', 'how they\'re counted') + '. Sketches save with the site and with projects.' },
  'sk-select': { t: 'Select', k: 'V', b: 'Click to edit; drag to move; ⟳ rotate, ⤡ scale; drag a corner or an edge of the selection to reshape it ('+K('Shift')+' = any direction). ' + K('Shift') + '+click a second block to join, intersect or cut the two; ' + K('Shift') + '+click homes, trees, roads or other items (or ' + K('Shift') + '+drag a box over open ground) to group them — the group drags, copies (' + K('Alt') + '+drag), nudges (arrows, ' + K('Shift') + ' = 10 ft), turns (' + K('[') + ' ' + K(']') + ') and deletes together. ' + K('Ctrl') + '+drag a point, edge or face to move it (add ' + K('Shift') + ' for up / down). ' + K('Alt') + '+drag duplicates; ' + K('Alt') + '+click a corner removes it. The lengths beside a selection are live: click one (or ' + K('Tab') + ') and type a new length; ' + K('Tab') + ' goes on to the next side. ' + K('↑ ↓') + ' floors or slide rows · ' + K('Del') + ' delete.' },
  'bool-join': { t: 'Join', b: 'One block from both: everything either covers. Overlapping floors are counted once.' },
  'bool-intersect': { t: 'Intersect', b: 'Keeps only where the two blocks overlap.' },
  'bool-cut': { t: 'Cut', b: 'Takes the dashed (second) block out of the orange one — notches, courtyards, arcades, a tower carved out of a podium. The cutter is used up; Ctrl+Z brings it back.' },
  'sk-dim': { t: 'Dimension', k: 'R', b: 'Click two points, then where the dimension line goes. An end on a corner or edge stays with that item. Select a placed dimension to slide it, or type a new distance in its card: the item at its second end moves; an edge measured end to end changes length. In the options: show or hide them all (plan, 3D, images, proposed DXF) and the snap grid with its spacing (' + K('Z') + ' turns it on or off).' },
  fly: { t: 'Fly', b: 'A slow turn around the plan. Click or scroll in the view to stop and take over.' },
  'sk-mass': { t: 'Shapes', k: 'M', b: 'Quick blocks: drag a box, round, L, U or courtyard (' + K('1 2 3 4 5') + '), or click an outline and double-click. ' + K('Shift') + '+' + K('R') + ' changes the roof. They\'re ' + term('solid', 'solids') + ' you can keep shaping.' },
  'sk-point': { t: 'Add point', k: 'A', b: 'Click any edge — a block, lot, island or aisle — to put a new corner there. Keep the button down to drag it into place.' },
  'sk-radius': { t: 'Radius', k: 'F', b: 'Click a corner of a lot, island or planting bed, or a curb return where an aisle meets the lot or the street. A sharp corner takes the radius in the box; a box opens at the corner to type a different one (0 = sharp). Click a rounded corner to change it.' },
  'sk-walk': { t: 'Sidewalk', k: 'E', b: 'Drag a straight sidewalk, or click points and double-click. Width in the box (5 ft to start).' },
  'sk-plant': { t: 'Planting', k: 'J', b: 'Drag or click out a landscape area — pick what it is first: planting bed, lawn, patio / pavers, playground, dog park, community garden, rain garden / bioretention, meadow, woodland edge or gathering space (change it later in its card; a gathering space counts as hard surface); each has its own components in the cost table. Round its corners with the Radius tool.' },
  'sk-home': { t: 'Home', k: 'H', b: 'Click to place a home; drag along a lane to place a whole row, one every on-centre spacing (@, blank = width + 10 ft), turned to the lane. ' + K('1') + ' ' + K('2') + ' ' + K('3') + ' pick the type, ' + K('[') + ' ' + K(']') + ' turn it 15°, or type the angle; ' + K('0') + ' turns it along the contours (its width across the slope; also a selected home on its own). The tag beside it: the ground\'s fall under it and its slope across its width ↔ and depth ↕. Width × depth edit the type: every home of that type follows (rows and homes on their own), except a home ticked own in its card. Types start at placeholder sizes (A 16×24, B 20×28, C 24×32 ft) — not from any plan or code. Homes count as units in the numbers strip. ↔ sets a minimum separation between homes (edge to edge, your figure — no default, codes differ): homes closer than that get a red outline and Spacing in the numbers strip turns red. P sets parking spaces per home for the chosen type (blank = the residential ratio, counting each home as one unit). + adds another home type. Other places the buildings the homes share — community building, laundry, mail kiosk, dumpster enclosure, maintenance shed, pavilion — at the size beside it; they don\'t count as homes. In a home\'s card, Pad grades a level pad under it (tick all for the whole type); cut and fill count it.' },
  'sk-bound': { t: 'Property line', k: 'Y', b: 'Drag a rectangle or click the corners and double-click (or click the first corner) to close it. Snaps to the parcel lines of the Existing site. Type its setback in its card; the dashed line inside shows it. Its area becomes the site area behind Homes / ac, FAR, impervious % and Peak Q unless you type one. Goes to the proposed DXF on C-PROP and C-PROP-SBCK.' },
  'sk-util': { t: 'Utility', k: 'N', b: 'Structures: pick a chip — FH hydrant, WV valve, WM meter, MH manhole, CO cleanout, CI inlet, SMH storm manhole, TX transformer, LP light pole — and click to place each (the chip again goes back to lines); each counts in the cost table. Schematic utility lines: pick water, sanitary sewer, storm drain, electric, gas or telecom (and a size), then click the route and double-click or ' + K('Enter') + ' to finish. Colours follow the APWA Uniform Color Code. Each type\'s length goes to the cost table. No hydraulic or depth checks. A sewer or storm line takes inverts in its card: the start, then the end or a slope; it shows the slope and the cover over the pipe against the proposed ground, red below your minimums.' },
  'sk-tree': { t: 'Tree', k: 'T', b: 'Click to plant a tree with the crown size in the box, or drag out its crown. Shows in plan, 3D and the diagram; set its height in the card. Click a street tree to leave a gap in its row; click the dashed ring to bring it back.' },
  'sk-pen': { t: 'Draw', k: 'L', b: 'On the ground: a rectangle or outline becomes a flat shape to pull up. On a face: drag or click from edge to edge to split it — lines stop at the edges, and each part then pulls on its own. Or drag a rectangle inside it. ' + term('snap', 'Snaps') + ' as you go.' },
  'sk-push': { t: 'Push / Pull', k: 'U', b: 'Drag a face in or out. Tops snap to whole floors (' + K('Shift') + ' = free). ' + K('Ctrl') + ' always makes new sides. Type an exact distance in the box beside the tool.' },
  'sk-slope': { t: 'Pitch', k: 'Q', b: 'Drag across a face toward its high side; it tilts at the pitch in the box (walls lean out). The back edge stays put.' },
  'sk-lot': { t: 'Lot', k: 'K', b: 'Drag or click a parking lot; stalls lay out live with ' + term('ada', 'accessible spaces') + '. ' + K('[ ]') + ' turn the rows, ' + K('↑ ↓') + ' slide them. Buffer, islands and stall angle are on its card.' },
  'sk-island': { t: 'Island', k: 'I', b: 'A planter island — snaps to stall lines, aisles and the lot edge; the stalls under it go away. Corner radius on its card.' },
  'sk-drive': { t: 'Road', k: 'D', b: 'A road or drive aisle: drag a straight one or click a bent one. Clears the stalls it crosses; curb returns where it meets paving; an end off the paving gets a curb cut. Width and turn radius on its card.' },

  // ---- Diagram
  diagram: { t: '1 · Diagram', b: 'Annotate the site and sketch. Draw on the ground or on any block face; ' + K('F') + ' stands an annotation up (arrows on edge, lines as fences, regions as volumes). Colours come from the project\'s ' + term('scheme', 'colour scheme') + '. Works on the map and in 3D.' },
  'dg-select': { t: 'Select', k: 'V', b: 'Click an annotation to style it; drag to move it; drag its points. ' + K('F') + ' stands it up / lays it flat · ' + K('Alt') + '+drag duplicates · ' + K('Del') + ' deletes.' },
  'dg-arrow': { t: 'Arrow', k: 'A', b: 'Drag a straight arrow, or click points (it curves through them) and double-click.' },
  'dg-line': { t: 'Line', k: 'L', b: 'Drag a straight line, or click points and double-click. Stand it up for a fence or screen.' },
  'dg-region': { t: 'Region', k: 'R', b: 'Drag a rectangle or click an outline. Stand it up for a see-through volume.' },
  'dg-label': { t: 'Label', k: 'T', b: 'Click where it goes, then type in the card.' },
  'tagline': { t: 'What this makes', b: 'Preliminary topography from USGS 3DEP elevation (NAVD88) → Toposolid points (CSV) and 3D DXF contours, plus buildings, roads, trees and more from public map data. Not survey data.' },
  'more-topo': { t: 'More options', b: 'Smoothing, existing buildings in the surface, lidar roof heights, trees from lidar, and the coordinate system (State Plane zone).' },
  'dg-paint': { t: 'Paint', k: 'B', b: 'Click a building, tree, block, parking area or annotation to paint it the colour in the flyout. ' + K('Alt') + '+click picks up a colour · ' + K('Shift') + '+click puts it back to the default. Painted colours show in the Diagram tab only.' },
  'dg-colors': { t: 'Diagram colours', b: 'One colour for a whole category — existing buildings, trees, new blocks (or blocks by use). Items you paint with the Paint tool keep their own colour. Saved with the project; the Sketch tab keeps the use colours.' },
  'dg-north': { t: 'North arrow', b: 'An arrow lying on the 3D ground, pointing to true north. Drag it anywhere on the site; pick its colour, and raise it above the ground (over trees or roofs) with the height. It is part of the saved image.' },
  'dg-zone': { t: 'Highlighted zone', b: 'An area of the 3D ground that stands out: trace it point by point, or pick parcels and it follows their lot lines. It keeps its own fade, an outline, and the natural colour of the trees inside it.' },
  'dg-export': { t: 'Export image', b: 'Saves the 3D view at the size, file type and background set here. While the Plan view is up it saves the plan map as shown instead (PNG; the basemap tiles are left out).' },

  // ---- Settings
  settings: { t: 'Settings', b: 'All the detailed options, grouped by task. Your choices are remembered in this browser.' },
  imagery: { t: 'Aerial imagery', b: 'Automatic checks every service that might cover the site: blank or patchy ones are skipped, the real detail in each is measured from sample pixels, and the sharpest is used (sources within 10 % count as equal and the newer one wins).' },
  flow: { t: 'Water flow', b: 'Streaks run downhill. Blue lines are where runoff collects into a stream; blue areas fill with water before they spill. Follows the proposed grade wherever your design is shown (Site design, Sketch, Diagram, 3D Proposed). A picture of where water goes — no rainfall amounts, soils or pipes.' },
  hosted: { t: 'Hosted map data', b: 'Parking lots, sidewalks and street surfaces come from OpenStreetMap data this site hosts for the listed states (refreshed weekly). Elsewhere the app asks the public OpenStreetMap servers, which can be busy.' },
  smoothing: { t: 'Smooth contours', b: 'Removes lidar noise from the contour lines; the points stay raw.' },
  'bldg-lidar': { t: 'Building heights & roofs from lidar', b: 'Measures each footprint in the USGS ' + term('lidar', 'lidar') + ' point cloud (flat or sloped roofs). Larger download; footprints the lidar can\'t read keep their data height.' },
  trees: { t: 'Existing trees', b: 'Read from the USGS ' + term('lidar', 'lidar') + ' over the whole site at about 1–2 points per m²: a canopy height model (vegetation height above the lidar\'s own ground), treetops as local highs, and each crown grown down from its top. Gives position, height and crown spread — fine for diagrams, context and shade, not a tree survey (species, trunk size and condition need one). Leaf-off flights show smaller crowns.' },
  'curb-defaults': { t: 'Starting sizes', b: 'Stalls 9×18 ft; aisles 24 ft (90°), 18 ft one-way (60°), 13 ft one-way (45°); islands 9 ft wide with 3 ft corners; drive turn radius 15 ft. Typical starting sizes, not a code — change them per lot or aisle.' },
};
// Precision: every click-drawn outline or line takes typed lengths.
for (const k of ['sk-mass', 'sk-walk', 'sk-plant', 'sk-lot', 'sk-island', 'sk-drive', 'sk-util', 'sk-bound']) TIPS[k].b += ' While clicking points, type a length — ' + K("24'6\"") + ', ' + K('24-6') + ' or ' + K('24.5') + ' — and optionally ' + K(',90') + ' for the angle (° counter-clockwise from east), then ' + K('Enter') + ' to place the next point exactly. Without an angle it goes toward the cursor. The live length and angle show beside the cursor.';
TIPS.grading.b += ' While clicking points (polygon pads; slopes, walls and swales drawn point by point), type a length and optionally ' + K(',90') + ' for the angle, then ' + K('Enter') + ' — the readout shows what you typed. A selected pad takes an exact width, depth or diameter in its editor.';
for (const k of ['sk-mass', 'sk-lot', 'sk-island', 'sk-plant']) TIPS[k].b += ' While dragging a rectangle, type its size — ' + K('120,60') + ' — and ' + K('Enter') + '.';
TIPS['sk-drive'].b += ' Park puts 90° or parallel stalls along either side (counted as provided; accessible spaces are only laid out in lots). Grade ≤ in its card holds the road to that slope: the profile balances cut and fill and ties to roads and lots it meets; the side slopes run out to the ground. Copy · offset makes a parallel line (another road, a walk, a utility) at a typed distance. In its card: curb type each side (curb & gutter, rollover, ribbon, none), a cul-de-sac at the end (E) by its pavement radius (your figure; the bulb\'s curb takes the left side\'s type), a sidewalk along either side, and Homes: a type and L / R / Both puts a row along that side at its spacing and setback. The row belongs to the road — drag, bend or widen the road, change the type or spacing, draw another road through it, and the homes lay out again; a home you move or delete leaves its place open. Offset lines follow their road the same way until you edit them.';

// ---------------------------------------------------------------- tooltip engine
const LOCK_MS = 850;
let SHOW_MS = 2000;              // hover this long before a tip appears (Settings › General)
/** Hover delay before a tip appears, in ms. */
export function setTipDelay(ms) { SHOW_MS = Math.max(150, ms); }
let stack = [];               // [{ el (tooltip), anchor, locked, timer }]
let pending = null;

function content(a) {
  const key = a.dataset.tip, txt = a.dataset.tipText;
  const T = key ? TIPS[key] : null;
  if (!T && !txt) return null;
  const title = T?.t || a.dataset.tipTitle || '';
  const keys = T?.k ? `<span class="tip-keys">${K(T.k)}</span>` : '';
  return `${title ? `<div class="tip-h"><b>${title}</b>${keys}</div>` : ''}<div class="tip-b">${T ? T.b : escape(txt).replace(/\n/g, '<br>')}</div><i class="tip-lock"></i>`;
}
const escape = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function place(tip, a, level) {
  const r = a.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, W = innerWidth, H = innerHeight;
  // Panel items open to the right of the panel; everything else beside / below its anchor.
  const panel = a.closest('.panel, .settings-drawer');
  let x, y;
  if (panel && level === 0) { const pr = panel.getBoundingClientRect(); x = pr.right + 8; y = r.top - 6; }
  else { x = r.right + 10; y = r.top - 4; if (x + tw > W - 8) { x = r.left; y = r.bottom + 8; } }
  if (x + tw > W - 8) x = Math.max(8, W - tw - 8);
  if (y + th > H - 8) y = Math.max(8, H - th - 8);
  // Near the bottom (the numbers strip, the options): open above the anchor's row, never over its neighbours.
  if (!(panel && level === 0) && y + th > r.top + 2 && y < r.bottom && r.top - th - 8 >= 8) { y = r.top - th - 8; x = Math.min(Math.max(8, r.left), W - tw - 8); }
  tip.style.left = `${x}px`; tip.style.top = `${y}px`;
}
function open(a, level) {
  if (document.body.classList.contains('no-tips')) return;
  const html = content(a); if (!html) return;
  closeFrom(level);
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.innerHTML = html;
  const mode = document.body.dataset.mode; if (mode) tip.dataset.mode = mode;
  document.body.appendChild(tip);
  place(tip, a, level);
  requestAnimationFrame(() => tip.classList.add('in'));
  const s = { el: tip, anchor: a, locked: false };
  s.timer = setTimeout(() => { s.locked = true; tip.classList.add('locked'); }, LOCK_MS);
  tip.addEventListener('mouseleave', e => { if (!stack.some(t => t.el.contains(e.relatedTarget))) setTimeout(checkClose, 60); });
  stack.push(s);
}
function closeFrom(level) {
  while (stack.length > level) { const s = stack.pop(); clearTimeout(s.timer); s.el.remove(); }
}
let lastMove = null;
function checkClose() {
  // Keep tips the cursor is over (or whose anchor it's over); a locked tip also keeps its parents.
  const el = lastMove;
  let keep = 0;
  for (let i = 0; i < stack.length; i++) {
    const s = stack[i];
    if (el && (s.el.contains(el) || s.anchor.contains(el))) keep = i + 1;
  }
  closeFrom(keep);
}

export function initTips() {
  // Touch screens: a tap also fires mouseover, which would leave a hover tip hanging — taps never open tips.
  let touchT = 0;
  document.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { touchT = Date.now(); clearTimeout(pending); closeFrom(0); } }, true);
  document.addEventListener('mouseover', e => {
    if (Date.now() - touchT < 2000) return;
    lastMove = e.target;
    // Plain title attributes become styled tips too (and the browser's own tooltip goes away).
    const tt = e.target.closest?.('[title]');
    if (tt && !tt.dataset.tip && !tt.closest('.leaflet-control-attribution')) { tt.dataset.tipText = tt.getAttribute('title'); tt.removeAttribute('title'); }
    const a = e.target.closest?.('[data-tip], [data-tip-text]');
    clearTimeout(pending);
    if (!a) { setTimeout(checkClose, 80); return; }
    // Inside a tooltip: nested terms open the next level once that tooltip is locked.
    const host = stack.findIndex(s => s.el.contains(a));
    if (host >= 0) {
      if (!stack[host].locked) return;
      if (stack[host + 1]?.anchor === a) return;
      pending = setTimeout(() => open(a, host + 1), 350);   // inside a locked tip, terms open quickly
      return;
    }
    if (stack[0]?.anchor === a) return;
    pending = setTimeout(() => open(a, 0), SHOW_MS);
  });
  document.addEventListener('mousemove', e => { lastMove = e.target; }, { passive: true });
  document.addEventListener('mousedown', e => { if (!stack.some(s => s.el.contains(e.target))) { clearTimeout(pending); closeFrom(0); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeFrom(0); });
  window.addEventListener('blur', () => closeFrom(0));
  // Any title attribute on a tip anchor would double up with the browser's own tooltip.
  for (const a of document.querySelectorAll('[data-tip][title]')) a.removeAttribute('title');
}

// ---------------------------------------------------------------- coach notes
let coachEl = null, coachT = 0;
/** A short note at the bottom of the map (fades after a few seconds; hover keeps it). */
export function coach(text, host = document.querySelector('.stage')) {
  if (!text || document.body.classList.contains('no-coach')) return;
  if (!coachEl) {
    coachEl = document.createElement('div'); coachEl.className = 'coach';
    coachEl.addEventListener('mouseenter', () => clearTimeout(coachT));
    coachEl.addEventListener('mouseleave', () => { coachT = setTimeout(() => coachEl.classList.remove('in'), 1500); });
  }
  if (coachEl.parentElement !== host) host.appendChild(coachEl);
  coachEl.innerHTML = text;
  coachEl.classList.add('in');
  clearTimeout(coachT); coachT = setTimeout(() => coachEl.classList.remove('in'), 5500);
}
/** Show a hint element's text as a coach note whenever it changes, while its tab (mode) is open. */
export function coachFrom(el, mode) {
  if (!el) return;
  let last = '';
  new MutationObserver(() => {
    const t = el.innerHTML.trim();
    if (t && t !== last && !el.closest('[hidden]') && (!mode || [].concat(mode).includes(document.body.dataset.mode))) coach(t);
    last = t;
  }).observe(el, { childList: true, characterData: true, subtree: true });
}
