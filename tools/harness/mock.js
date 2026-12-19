// Harness mocks: every outside service the app calls is answered locally.
// - USGS 3DEP catalog + exportImage -> a synthetic hilly Hot Springs terrain as a float32 GeoTIFF
// - map/aerial tiles and image exports -> a textured stand-in tile
// - everything else outside localhost -> empty JSON (features: []) so the app's fallbacks run
const fs = require('fs');
const path = require('path');

const TILE = fs.readFileSync(path.join(__dirname, 'aerial-tile.png'));

/** Synthetic terrain (metres) at lon/lat: ridge to the NW, valley to the SE, rolling hills. */
function terrain(lon, lat) {
  const x = (lon + 93.112) * 92000, y = (lat - 34.490) * 111320; // metres from site centre
  return 175 + 0.035 * (y - x) + 6 * Math.sin(x / 90) * Math.cos(y / 120) + 3 * Math.sin((x + y) / 45);
}

/** Minimal little-endian float32 GeoTIFF (one strip, ModelPixelScale + ModelTiepoint + GeoKeys for EPSG:4326). */
function geotiff(bbox, w, h) {
  const [W, S, E, N] = bbox;
  const data = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const lon = W + (E - W) * (i + 0.5) / w, lat = N - (N - S) * (j + 0.5) / h;
    data.writeFloatLE(terrain(lon, lat), (j * w + i) * 4);
  }
  const entries = [];
  const extra = []; let extraLen = 0;
  const headerLen = 8;
  const add = (tag, type, count, valueBuf) => entries.push({ tag, type, count, valueBuf });
  const u16 = a => { const b = Buffer.alloc(a.length * 2); a.forEach((v, k) => b.writeUInt16LE(v, k * 2)); return b; };
  const u32 = a => { const b = Buffer.alloc(a.length * 4); a.forEach((v, k) => b.writeUInt32LE(v, k * 4)); return b; };
  const f64 = a => { const b = Buffer.alloc(a.length * 8); a.forEach((v, k) => b.writeDoubleLE(v, k * 8)); return b; };
  const nEntries = 13;
  const ifdLen = 2 + nEntries * 12 + 4;
  const dataOff = headerLen + ifdLen;
  const extraOff0 = dataOff + data.length;
  add(256, 4, 1, u32([w])); add(257, 4, 1, u32([h])); add(258, 3, 1, u16([32])); add(259, 3, 1, u16([1]));
  add(262, 3, 1, u16([1])); add(273, 4, 1, u32([dataOff])); add(277, 3, 1, u16([1])); add(278, 4, 1, u32([h]));
  add(279, 4, 1, u32([data.length])); add(339, 3, 1, u16([3]));
  add(33550, 12, 3, f64([(E - W) / w, (N - S) / h, 0]));
  add(33922, 12, 6, f64([0, 0, 0, W, N, 0]));
  add(34735, 3, 12, u16([1, 1, 0, 2, 1024, 0, 1, 2, 2048, 0, 1, 4326]));
  entries.sort((a, b) => a.tag - b.tag);
  const ifd = Buffer.alloc(ifdLen);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach((en, k) => {
    const o = 2 + k * 12;
    ifd.writeUInt16LE(en.tag, o); ifd.writeUInt16LE(en.type, o + 2); ifd.writeUInt32LE(en.count, o + 4);
    if (en.valueBuf.length <= 4) en.valueBuf.copy(ifd, o + 8);
    else { ifd.writeUInt32LE(extraOff0 + extraLen, o + 8); extra.push(en.valueBuf); extraLen += en.valueBuf.length; }
  });
  const head = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
  return Buffer.concat([head, ifd, data, ...extra]);
}

async function install(context, log = () => {}) {
  await context.route(url => !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url.href), async route => {
    const u = new URL(route.request().url());
    const host = u.hostname;
    if (host === 'elevation.nationalmap.gov') {
      if (u.pathname.endsWith('/query')) {
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ features: [{ attributes: { OBJECTID: 1, Name: 'USGS one meter x50y382 AR', title: 'USGS one meter x50y382 AR (synthetic harness terrain)', StartDate: '20170101', EndDate: '20171231', VerticalDatum: 'NAVD88' } }] }) });
      }
      if (u.pathname.endsWith('/exportImage')) {
        const bbox = u.searchParams.get('bbox').split(',').map(Number);
        const [w, h] = u.searchParams.get('size').split(',').map(Number);
        return route.fulfill({ contentType: 'image/tiff', body: geotiff(bbox, w, h) });
      }
    }
    if (/\.(png|jpe?g)(\?|$)/i.test(u.pathname) || /\/tile\/|\/MapServer\/export|\/ImageServer\/exportImage|\/export\b/.test(u.pathname)) {
      return route.fulfill({ contentType: 'image/png', body: TILE });
    }
    log('mock-empty ' + host + u.pathname);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ features: [], elements: [], results: [] }) });
  });
}

module.exports = { install, terrain };
