// ---------------------------------------------------------------------------
// make-heightmap.js
//
// Builds a rough height map AND colour map for each Age from its feature
// list (land outlines, mountain ranges, hills, rivers, lakes, coloured
// regions). Edit a features file and run this again to reshape the land.
//
// Run it with:   npm run heightmap
//
// Feature files (in scripts/) and what they produce (in public/terrain/):
//   third-age-features.json  -> third-age-generated.png (+ -colours.png)
//   second-age-features.json -> second-age-generated.png (+ -colours.png)
//   first-age-features.json  -> first-age-generated.png (+ -colours.png)
// A features file can say "extends": "another-file.json" (or a list of
// files) to start from those files' features and only list what's
// different. The Second Age file extends the Third Age and Valinor files and
// adds Númenor. "remove": { "lands": ["Middle-earth"] } drops named entries
// from the files it extends (the First Age swaps in its own coastline,
// because Beleriand hadn't yet sunk).
//
// Each map covers the whole world frame in src/mapFrame.js (6100 × 2500
// miles) at 2 miles per pixel = 3050 × 1250 pixels.
//   …-generated.png          Height map. Greyscale: black = deep sea, white = highest peaks.
//   …-generated-colours.png  Colour map: the ground colour of the land (grass,
//                            forest, ash, sand…). The 3D terrain uses it for lowland
//                            and hills; peaks stay rock and snow.
// It always overwrites its own output files, but never touches third-age.png
// (the name to use for a height map you draw yourself).
//
// For every pixel we work out the height step by step:
//   1. Sea or land? (is the point inside any land outline?)
//   2. Land gets gentle rolling lowland, sloping down to sea level at the coast.
//   3. Mountain ranges add a ridge that's highest along their line.
//   4. Hills add a rounded bump (or a cone, for Mount Doom).
//   5. Lakes and rivers are carved down to just below sea level.
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { MAP_MIN_X, MAP_MIN_Y, MAP_WIDTH, MAP_HEIGHT, SEA_LEVEL } from '../src/mapFrame.js';

// Which feature files to build, and the file name each one's maps get.
const MAPS = [
  { features: 'first-age-features.json', output: 'first-age-generated' },
  { features: 'third-age-features.json', output: 'third-age-generated' },
  { features: 'second-age-features.json', output: 'second-age-generated' },
];

const MILES_PER_PIXEL = 2;
const WIDTH = MAP_WIDTH / MILES_PER_PIXEL; // 2200 pixels
const HEIGHT = MAP_HEIGHT / MILES_PER_PIXEL; // 800 pixels
const SEED = 7;

// Read a features file. If it "extends" another, start with that file's
// features and add this file's on top (lists are joined together).
const LIST_KEYS = ['lands', 'ranges', 'hills', 'rivers', 'lakes', 'regions'];

function loadFeatures(fileName) {
  const own = JSON.parse(fs.readFileSync(path.resolve('scripts', fileName), 'utf8'));
  if (!own.extends) return own;

  // Start from the extended file(s), joined together in order.
  const parents = [own.extends].flat().map(loadFeatures);
  const base = Object.assign({}, ...parents);
  for (const key of LIST_KEYS) base[key] = parents.flatMap((p) => p[key] ?? []);

  // Drop any entries this file asks to remove (by name)…
  for (const [key, names] of Object.entries(own.remove ?? {})) {
    base[key] = base[key].filter((item) => !names.includes(item.name));
  }
  // …then add this file's own entries.
  const merged = { ...base, ...own };
  for (const key of LIST_KEYS) merged[key] = [...base[key], ...(own[key] ?? [])];
  return merged;
}

// The features currently being drawn (set by buildMap() for each file).
let features, lands, defaultColour, regions;

// --- Noise helpers (same idea as before: repeatable random bumpiness) ----------

function hash(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(SEED, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  const top = a + (b - a) * fx, bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}
// Several layers of noise stacked: big gentle bumps plus smaller detail.
function fractalNoise(x, y, layers = 5) {
  let total = 0, amplitude = 0.5, frequency = 1, max = 0;
  for (let i = 0; i < layers; i++) {
    total += noise(x * frequency, y * frequency) * amplitude;
    max += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / max; // 0..1
}
// "Ridged" noise: sharp crests instead of round bumps – looks like peaks.
function ridgedNoise(x, y) {
  return 1 - Math.abs(fractalNoise(x, y, 4) * 2 - 1);
}
function smoothstep(edge0, edge1, value) {
  return smooth(Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0))));
}

