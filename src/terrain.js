// ---------------------------------------------------------------------------
// terrain.js – turns a greyscale height map image into 3D land.
//
// How it works, in plain terms:
//   1. Load the PNG and read the brightness of every pixel (0 = black, 1 = white).
//   2. Make a flat sheet the size of the map, cut into a fine grid of points.
//   3. Push each grid point upward by the brightness at that spot in the image.
//   4. Colour each point by its height (sea floor, sand, grass, rock, snow).
//      If there's a colour map (a second image giving the ground colour –
//      ash for Mordor, dark green for Mirkwood…), blend that in: fully on
//      lowland, partly on hills and mountainsides, not at all on snow.
//   5. Add a flat, slightly see-through blue sheet at sea level for the water.
//
// Both the land and the sea use bendMaterial() from globe.js, so they curve
// into a globe after the Downfall of Númenor.
//
// MAP COORDINATES (used by places.json and journeys.json):
//   x = miles east, y = miles south – see src/mapFrame.js for the map's edges.
// The functions mapToWorld() and getHeightAt() convert those into 3D positions.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import {
  MAP_MIN_X, MAP_MIN_Y, MAP_WIDTH, MAP_HEIGHT, MAP_CENTRE_X, MAP_CENTRE_Y, SEA_LEVEL,
} from './mapFrame.js';
import { bendMaterial } from './globe.js';

// The map's size and edges live in mapFrame.js. The height map image is
// stretched to fit, so it can be any resolution – just keep the same shape
// (6100 × 2500 miles, i.e. 61:25).
export { SEA_LEVEL };

// How tall pure white is, in our world units (miles).
// Real mountains are ~3 miles high, which would look almost flat at this
// scale, so we exaggerate heights to make the landscape readable.
export const MAX_HEIGHT = 60;

// (Any brightness below SEA_LEVEL – 10% grey – is underwater.)

// How many grid squares the land is cut into. More = smoother but slower.
// About 3 miles per square: fine enough for small rivers to show, while
// keeping the whole world (over a million points) quick to build.
const GRID_X = Math.round(MAP_WIDTH / 3);
const GRID_Y = Math.round(MAP_HEIGHT / 3);

// Colour bands from low to high. Each entry: [height fraction 0..1, colour].
// Colours in between two bands are blended smoothly.
const COLOUR_BANDS = [
  [0.0, new THREE.Color(0x1d3048)], // deep sea floor
  [SEA_LEVEL, new THREE.Color(0x6b7c6a)], // shallows
  [SEA_LEVEL + 0.01, new THREE.Color(0xc9b98a)], // beach sand
  [SEA_LEVEL + 0.05, new THREE.Color(0x6f9a4c)], // lowland grass
  [0.35, new THREE.Color(0x4f7a3a)], // forest / hills
  [0.5, new THREE.Color(0x8a7a5a)], // high moorland
  [0.65, new THREE.Color(0x7d7368)], // bare rock
  [0.8, new THREE.Color(0xf4f4f8)], // snow
  [1.0, new THREE.Color(0xffffff)],
];

