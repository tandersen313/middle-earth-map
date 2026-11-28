// ---------------------------------------------------------------------------
// make-heightmap.js
//
// Builds a rough Third Age Middle-earth height map AND colour map from the
// feature list in scripts/third-age-features.json (coastline, mountain
// ranges, hills, the Anduin, lakes, coloured regions). Edit that file and
// run this again to reshape or recolour the land.
//
// Run it with:   npm run heightmap
//
// Output (both 1000 × 800 pixels = 2 miles per pixel):
//   public/terrain/third-age-generated.png
//     Height map. Greyscale: black = deep sea, white = highest peaks.
//   public/terrain/third-age-generated-colours.png
//     Colour map: the ground colour of the land (grass, forest, ash, sand…).
//     The 3D terrain uses it for lowland and hills; peaks stay rock and snow.
// It always overwrites its own output files, but never touches third-age.png
// (the name to use for a height map you draw yourself).
//
// For every pixel we work out the height step by step:
//   1. Sea or land? (is the point inside the coastline shape?)
//   2. Land gets gentle rolling lowland, sloping down to sea level at the coast.
//   3. Mountain ranges add a ridge that's highest along their line.
//   4. Hills add a rounded bump (or a cone, for Mount Doom).
//   5. Lakes and the river are carved down to just below sea level.
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const FEATURES_FILE = path.resolve('scripts/third-age-features.json');
const OUTPUT = path.resolve('public/terrain/third-age-generated.png');
const COLOUR_OUTPUT = path.resolve('public/terrain/third-age-generated-colours.png');

const MAP_WIDTH = 2000; // miles – must match src/terrain.js
const MAP_HEIGHT = 1600;
const WIDTH = 1000; // pixels
const HEIGHT = 800;
const SEA_LEVEL = 0.1; // must match src/terrain.js
const SEED = 7;

const features = JSON.parse(fs.readFileSync(FEATURES_FILE, 'utf8'));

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

// The coastline as a closed loop (last point joins back to the first).
const coast = features.coastline.points;
const coastLoop = [...coast, coast[0]];

// --- The height of one spot on the map ---------------------------------------------

function heightAt(x, y) {
  const coastDistance = distanceToLine(x, y, coastLoop);

  // 1. Sea: gets deeper the further from the shore, down to about 60 miles out.
  if (!insideShape(x, y, coast)) {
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
    const d = distanceToLine(wx, wy, range.points);
    if (d > range.width * 7) continue; // too far away to matter – skip for speed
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
    const d = distanceToLine(x, y, river.points);
    const channel = SEA_LEVEL - 0.015;
    h = channel + (h - channel) * smoothstep(river.width, river.width * 5, d);
  }

  return h;
}

// --- The ground colour of one spot on the map ----------------------------------------

// "#6f9a4c" -> [111, 154, 76]
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const defaultColour = hexToRgb(features.defaultLandColour);
const regions = features.regions.map((r) => ({ ...r, rgb: hexToRgb(r.colour) }));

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

// --- Draw every pixel of both images ---------------------------------------------------

console.log('Generating height map and colour map… (takes a few seconds)');
const heightPng = new PNG({ width: WIDTH, height: HEIGHT });
const colourPng = new PNG({ width: WIDTH, height: HEIGHT });
for (let py = 0; py < HEIGHT; py++) {
  for (let px = 0; px < WIDTH; px++) {
    // The middle of this pixel, in map miles.
    const x = ((px + 0.5) / WIDTH) * MAP_WIDTH;
    const y = ((py + 0.5) / HEIGHT) * MAP_HEIGHT;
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

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true }); // create the folder if missing
fs.writeFileSync(OUTPUT, PNG.sync.write(heightPng));
fs.writeFileSync(COLOUR_OUTPUT, PNG.sync.write(colourPng));
console.log(`Wrote ${OUTPUT}`);
console.log(`Wrote ${COLOUR_OUTPUT}`);
