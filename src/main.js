// ---------------------------------------------------------------------------
// main.js – the starting point. The browser runs this file first.
//
// Its job is just to wire the pieces together:
//   1. create the 3D stage (scene.js) and the click handler (clicks.js)
//   2. load the data files (eras, places, journeys) and set up the Ages
//   3. build the terrain for the starting Age (terrain.js)
//   4. draw the journeys (journeys.js) and the place markers (markers.js)
//   5. set up the timeline slider (timeline.js), which runs through every Age
//   6. start drawing
//
// eras.json lists which map to show from which date (e.g. the Second Age map
// with Númenor from SA 1, then the Third Age map from the Downfall in
// SA 3319). When the timeline crosses one of those dates, showTerrainFor()
// swaps the map in, and the pins and paths are re-seated on the new land.
// ---------------------------------------------------------------------------

import './style.css';
import { createScene } from './scene.js';
import { createClickHandler } from './clicks.js';
import { createTerrain, mapToWorld } from './terrain.js';
import { createMarkers } from './markers.js';
import { createJourneys } from './journeys.js';
import { createTimeline } from './timeline.js';
import { setEras, parseDate } from './dates.js';

// Files in the public/ folder are served from the site root, so
// public/data/places.json is available at /data/places.json.
const ERAS_FILE = '/data/eras.json';
const PLACES_FILE = '/data/places.json';
const JOURNEYS_FILE = '/data/journeys.json';

// Where the slider starts: just after the War of the Ring, so all places and
// the whole of Frodo's journey are visible.
const START_DATE = 'TA 3019-07-01';

// The map shown for periods that don't have a map of their own yet.
const FALLBACK_MAP = 'third-age';

// Where the camera starts looking: the middle of Middle-earth (map miles).
const START_VIEW = { x: 1000, y: 800 };

const statusBox = document.getElementById('status');
const noticeBox = document.getElementById('terrain-notice');

async function init() {
  const { scene, camera, renderer, start, onFrame, flyTo, jumpTo } = createScene(
    document.getElementById('app'),
  );
  jumpTo(mapToWorld(START_VIEW.x, START_VIEW.y));
  const clicks = createClickHandler(renderer, camera);

  const { eras, maps } = await loadJson(ERAS_FILE);
  const { places } = await loadJson(PLACES_FILE);
  const { journeys } = await loadJson(JOURNEYS_FILE);

  // Lay the Ages end to end on the timeline (see dates.js).
  const ages = setEras(eras);
  const startTime = parseDate(START_DATE);

  // --- Which map to show when ------------------------------------------------------
  // Each map is shown from its "from" date until the next map's.
  const timedMaps = maps.map((m) => ({ ...m, fromTime: parseDate(m.from) }));
  const fallback = timedMaps.find((m) => m.id === FALLBACK_MAP);
  const mapAt = (time) => timedMaps.filter((m) => m.fromTime <= time).pop() ?? timedMaps[0];
  // The files to load for a map: its own, or the fallback's if it has none yet.
  const mapFilesFor = (map) => (map.terrain ? map : fallback);

  let terrain = await loadTerrain(mapFilesFor(mapAt(startTime)));
  let terrainKey = terrainKeyFor(mapFilesFor(mapAt(startTime)));
  scene.add(terrain.group);

  // Called whenever time changes. Usually the map hasn't changed and this
  // does nothing; when it has, it loads the new map and swaps it in.
  async function showTerrainFor(time) {
    const map = mapAt(time);

    // Tell the viewer when they're looking at a borrowed map.
    noticeBox.classList.toggle('hidden', Boolean(map.terrain));
    noticeBox.textContent = `No map of ${map.name} yet – showing ${fallback.name} land`;

    const files = mapFilesFor(map);
    const key = terrainKeyFor(files);
    if (key === terrainKey) return; // same map as now – nothing to do
    terrainKey = key; // claim it now, so moving the slider again doesn't start a second load

    const newTerrain = await loadTerrain(files);
    if (key !== terrainKey) {
      newTerrain.dispose(); // the slider moved on to yet another Age while this loaded
      return;
    }
    scene.remove(terrain.group);
    terrain.dispose();
    terrain = newTerrain;
    scene.add(terrain.group);
    markerLayer.setTerrain(terrain);
    journeyLayer.setTerrain(terrain);
  }

  // --- Journeys and places ------------------------------------------------------------
  // Journeys first, so the markers can ask which journeys stop at each place.
  // onPlay is used by the ▶ buttons in the Journeys key; the timeline doesn't
  // exist yet at this point, so it looks it up when the button is pressed.
  let timeline;
  const journeyLayer = createJourneys({
    journeys,
    places,
    terrain,
    scene,
    camera,
    clicks,
    onFrame,
    flyTo,
    onPlay: (time, until) => timeline.playFrom(time, until),
  });

  const markerLayer = createMarkers({
    places,
    terrain,
    scene,
    camera,
    clicks,
    onFrame,
    flyTo,
    getExtraInfo: journeyLayer.getExtraInfo,
  });

  // --- Timeline -------------------------------------------------------------------------
  // Whenever time changes, tell the markers, journeys and terrain. The
  // timeline slows down to days-per-second during the journeys' date spans.
  const countBox = document.getElementById('timeline-count');
  timeline = createTimeline({
    ages,
    startAt: startTime,
    slowSpans: journeyLayer.spans,
    onChange: (time) => {
      const shown = markerLayer.setTime(time);
      journeyLayer.setTime(time);
      countBox.textContent = `${shown} of ${places.length} places`;
      showTerrainFor(time).catch(showError);
    },
  });

  start();
  statusBox.classList.add('hidden'); // hide "Loading terrain…"
}

// Load a height map (and colour map, if any) from public/terrain/.
function loadTerrain({ terrain, colours }) {
  return createTerrain(`/terrain/${terrain}`, colours ? `/terrain/${colours}` : null);
}

// A short name for a pair of map files, to tell whether two Ages share a map.
function terrainKeyFor({ terrain, colours }) {
  return `${terrain}|${colours ?? ''}`;
}

// Fetch a JSON data file and turn it into a JavaScript object.
// If the file has a typo (e.g. a missing comma), explain where to look.
async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not find ${url} (is it in public/data/?)`);
  try {
    return await response.json();
  } catch {
    throw new Error(
      `${url} isn't valid JSON – check for a missing comma or quote mark near your last edit.`,
    );
  }
}

// If anything goes wrong, show the error on the page in plain words (and in
// the browser console, which you can open with Cmd+Option+J in Chrome).
function showError(error) {
  console.error(error);
  statusBox.textContent = `Something went wrong: ${error.message}`;
  statusBox.classList.remove('hidden');
  statusBox.classList.add('error');
}

init().catch(showError);