// ---------------------------------------------------------------------------
// Main function: build the terrain from a height map image, plus an optional
// colour map image (same 5:4 shape; any resolution).
// Returns an object with the 3D group to add to the scene, plus helpers.
// ---------------------------------------------------------------------------
export async function createTerrain(heightUrl, colourUrl = null) {
  const heightField = await loadImageField(heightUrl, 1, 'height map');
  const colourField = colourUrl ? await loadImageField(colourUrl, 3, 'colour map') : null;

  // A flat sheet MAP_WIDTH × MAP_HEIGHT miles, divided into a grid.
  const geometry = new THREE.PlaneGeometry(MAP_WIDTH, MAP_HEIGHT, GRID_X, GRID_Y);
  // PlaneGeometry starts standing upright like a wall; tip it over so it lies
  // flat like a table top. Afterwards: x = east, z = south, y = up.
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position; // every grid point's x, y, z
  const colours = new Float32Array(positions.count * 3); // r, g, b per point
  const colour = new THREE.Color();
  const ground = new THREE.Color();
  const { smoothstep } = THREE.MathUtils; // 0 below min, 1 above max, smooth between

  for (let i = 0; i < positions.count; i++) {
    // Convert this grid point's 3D position back into map miles.
    const mapX = positions.getX(i) + MAP_CENTRE_X;
    const mapY = positions.getZ(i) + MAP_CENTRE_Y;

    const h = sampleField(heightField, mapX, mapY)[0]; // 0..1
    positions.setY(i, h * MAX_HEIGHT); // raise the point

    colourForHeight(h, colour);

    // Blend in the colour map on land.
    if (colourField && h > SEA_LEVEL) {
      const [r, g, b] = sampleField(colourField, mapX, mapY);
      // Image colours are "sRGB"; telling Three.js so keeps them looking the
      // same in 3D as they do in an image viewer.
      ground.setRGB(r, g, b, THREE.SRGBColorSpace);
      const amount =
        smoothstep(h, SEA_LEVEL + 0.005, SEA_LEVEL + 0.03) * // let the beach stay sandy
        (1 - 0.75 * smoothstep(h, 0.35, 0.6)) * // mostly rock colour up high…
        (1 - smoothstep(h, 0.7, 0.8)); // …and pure snow on the peaks
      colour.lerp(ground, amount);
    }

    colours[i * 3] = colour.r;
    colours[i * 3 + 1] = colour.g;
    colours[i * 3 + 2] = colour.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  // "Normals" tell the lights which way each bit of surface faces.
  // We moved the points, so they must be recalculated for shading to work.
  geometry.computeVertexNormals();

  const landMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  bendMaterial(landMaterial);
  const land = new THREE.Mesh(geometry, landMaterial);
  // Three.js skips drawing things it thinks are off-screen, judging by their
  // flat shape. Once bent, that guess is wrong, so always draw the land.
  land.frustumCulled = false;

  // The sea: a blue sheet at sea level, a little see-through so the shallows
  // show the sandy colour underneath. It's cut into a grid (rather than one
  // big rectangle) so it can curve when the world becomes round.
  const waterGeometry = new THREE.PlaneGeometry(MAP_WIDTH * 1.5, MAP_HEIGHT * 1.5, 300, 120);
  waterGeometry.rotateX(-Math.PI / 2);
  waterGeometry.translate(0, SEA_LEVEL * MAX_HEIGHT, 0); // lift to sea level (bending needs the real height)
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f5f8a,
    transparent: true,
    opacity: 0.8,
    roughness: 0.6, // not too shiny, so the sun doesn't glare off the sea
  });
  bendMaterial(waterMaterial);
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.frustumCulled = false;

  // Group them so the rest of the app can treat the terrain as one object.
  const group = new THREE.Group();
  group.add(land, water);

  return {
    group,
    land, // used later for detecting mouse clicks on the ground
    // Height (in world units) of the ground at a map position. Used later to
    // stand markers and journey paths on top of the land.
    getHeightAt: (mapX, mapY) => sampleField(heightField, mapX, mapY)[0] * MAX_HEIGHT,
    // Free the graphics memory when this terrain is swapped for another Age's.
    dispose: () => {
      for (const mesh of [land, water]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Convert map miles (x east, y south) into a 3D position on the ground.
// ---------------------------------------------------------------------------
export function mapToWorld(mapX, mapY, height = 0) {
  return new THREE.Vector3(mapX - MAP_CENTRE_X, height, mapY - MAP_CENTRE_Y);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Load an image and read its pixels into a list of numbers (0..1).
//   channels = 1: one brightness value per pixel (for height maps)
//   channels = 3: red, green, blue per pixel (for colour maps)
// Browsers can't read pixels from an image directly, so we draw it onto an
// invisible <canvas> first and read the pixels back from that.
async function loadImageField(url, channels, description) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode(); // wait until the image has fully loaded
  } catch {
    throw new Error(
      `Could not load the ${description} "${url}". Check the file exists in public/terrain/ ` +
        `and that public/data/eras.json names it correctly (run "npm run heightmap" to regenerate it).`,
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, img.width, img.height).data; // r,g,b,a,r,g,b,a…

  const count = img.width * img.height;
  const values = new Float32Array(count * channels);
  for (let i = 0; i < count; i++) {
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
    if (channels === 1) {
      // Brightness. For a greyscale image red, green and blue are equal, so
      // we just average them in case they aren't.
      values[i] = (r + g + b) / (3 * 255);
    } else {
      values[i * 3] = r / 255;
      values[i * 3 + 1] = g / 255;
      values[i * 3 + 2] = b / 255;
    }
  }
  return { values, channels, width: img.width, height: img.height };
}

// The value(s) of an image field at a map position in miles: [brightness]
// for a height map, [r, g, b] for a colour map. If the position falls
// between pixels, blend the four nearest pixels ("bilinear sampling") so the
// result doesn't look like stair steps.
function sampleField(field, mapX, mapY) {
  // Map miles -> pixel position, kept inside the image edges.
  const px = clamp(((mapX - MAP_MIN_X) / MAP_WIDTH) * (field.width - 1), 0, field.width - 1);
  const py = clamp(((mapY - MAP_MIN_Y) / MAP_HEIGHT) * (field.height - 1), 0, field.height - 1);

  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(x0 + 1, field.width - 1);
  const y1 = Math.min(y0 + 1, field.height - 1);
  const fx = px - x0, fy = py - y0;

  const result = [];
  for (let c = 0; c < field.channels; c++) {
    const at = (x, y) => field.values[(y * field.width + x) * field.channels + c];
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
    const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    result.push(top * (1 - fy) + bottom * fy);
  }
  return result;
}

// Pick a colour for a height by blending between the two nearest bands.
function colourForHeight(h, target) {
  for (let i = 1; i < COLOUR_BANDS.length; i++) {
    const [topH, topColour] = COLOUR_BANDS[i];
    if (h <= topH) {
      const [bottomH, bottomColour] = COLOUR_BANDS[i - 1];
      const t = (h - bottomH) / (topH - bottomH || 1);
      return target.copy(bottomColour).lerp(topColour, t);
    }
  }
  return target.copy(COLOUR_BANDS[COLOUR_BANDS.length - 1][1]);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
