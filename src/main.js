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
// When the timeline crosses into a different Age, showTerrainFor() swaps in
// that Age's map, and the pins and paths are re-seated on the new land.
// ---------------------------------------------------------------------------

import './style.css';
import { createScene } from './scene.js';
import { createClickHandler } from './clicks.js';
import { createTerrain } from './terrain.js';
import { createMarkers } from './markers.js';
import { createJourneys } from './journeys.js';
import { createTimeline } from './timeline.js';
import { setEras, eraAt, parseDate } from './dates.js';

// Files in the public/ folder are served from the site root, so
// public/data/places.json is available at /data/places.json.
const ERAS_FILE = '/data/eras.json';
const PLACES_FILE = '/data/places.json';
const JOURNEYS_FILE = '/data/journeys.json';

// Where the slider starts: just after the War of the Ring, so all places and
// the whole of Frodo's journey are visible.
const START_DATE = 'TA 3019-07-01';

// The Age whose map is shown for Ages that don't have their own map yet.
const FALLBACK_ERA = 'third-age';

const statusBox = document.getElementById('status');
const noticeBox = document.getElementById('terrain-notice');

async function init() {
  const { scene, camera, renderer, start, onFrame, flyTo } = createScene(
    document.getElementById('app'),
  );
  const clicks = createClickHandler(renderer, camera);

  const { eras } = await loadJson(ERAS_FILE);
  const { places } = await loadJson(PLACES_FILE);
  const { journeys } = await loadJson(JOURNEYS_FILE);

  // Lay the Ages end to end on the timeline (see dates.js).
  const ages = setEras(eras);
  const fallback = ages.find((a) => a.id === FALLBACK_ERA);
  const startTime = parseDate(START_DATE);

  // --- Terrain for each Age -------------------------------------------------------
  // Which map files to use for an Age: its own, or the fallback's if it
  // doesn't have one yet.
  const mapFilesFor = (age) =>
    age.terrain
      ? { terrain: age.terrain, colours: age.colours }
      : { terrain: fallback.terrain, colours: fallback.colours };

  let terrain = await loadTerrain(mapFilesFor(eraAt(startTime)));
  let terrainKey = terrainKeyFor(mapFilesFor(eraAt(startTime)));
  scene.add(terrain.group);

  // Called whenever time changes. Usually the Age hasn't changed and this
  // does nothing; when it has, it loads the new Age's map (if different)
  // and swaps it in.
  async function showTerrainFor(time) {
    const age = eraAt(time);

    // Tell the viewer when they're looking at a borrowed map.
    noticeBox.classList.toggle('hidden', Boolean(age.terrain));
    noticeBox.textContent = `No ${age.name} map yet – showing the ${fallback.name} land`;

    const files = mapFilesFor(age);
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
