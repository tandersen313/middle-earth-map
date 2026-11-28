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
// setTime(time) shows only the places that exist at that time (timeline).
// When the world bends into a globe (globe.js), every pin moves onto the
// globe and stands straight up from its surface; pins on the far side of the
// globe are hidden.
// setTerrain(terrain) stands the pins on a new terrain when the Age changes.
//
// Pins keep roughly the same size on screen however far you zoom, by being
// rescaled every frame according to their distance from the camera.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mapToWorld } from './terrain.js';
import { showInfo, hideInfo } from './infoPanel.js';
import { existsAt } from './timeline.js';
import { parseDate } from './dates.js';
import { bendPoint, upAt, facesCamera, onBendChange } from './globe.js';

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

const UP = new THREE.Vector3(0, 1, 0); // "up" on the flat map

// getExtraInfo(placeId) is optional: it returns extra panel sections for a
// place (main.js uses it to list journey stops that happen there).
export function createMarkers({ places, terrain, scene, camera, clicks, onFrame, flyTo, getExtraInfo }) {
  const markers = []; // one entry per place: { place, pin, head, labelDiv }
  let selected = null; // the marker whose info is showing, if any

  // --- Build a pin + label for each place --------------------------------------
  for (const place of places) {
    // Turn the "start"/"end" dates into timeline numbers once, up front.
    const startTime = parseDate(place.start);
    const endTime = parseDate(place.end);
    const groundHeight = terrain.getHeightAt(place.x, place.y);

    // The pin is a "group" so stalk, head and label move and scale together.
    // `flat` is where the pin stands on the flat map; bendPin() works out where
    // it is now (the same place while flat, moved onto the globe when round).
    const pin = new THREE.Group();
    const flat = mapToWorld(place.x, place.y, groundHeight);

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

    const marker = { place, pin, head, labelDiv, startTime, endTime, flat, exists: true };
    bendPin(marker);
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

  // --- Putting a pin where it belongs for the current bend -------------------------------
  function bendPin(marker) {
    marker.pin.position.copy(bendPoint(marker.flat));
    // Tilt the pin so it stands straight out from the ground (on the globe,
    // "up" is away from the globe's centre).
    marker.pin.quaternion.setFromUnitVectors(UP, upAt(marker.flat));
  }
  onBendChange(() => markers.forEach(bendPin));

  // --- Every frame -----------------------------------------------------------------------
  onFrame(() => {
    for (const marker of markers) {
      const { pin } = marker;
      // Show the pin if the place exists now AND (on the globe) it's on the
      // side facing us.
      pin.visible = marker.exists && facesCamera(pin.position, camera);
      // Resize it to stay the same size on screen.
      pin.scale.setScalar(camera.position.distanceTo(pin.position) * PIN_SCALE);
    }
  });

  // --- Timeline: show only places that exist in the chosen year ------------------
  // Hiding a pin also hides its label, and clicks.js ignores hidden pins.
  // Returns how many places are showing, for the "x of y places" counter.
  function setTime(time) {
    let shown = 0;
    for (const marker of markers) {
      marker.exists = existsAt(marker, time);
      marker.pin.visible = marker.exists; // updated again every frame (see above)
      if (marker.exists) shown++;
    }
    // If the place whose info is open just vanished, close the panel too.
    if (selected && !selected.exists) hideInfo();
    return shown;
  }

  // --- New terrain (a different Age): stand every pin on the new ground -----------
  function setTerrain(newTerrain) {
    for (const marker of markers) {
      marker.flat.y = newTerrain.getHeightAt(marker.place.x, marker.place.y);
      bendPin(marker);
    }
  }

  return { markers, select, setTime, setTerrain };
}

// Turn "start" / "end" into a readable line, e.g. "From SA 1697".
// null start = already there before the timeline; null end = still there after it.
function formatYears({ start, end }) {
  if (start === null && end === null) return 'Present throughout the timeline';
  if (end === null) return `From ${start}`;
  if (start === null) return `Until ${end}`;
  return `${start} – ${end}`;
}