// --- Geometry helpers -------------------------------------------------------------

// A box around a list of points: { minX, minY, maxX, maxY }. Used to skip
// far-away features quickly – if a pixel is far from the box, it's at least
// that far from every point inside it.
function boxAround(points) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
function distanceToBox(x, y, box) {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dy = Math.max(box.minY - y, 0, y - box.maxY);
  return Math.hypot(dx, dy);
}

// Shortest distance (miles) from point (x, y) to a line made of several points.
function distanceToLine(x, y, points) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1];
    const dx = bx - ax, dy = by - ay;
    // How far along the segment the closest point is (0 = at a, 1 = at b).
    let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
    t = Math.min(1, Math.max(0, t));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

// Is (x, y) inside the shape? Count how many edges a line going right from
// the point crosses: odd = inside, even = outside.
function insideShape(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// --- The height of one spot on the map ---------------------------------------------

function heightAt(x, y) {
  // Distance to the nearest coast of any land, and whether we're on land.
  let coastDistance = Infinity;
  let onLand = false;
  for (const land of lands) {
    // Only measure the coast exactly when it's within 60 miles (that's as far
    // as the coast affects the height); otherwise the box distance will do.
    const roughDistance = distanceToBox(x, y, land.box);
    coastDistance = Math.min(coastDistance, roughDistance > 60 ? roughDistance : distanceToLine(x, y, land.loop));
    if (roughDistance === 0 && insideShape(x, y, land.points)) onLand = true;
  }

  // 1. Sea: gets deeper the further from the shore, down to about 60 miles out.
  if (!onLand) {
    const depth = Math.min(coastDistance / 60, 1);
    return SEA_LEVEL - 0.015 - depth * 0.07 + (noise(x / 50, y / 50) - 0.5) * 0.01;
  }

  // 2. Lowland: gentle rolling country, a little over sea level...
  let h = 0.13 + fractalNoise(x / 140, y / 140) * 0.1 + (noise(x / 15, y / 15) - 0.5) * 0.015;
  // ...which slopes down to just above sea level over the last 25 miles to the coast.
  const inland = smoothstep(0, 25, coastDistance);
  h = 0.103 + (h - 0.103) * inland;

  // 3. Mountain ranges: a ridge along each line, roughened with ridged noise.
  //    Where ranges meet (e.g. Gundabad) take the highest, rather than adding.
  //    We measure distance from a slightly "wobbled" point, so the ranges come
  //    out wavy and irregular rather than ruler-straight.
  const wx = x + (noise(x / 45, y / 45) - 0.5) * 24;
  const wy = y + (noise(x / 45 + 50, y / 45) - 0.5) * 24;
  const rough = 0.5 + 0.7 * ridgedNoise(x / 18, y / 18); // jagged peaks
  const alongRange = 0.75 + 0.5 * noise(x / 60 + 100, y / 60); // some stretches higher than others
  // Ranges swell and narrow along their length rather than being an even wall.
  const widthVariation = 0.7 + 0.6 * noise(x / 80 + 700, y / 80);
  let mountains = 0;
  for (const range of features.ranges) {
    if (distanceToBox(wx, wy, range.box) > range.width * 7) continue; // too far away to matter – skip for speed
    const d = distanceToLine(wx, wy, range.points);
    const width = range.width * widthVariation;
    const crest = Math.exp(-((d / width) ** 2)); // 1 on the line, fading out
    const foothills = 0.25 * Math.exp(-((d / (width * 2.5)) ** 2)); // broad lower skirt
    const value = range.height * (crest * rough * alongRange + foothills * (0.6 + 0.4 * rough));
    mountains = Math.max(mountains, value);
  }
  h += mountains * inland;

  // 4. Hills: a smooth bump that is highest in the middle.
  for (const hill of features.hills) {
    const d = Math.hypot(x - hill.x, y - hill.y);
    if (d < hill.radius) h += hill.height * (1 - smoothstep(0, hill.radius, d));
  }

  // 5a. Lakes: flatten down to below sea level inside the oval, with a
  //     sloping shore just outside it.
  for (const lake of features.lakes) {
    const e = Math.hypot((x - lake.x) / lake.radiusX, (y - lake.y) / lake.radiusY); // <1 = inside
    const floor = SEA_LEVEL - 0.03;
    h = Math.min(h, floor + (h - floor) * smoothstep(0.9, 1.35, e));
  }

  // 5b. Rivers: a water channel `width` miles either side of the line. Over
  //     the next (width × 4) miles the land blends back up to its normal
  //     height, making a valley – or a gorge, where the river cuts through
  //     hills. Bigger rivers get wider valleys.
  for (const river of features.rivers) {
    if (distanceToBox(x, y, river.box) > river.width * 5) continue; // too far to matter
    const d = distanceToLine(x, y, river.points);
    const channel = SEA_LEVEL - 0.015;
    h = channel + (h - channel) * smoothstep(river.width, river.width * 5, d);
  }

  return h;
}

// --- The ground colour of one spot on the map ----------------------------------------

// "#6f9a4c" -> [111, 154, 76]
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// How far (miles) a point is INSIDE a region: positive inside, negative
// outside, 0 on the border.
function insideDistance(x, y, region) {
  if (region.points) {
    const d = distanceToLine(x, y, [...region.points, region.points[0]]);
    return insideShape(x, y, region.points) ? d : -d;
  }
  // Oval: e < 1 inside. (1 - e) × size is a good-enough distance estimate.
  const e = Math.hypot((x - region.x) / region.radiusX, (y - region.y) / region.radiusY);
  return (1 - e) * Math.min(region.radiusX, region.radiusY);
}

function colourAt(x, y) {
  // Start with the default grass, slightly varied so it isn't flat paint.
  const shade = 0.9 + 0.2 * fractalNoise(x / 60 + 300, y / 60, 3);
  let rgb = defaultColour.map((c) => c * shade);

  // Wobble the borders a little so regions don't look cut out with scissors.
  const wobble = (noise(x / 30 + 500, y / 30) - 0.5) * 20;

  // Paint each region on top, fading in across its `edge` width.
  for (const region of regions) {
    const d = insideDistance(x, y, region) + wobble;
    const amount = smoothstep(-region.edge / 2, region.edge / 2, d); // 0 outside .. 1 inside
    if (amount > 0) rgb = rgb.map((c, i) => c + (region.rgb[i] * shade - c) * amount);
  }
  return rgb;
}

// --- Draw every pixel of both images, for each Age ------------------------------------

function buildMap({ features: fileName, output }) {
  features = loadFeatures(fileName);
  // Each land outline as a closed loop (last point joins back to the first).
  lands = features.lands.map((land) => ({
    ...land,
    loop: [...land.points, land.points[0]],
    box: boxAround(land.points),
  }));
  for (const item of [...features.ranges, ...features.rivers]) item.box = boxAround(item.points);
  defaultColour = hexToRgb(features.defaultLandColour);
  regions = features.regions.map((r) => ({ ...r, rgb: hexToRgb(r.colour) }));

  console.log(`Generating ${output} from ${fileName}… (takes a few seconds)`);
  const heightPng = new PNG({ width: WIDTH, height: HEIGHT });
  const colourPng = new PNG({ width: WIDTH, height: HEIGHT });
  for (let py = 0; py < HEIGHT; py++) {
    for (let px = 0; px < WIDTH; px++) {
      // The middle of this pixel, in map miles.
      const x = MAP_MIN_X + (px + 0.5) * MILES_PER_PIXEL;
      const y = MAP_MIN_Y + (py + 0.5) * MILES_PER_PIXEL;
      const i = (py * WIDTH + px) * 4; // each pixel = 4 numbers: red, green, blue, alpha

      const grey = Math.round(Math.min(1, Math.max(0, heightAt(x, y))) * 255);
      heightPng.data[i] = heightPng.data[i + 1] = heightPng.data[i + 2] = grey;
      heightPng.data[i + 3] = 255;

      const [r, g, b] = colourAt(x, y);
      colourPng.data[i] = Math.round(Math.min(255, r));
      colourPng.data[i + 1] = Math.round(Math.min(255, g));
      colourPng.data[i + 2] = Math.round(Math.min(255, b));
      colourPng.data[i + 3] = 255;
    }
  }

  const heightFile = path.resolve('public/terrain', `${output}.png`);
  const colourFile = path.resolve('public/terrain', `${output}-colours.png`);
  fs.mkdirSync(path.dirname(heightFile), { recursive: true }); // create the folder if missing
  fs.writeFileSync(heightFile, PNG.sync.write(heightPng));
  fs.writeFileSync(colourFile, PNG.sync.write(colourPng));
  console.log(`  wrote ${heightFile}`);
  console.log(`  wrote ${colourFile}`);
}

for (const map of MAPS) buildMap(map);
