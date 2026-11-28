// ---------------------------------------------------------------------------
// terrain.js – turns a greyscale height map image into 3D land.
//
// How it works, in plain terms:
//   1. Load the PNG and read the brightness of every pixel (0 = black, 1 = white).
//   2. Make a flat sheet the size of the map, cut into a fine grid of points.
//   3. Push each grid point upward by the brightness at that spot in the image.
//   4. Colour each point by its height (sea floor, sand, grass, rock, snow).
//   5. Add a flat, slightly see-through blue sheet at sea level for the water.
//
// MAP COORDINATES (used by places.json later):
//   x = miles east of the map's left (west) edge
//   y = miles south of the map's top (north) edge
// The functions mapToWorld() and getHeightAt() convert those into 3D positions.
// ---------------------------------------------------------------------------

import * as THREE from 'three';

// Size of the whole map in miles. The height map image is stretched to fit,
// so you can draw it at any resolution – just keep the same 5:4 shape.
export const MAP_WIDTH = 2000;
export const MAP_HEIGHT = 1600;

// How tall pure white is, in our world units (miles).
// Real mountains are ~3 miles high, which would look almost flat at this
// scale, so we exaggerate heights to make the landscape readable.
export const MAX_HEIGHT = 60;

// Any brightness below this is underwater (0.10 = 10% grey).
export const SEA_LEVEL = 0.1;

// How many grid squares the land is cut into. More = smoother but slower.
const GRID_X = 400;
const GRID_Y = 320;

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
// Main function: build the terrain from an image file.
// Returns an object with the 3D group to add to the scene, plus helpers.
// ---------------------------------------------------------------------------
export async function createTerrain(imageUrl) {
  const heightField = await loadHeightField(imageUrl);

  // A flat sheet MAP_WIDTH × MAP_HEIGHT miles, divided into a grid.
  const geometry = new THREE.PlaneGeometry(MAP_WIDTH, MAP_HEIGHT, GRID_X, GRID_Y);
  // PlaneGeometry starts standing upright like a wall; tip it over so it lies
  // flat like a table top. Afterwards: x = east, z = south, y = up.
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position; // every grid point's x, y, z
  const colours = new Float32Array(positions.count * 3); // r, g, b per point
  const colour = new THREE.Color();

  for (let i = 0; i < positions.count; i++) {
    // Convert this grid point's 3D position back into map miles.
    const mapX = positions.getX(i) + MAP_WIDTH / 2;
    const mapY = positions.getZ(i) + MAP_HEIGHT / 2;

    const h = sampleHeight(heightField, mapX, mapY); // 0..1
    positions.setY(i, h * MAX_HEIGHT); // raise the point

    colourForHeight(h, colour);
    colours[i * 3] = colour.r;
    colours[i * 3 + 1] = colour.g;
    colours[i * 3 + 2] = colour.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  // "Normals" tell the lights which way each bit of surface faces.
  // We moved the points, so they must be recalculated for shading to work.
  geometry.computeVertexNormals();

  const land = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  );

  // The sea: a flat blue sheet at sea level, a little see-through so the
  // shallows show the sandy colour underneath.
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_WIDTH * 1.5, MAP_HEIGHT * 1.5),
    new THREE.MeshStandardMaterial({
      color: 0x2f5f8a,
      transparent: true,
      opacity: 0.8,
      roughness: 0.3,
    }),
  );
  water.rotateX(-Math.PI / 2);
  water.position.y = SEA_LEVEL * MAX_HEIGHT;

  // Group them so the rest of the app can treat the terrain as one object.
  const group = new THREE.Group();
  group.add(land, water);

  return {
    group,
    land, // used later for detecting mouse clicks on the ground
    // Height (in world units) of the ground at a map position. Used later to
    // stand markers and journey paths on top of the land.
    getHeightAt: (mapX, mapY) => sampleHeight(heightField, mapX, mapY) * MAX_HEIGHT,
  };
}

// ---------------------------------------------------------------------------
// Convert map miles (x east, y south) into a 3D position on the ground.
// ---------------------------------------------------------------------------
export function mapToWorld(mapX, mapY, height = 0) {
  return new THREE.Vector3(mapX - MAP_WIDTH / 2, height, mapY - MAP_HEIGHT / 2);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Load the image and read every pixel's brightness into a list of numbers.
// Browsers can't read pixels from an image directly, so we draw it onto an
// invisible <canvas> first and read the pixels back from that.
async function loadHeightField(url) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode(); // wait until the image has fully loaded
  } catch {
    throw new Error(
      `Could not load the height map "${url}". Check the file exists in public/terrain/ ` +
        `and that public/data/eras.json names it correctly (run "npm run heightmap" to regenerate it).`,
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, img.width, img.height).data; // r,g,b,a,r,g,b,a…

  // Keep one brightness value (0..1) per pixel. For a greyscale image red,
  // green and blue are equal, so we just average them in case they aren't.
  const values = new Float32Array(img.width * img.height);
  for (let i = 0; i < values.length; i++) {
    values[i] = (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / (3 * 255);
  }
  return { values, width: img.width, height: img.height };
}

// Brightness (0..1) at a map position in miles. If the position falls
// between pixels, blend the four nearest pixels ("bilinear sampling") so the
// ground doesn't look like stair steps.
function sampleHeight(field, mapX, mapY) {
  // Map miles -> pixel position, kept inside the image edges.
  const px = clamp((mapX / MAP_WIDTH) * (field.width - 1), 0, field.width - 1);
  const py = clamp((mapY / MAP_HEIGHT) * (field.height - 1), 0, field.height - 1);

  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(x0 + 1, field.width - 1);
  const y1 = Math.min(y0 + 1, field.height - 1);
  const fx = px - x0, fy = py - y0;

  const at = (x, y) => field.values[y * field.width + x];
  const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
  const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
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
