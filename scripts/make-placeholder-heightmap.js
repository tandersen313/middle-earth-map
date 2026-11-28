// ---------------------------------------------------------------------------
// make-placeholder-heightmap.js
//
// Creates a TEST height map so we can build the 3D scene before you draw
// your real one. It is NOT a map of Middle-earth – just random hills, a
// couple of mountain ridges, and a sea along the west edge.
//
// Run it with:   npm run heightmap
// To replace an existing file:   npm run heightmap -- --force
//
// Output: public/terrain/third-age.png
//   • Greyscale: black = lowest (deep sea), white = highest (peaks).
//   • 640 × 512 pixels, the same 5:4 shape as our 2000 × 1600 mile map.
// ---------------------------------------------------------------------------

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs'; // small free library that writes PNG files

const WIDTH = 640;
const HEIGHT = 512;
const SEED = 42; // change this number to get a different random landscape
const OUTPUT = path.resolve('public/terrain/third-age.png');

// Safety check: don't overwrite a height map you drew by hand.
if (fs.existsSync(OUTPUT) && !process.argv.includes('--force')) {
  console.log(`${OUTPUT} already exists – not overwriting it.`);
  console.log('Use "npm run heightmap -- --force" if you really want to replace it.');
  process.exit(0);
}

// --- Random-number helpers --------------------------------------------------

// Gives a repeatable "random" number between 0 and 1 for each grid point
// (ix, iy). Same inputs always give the same output, so the map is stable.
function hash(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(SEED, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

// Smoothly blends between 0 and 1 (avoids sharp creases in the hills).
function smooth(t) {
  return t * t * (3 - 2 * t);
}

// "Value noise": random values on a grid, smoothly blended in between.
// Gives gentle rolling bumps.
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

// Stack several layers of noise (big bumps + smaller bumps + tiny bumps).
// This is called "fractal noise" and looks much more like real land.
function fractalNoise(x, y) {
  let total = 0, amplitude = 0.5, frequency = 1;
  for (let layer = 0; layer < 5; layer++) {
    total += noise(x * frequency, y * frequency) * amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total; // roughly 0..1
}

// Returns 0 below edge0, 1 above edge1, and a smooth blend in between.
function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return smooth(t);
}

// --- Build the landscape ------------------------------------------------------

const png = new PNG({ width: WIDTH, height: HEIGHT });

for (let py = 0; py < HEIGHT; py++) {
  for (let px = 0; px < WIDTH; px++) {
    // u and v go from 0 to 1 across the map (u = west→east, v = north→south).
    const u = px / WIDTH;
    const v = py / HEIGHT;

    // 1. Rolling hills everywhere.
    let h = 0.05 + fractalNoise(u * 6, v * 5) ** 1.5 * 0.7;

    // 2. A wiggly north–south mountain ridge.
    const ridgeX = 0.55 + 0.03 * Math.sin(v * 9);
    const ridge = Math.exp(-(((u - ridgeX) / 0.05) ** 2));
    h += ridge * 0.55 * (1 - smoothstep(0.6, 0.7, v)) * (0.4 + 0.9 * fractalNoise(u * 25, v * 25));

    // 3. A shorter east–west ridge in the south.
    const ridgeY = 0.75 + 0.02 * Math.sin(u * 12);
    const ridge2 = Math.exp(-(((v - ridgeY) / 0.04) ** 2));
    h += ridge2 * 0.5 * (0.4 + 0.9 * fractalNoise(u * 25 + 9, v * 25)) * smoothstep(0.3, 0.38, u) * (1 - smoothstep(0.6, 0.68, u));

    // 4. Sea along the west edge: the coastline wobbles using noise.
    const coast = 0.12 + (noise(v * 6, 3.7) - 0.5) * 0.12;
    h *= smoothstep(coast - 0.05, coast + 0.05, u);

    // Convert 0..1 into a 0..255 grey value.
    const grey = Math.round(Math.min(1, Math.max(0, h)) * 255);

    // Each pixel has 4 numbers: red, green, blue, alpha (opacity).
    const i = (py * WIDTH + px) * 4;
    png.data[i] = grey;
    png.data[i + 1] = grey;
    png.data[i + 2] = grey;
    png.data[i + 3] = 255;
  }
}

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(OUTPUT, PNG.sync.write(png));
console.log(`Wrote placeholder height map: ${OUTPUT}`);
