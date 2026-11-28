// ---------------------------------------------------------------------------
// main.js – the starting point. The browser runs this file first.
//
// Its job is just to wire the pieces together:
//   1. create the 3D stage (scene.js) and the click handler (clicks.js)
//   2. load the data files (eras, places, journeys)
//   3. build the terrain from the era's height map (terrain.js)
//   4. draw the journeys (journeys.js) and the place markers (markers.js)
//   5. set up the timeline slider (timeline.js)
//   6. start drawing
// ---------------------------------------------------------------------------

import './style.css';
import { createScene } from './scene.js';
import { createClickHandler } from './clicks.js';
import { createTerrain } from './terrain.js';
import { createMarkers } from './markers.js';
import { createJourneys } from './journeys.js';
import { createTimeline } from './timeline.js';

// Files in the public/ folder are served from the site root, so
// public/data/places.json is available at /data/places.json.
const ERAS_FILE = '/data/eras.json';
const PLACES_FILE = '/data/places.json';
const JOURNEYS_FILE = '/data/journeys.json';

// Which era to show (an id from eras.json). Only the Third Age for now.
const CURRENT_ERA = 'third-age';

// Time the slider starts at: just after the War of the Ring (TA 3019.5 is
// mid-3019), so all places and the whole of Frodo's journey are visible.
const START_YEAR = 3019.5;

const statusBox = document.getElementById('status');

async function init() {
  const { scene, camera, renderer, controls, start, onFrame, flyTo } = createScene(
    document.getElementById('app'),
  );
  const clicks = createClickHandler(renderer, camera);

  const { eras } = await loadJson(ERAS_FILE);
  const { places } = await loadJson(PLACES_FILE);
  const { journeys } = await loadJson(JOURNEYS_FILE);

  const era = eras.find((e) => e.id === CURRENT_ERA);
  if (!era) throw new Error(`eras.json has no era with id "${CURRENT_ERA}".`);

  // eras.json says which height map (and optional colour map) belongs to this era.
  const terrain = await createTerrain(
    `/terrain/${era.terrain}`,
    era.colours ? `/terrain/${era.colours}` : null,
  );
  scene.add(terrain.group);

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

  // Whenever time changes, tell the markers and journeys. The timeline slows
  // down to days-per-second during the journeys' date spans.
  const countBox = document.getElementById('timeline-count');
  timeline = createTimeline({
    era,
    startAt: START_YEAR,
    slowSpans: journeyLayer.spans,
    onChange: (time) => {
      const shown = markerLayer.setYear(time);
      journeyLayer.setTime(time);
      countBox.textContent = `${shown} of ${places.length} places`;
    },
  });

  start();
  statusBox.classList.add('hidden'); // hide "Loading terrain…"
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
init().catch((error) => {
  console.error(error);
  statusBox.textContent = `Something went wrong: ${error.message}`;
  statusBox.classList.add('error');
});
