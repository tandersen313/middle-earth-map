// ---------------------------------------------------------------------------
// mapFrame.js – the size and position of the whole world map, in miles.
//
// Shared by the app (src/terrain.js) and the map generator
// (scripts/make-heightmap.js), so they always agree.
//
// Coordinates: x = miles east, y = miles south.
//   x = 0 is the old west edge of the Third Age map (just west of Lindon).
//   Negative x is further west: the Great Sea, Númenor, and later Beleriand
//   and Valinor. That way every place added before the map was widened
//   keeps its original x and y.
// ---------------------------------------------------------------------------

export const MAP_MIN_X = -2400; // west edge
export const MAP_MAX_X = 2000; // east edge
export const MAP_MIN_Y = 0; // north edge
export const MAP_MAX_Y = 1600; // south edge

export const MAP_WIDTH = MAP_MAX_X - MAP_MIN_X; // 4400 miles
export const MAP_HEIGHT = MAP_MAX_Y - MAP_MIN_Y; // 1600 miles

// The middle of the map. The 3D scene is centred here.
export const MAP_CENTRE_X = (MAP_MIN_X + MAP_MAX_X) / 2;
export const MAP_CENTRE_Y = (MAP_MIN_Y + MAP_MAX_Y) / 2;

// How high pure white is on a height map, and how bright the sea surface is.
export const SEA_LEVEL = 0.1;
