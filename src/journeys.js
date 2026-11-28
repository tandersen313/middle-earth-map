// ---------------------------------------------------------------------------
// journeys.js – draws character journeys as coloured paths with dated stops.
//
// For each journey in journeys.json:
//   1. Work out where every stop is (from places.json, or its own x/y).
//   2. Draw a thick line from stop to stop that hugs the ground. Each leg is
//      cut into short pieces (every few miles) and each piece is lifted to the
//      land height there, so the line follows hills and valleys.
//   3. Put a small coloured ball at each stop. Clicking it shows the date
//      and note in the info panel.
//   4. Add a row to the "Journeys" box (bottom-right) with a tick box to
//      show or hide the journey.
//
// setYear(year) hides journeys that haven't started yet in that year. A
// journey shows only if its tick box is ticked AND it has started.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mapToWorld, MAX_HEIGHT, SEA_LEVEL } from './terrain.js';
import { showInfo } from './infoPanel.js';

const LINE_WIDTH = 4; // in screen pixels
const SAMPLE_EVERY = 4; // miles between height samples along the path
const LIFT = 1.5; // how far above the ground the line floats (miles)
const STOP_SCALE = 0.012; // stop ball size relative to camera distance

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const stopGeometry = new THREE.SphereGeometry(0.5, 16, 12);

export function createJourneys({ journeys, places, terrain, scene, camera, clicks, onFrame, flyTo }) {
  const placesById = new Map(places.map((p) => [p.id, p]));
  const lineMaterials = []; // need updating when the window is resized
  const stopBalls = []; // need resizing as you zoom
  const stopsByPlace = new Map(); // placeId -> [{ journey, stop }]
  const layers = []; // per journey: { group, checkbox, startYear }
  let currentYear = Infinity; // until the timeline says otherwise, show all

  // Ground height at a map position, but never below the sea surface, so the
  // path skims across water instead of diving to the sea floor.
  const surfaceHeight = (x, y) => Math.max(terrain.getHeightAt(x, y), SEA_LEVEL * MAX_HEIGHT);

  for (const journey of journeys) {
    const group = new THREE.Group(); // everything for this journey, for show/hide
    const colour = new THREE.Color(journey.colour);

    // --- 1. Resolve each stop to a name and map position ---------------------------
    const stops = journey.stops.map((stop, index) => {
      if (stop.placeId) {
        const place = placesById.get(stop.placeId);
        if (!place) {
          throw new Error(
            `journeys.json: stop ${index + 1} of "${journey.title}" uses placeId ` +
              `"${stop.placeId}", which isn't in places.json.`,
          );
        }
        return { ...stop, name: place.name, x: place.x, y: place.y };
      }
      return stop;
    });

    // --- 2. The path ------------------------------------------------------------------
    const points = []; // flat list: x, y, z, x, y, z, …
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      const legLength = Math.hypot(b.x - a.x, b.y - a.y);
      const pieces = Math.max(1, Math.ceil(legLength / SAMPLE_EVERY));
      // Don't repeat the end point of one leg as the start of the next.
      const last = i === stops.length - 2 ? pieces : pieces - 1;
      for (let s = 0; s <= last; s++) {
        const t = s / pieces; // 0 at the start of the leg, 1 at the end
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        const p = mapToWorld(x, y, surfaceHeight(x, y) + LIFT);
        points.push(p.x, p.y, p.z);
      }
    }

    // Line2 draws lines thicker than 1 pixel (ordinary WebGL lines can't).
    const geometry = new LineGeometry();
    geometry.setPositions(points);
    const material = new LineMaterial({ color: colour, linewidth: LINE_WIDTH });
    lineMaterials.push(material);
    group.add(new Line2(geometry, material));

    // --- 3. The stops ----------------------------------------------------------------
    const ballMaterial = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3 });
    for (const stop of stops) {
      const ball = new THREE.Mesh(stopGeometry, ballMaterial);
      ball.position.copy(mapToWorld(stop.x, stop.y, surfaceHeight(stop.x, stop.y) + LIFT));
      group.add(ball);
      stopBalls.push(ball);

      clicks.register(ball, () => {
        showInfo({
          title: stop.name,
          subtitle: `${journey.character} · ${formatDate(stop.date)}`,
          body: stop.note,
          source: stop.source ?? journey.source,
        });
        flyTo(ball.position);
      });

      // Remember stops at named places so their marker panel can list them.
      if (stop.placeId) {
        if (!stopsByPlace.has(stop.placeId)) stopsByPlace.set(stop.placeId, []);
        stopsByPlace.get(stop.placeId).push({ journey, stop });
      }
    }

    scene.add(group);

    // --- 4. Legend row with a show/hide tick box ---------------------------------------
    const checkbox = addLegendRow(journey);
    const layer = { group, checkbox, startYear: dateYear(stops[0].date) };
    checkbox.addEventListener('change', () => updateVisibility(layer));
    layers.push(layer);
  }

  function updateVisibility(layer) {
    const started = currentYear >= layer.startYear;
    layer.group.visible = layer.checkbox.checked && started;
    // Fade the journey's row in the key while it hasn't started yet.
    const row = layer.checkbox.parentElement;
    row.classList.toggle('not-yet', !started);
    row.title = started ? '' : `Starts in ${layer.startYear} – move the timeline forward to see it`;
  }

  // Called by the timeline whenever the year changes.
  function setYear(year) {
    currentYear = year;
    for (const layer of layers) updateVisibility(layer);
  }

  // --- Every frame ----------------------------------------------------------------------
  onFrame(() => {
    // The line material needs the window size to draw the right pixel width.
    for (const m of lineMaterials) m.resolution.set(window.innerWidth, window.innerHeight);
    // Keep stop balls the same size on screen as you zoom.
    for (const ball of stopBalls) {
      ball.scale.setScalar(camera.position.distanceTo(ball.position) * STOP_SCALE);
    }
  });

  // Extra info sections for a place's panel: which journeys stop there.
  function getExtraInfo(placeId) {
    const visits = stopsByPlace.get(placeId) ?? [];
    return visits.map(({ journey, stop }) => ({
      heading: journey.title,
      lines: [`${formatDate(stop.date)}: ${stop.note}`],
    }));
  }

  return { getExtraInfo, setYear };
}

// "3018-09-23" -> 3018
function dateYear(date) {
  return Number(date.split('-')[0]);
}

// "3018-09-23" -> "23 September, TA 3018"
function formatDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}, TA ${year}`;
}

// Adds a row to the Journeys key and returns its tick box.
function addLegendRow(journey) {
  const row = document.createElement('label');
  row.className = 'legend-row';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = true;

  const swatch = document.createElement('span');
  swatch.className = 'legend-swatch';
  swatch.style.background = journey.colour;

  const text = document.createElement('span');
  text.textContent = journey.title;

  row.append(checkbox, swatch, text);
  document.getElementById('legend-rows').append(row);
  return checkbox;
}
