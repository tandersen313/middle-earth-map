// ---------------------------------------------------------------------------
// markers.js – the clickable places on the map.
//
// For every place in places.json we make:
//   • a PIN   – a small 3D stalk with a gold ball on top, standing on the land
//   • a LABEL – the place name as an HTML element floating above the pin
//
// Clicking either one opens the info panel (infoPanel.js) and glides the
// camera over to that place. Clicking empty ground closes the panel.
//
// setYear(year) shows only the places that exist in that year (timeline).
//
// Pins keep roughly the same size on screen however far you zoom, by being
// rescaled every frame according to their distance from the camera.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mapToWorld } from './terrain.js';
import { showInfo, hideInfo } from './infoPanel.js';
import { existsInYear } from './timeline.js';

// Pin size relative to camera distance. Bigger number = bigger pins.
const PIN_SCALE = 0.025;

const PIN_COLOUR = 0xd9a520; // gold
const SELECTED_COLOUR = 0xc8302a; // red
const STALK_COLOUR = 0x3a2a1a; // dark brown

// Shapes shared by every pin (made once, reused – saves memory).
// The pin is 1 unit tall; it gets scaled up every frame.
const stalkGeometry = new THREE.CylinderGeometry(0.04, 0.04, 1, 6);
stalkGeometry.translate(0, 0.5, 0); // move so the bottom sits at y = 0
const headGeometry = new THREE.SphereGeometry(0.16, 16, 12);
const stalkMaterial = new THREE.MeshStandardMaterial({ color: STALK_COLOUR });

// getExtraInfo(placeId) is optional: it returns extra panel sections for a
// place (main.js uses it to list journey stops that happen there).
export function createMarkers({ places, terrain, scene, camera, clicks, onFrame, flyTo, getExtraInfo }) {
  const markers = []; // one entry per place: { place, pin, head, labelDiv }
  let selected = null; // the marker whose info is showing, if any

  // --- Build a pin + label for each place --------------------------------------
  for (const place of places) {
    const groundHeight = terrain.getHeightAt(place.x, place.y);

    // The pin is a "group" so stalk, head and label move and scale together.
    const pin = new THREE.Group();
    pin.position.copy(mapToWorld(place.x, place.y, groundHeight));

    const stalk = new THREE.Mesh(stalkGeometry, stalkMaterial);
    // Each head gets its own material so we can recolour just the selected one.
    const head = new THREE.Mesh(headGeometry, new THREE.MeshStandardMaterial({ color: PIN_COLOUR }));
    head.position.y = 1;
    pin.add(stalk, head);

    // The label is a normal <div>, so it can be styled in style.css.
    const labelDiv = document.createElement('div');
    labelDiv.className = 'place-label';
    labelDiv.textContent = place.name;
    const label = new CSS2DObject(labelDiv);
    label.position.y = 1.25; // just above the gold ball
    label.center.set(0.5, 1); // anchor the label by its bottom-middle
    pin.add(label);

    scene.add(pin);

    const marker = { place, pin, head, labelDiv };
    labelDiv.addEventListener('click', () => select(marker)); // clicking the label
    clicks.register(pin, () => select(marker)); // clicking the 3D pin
    markers.push(marker);
  }

  // Clicking on nothing clickable closes the panel.
  clicks.onEmptyClick(hideInfo);

  // --- Selecting a place ----------------------------------------------------------
  function select(marker) {
    marker.head.material.color.set(SELECTED_COLOUR);
    marker.labelDiv.classList.add('selected');

    const { place } = marker;
    showInfo(
      {
        title: place.name,
        subtitle: formatYears(place),
        body: place.description,
        source: place.source,
        extra: getExtraInfo ? getExtraInfo(place.id) : [],
      },
      // Called when the panel closes or shows something else: un-highlight.
      () => {
        marker.head.material.color.set(PIN_COLOUR);
        marker.labelDiv.classList.remove('selected');
        selected = null;
      },
    );
    // Set this AFTER showInfo: showInfo runs the previous place's "on close"
    // function, which resets `selected` to null.
    selected = marker;
    flyTo(marker.pin.position);
  }

  // --- Every frame: resize pins to stay the same size on screen -----------------------
  onFrame(() => {
    for (const { pin } of markers) {
      pin.scale.setScalar(camera.position.distanceTo(pin.position) * PIN_SCALE);
    }
  });

  // --- Timeline: show only places that exist in the chosen year ------------------
  // Hiding a pin also hides its label, and clicks.js ignores hidden pins.
  // Returns how many places are showing, for the "x of y places" counter.
  function setYear(year) {
    let shown = 0;
    for (const marker of markers) {
      marker.pin.visible = existsInYear(marker.place, year);
      if (marker.pin.visible) shown++;
    }
    // If the place whose info is open just vanished, close the panel too.
    if (selected && !selected.pin.visible) hideInfo();
    return shown;
  }

  return { markers, select, setYear };
}

// Turn startYear / endYear into a readable line, e.g. "From TA 1601".
// null start = existed before the Third Age; null end = still there after it.
function formatYears({ startYear, endYear }) {
  if (startYear === null && endYear === null) return 'Throughout the Third Age';
  if (endYear === null) return `From TA ${startYear}`;
  if (startYear === null) return `Until TA ${endYear}`;
  return `TA ${startYear} – TA ${endYear}`;
}
