// ---------------------------------------------------------------------------
// journeys.js – draws character journeys as coloured paths with dated stops,
// and animates them along the timeline.
//
// For each journey in journeys.json:
//   1. Work out where every stop is (from places.json, or its own x/y) and
//      when (its date as a decimal year – see dates.js).
//   2. Build a thick line from stop to stop that hugs the ground. Each leg is
//      cut into short pieces (every few miles), each lifted to the land height.
//   3. Put a small coloured ball at each stop. Clicking it shows the date and
//      note in the info panel.
//   4. Add a traveller marker (a bigger ball with the character's name).
//   5. Add a row to the "Journeys" key: tick box to show/hide, ▶ to play.
//
// setTime(time) is called by the timeline whenever time changes:
//   • before the journey starts: hidden
//   • while it's underway: the line is drawn only as far as the traveller has
//     got, the traveller sits at the front, and only stops reached so far show
//   • after it ends: the whole path and every stop
//
// setTerrain(terrain) re-lays every path over a new terrain when the Age
// changes. When the world bends into a globe (globe.js), every path, stop
// and traveller moves onto the globe with it.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { mapToWorld, MAX_HEIGHT, SEA_LEVEL } from './terrain.js';
import { showInfo } from './infoPanel.js';
import { parseDate, formatDate, formatYear } from './dates.js';
import { bendPoint, onBendChange, facesCamera } from './globe.js';

const LINE_WIDTH = 4; // in screen pixels
const SAMPLE_EVERY = 4; // miles between height samples along the path
const LIFT = 1.5; // how far above the ground the line floats (miles)
const STOP_SCALE = 0.012; // stop ball size relative to camera distance
const TRAVELLER_SCALE = 0.02; // traveller ball size relative to camera distance

const ballGeometry = new THREE.SphereGeometry(0.5, 16, 12);

export function createJourneys({ journeys, places, terrain, scene, camera, clicks, onFrame, flyTo, onPlay }) {
  const placesById = new Map(places.map((p) => [p.id, p]));
  const lineMaterials = []; // need updating when the window is resized
  const scaledBalls = []; // { ball, scale } – resized as you zoom
  const stopsByPlace = new Map(); // placeId -> [{ journey, stop }]
  const layers = []; // everything needed to animate each journey
  let currentTime = Infinity; // until the timeline says otherwise, show everything
  let currentTerrain = terrain; // replaced by setTerrain() when the Age changes

  // Ground height at a map position, but never below the sea surface, so the
  // path skims across water instead of diving to the sea floor.
  const surfaceHeight = (x, y) =>
    Math.max(currentTerrain.getHeightAt(x, y), SEA_LEVEL * MAX_HEIGHT);

  for (const journey of journeys) {
    const group = new THREE.Group(); // everything for this journey, for show/hide
    const colour = new THREE.Color(journey.colour);

    // --- 1. Resolve each stop to a name, map position and time --------------------------
    const stops = journey.stops.map((stop, index) => {
      let resolved = stop;
      if (stop.placeId) {
        const place = placesById.get(stop.placeId);
        if (!place) {
          throw new Error(
            `journeys.json: stop ${index + 1} of "${journey.title}" uses placeId ` +
              `"${stop.placeId}", which isn't in places.json.`,
          );
        }
        resolved = { ...stop, name: place.name, x: place.x, y: place.y };
      }
      return { ...resolved, time: parseDate(stop.date) };
    });

    // --- 2. The path line (its shape is worked out in buildRoute() below) -----------------
    // Line2 draws lines thicker than 1 pixel (ordinary WebGL lines can't).
    const material = new LineMaterial({ color: colour, linewidth: LINE_WIDTH });
    lineMaterials.push(material);
    const line = new Line2(new LineGeometry(), material);
    group.add(line);

    // --- 3. The stops ----------------------------------------------------------------
    const ballMaterial = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.3 });
    const stopBalls = [];
    for (const stop of stops) {
      const ball = new THREE.Mesh(ballGeometry, ballMaterial); // positioned by buildRoute()
      group.add(ball);
      stopBalls.push(ball);
      scaledBalls.push({ ball, scale: STOP_SCALE });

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

    // --- 4. The traveller: a bigger white-ringed ball with a name label ---------------------
    const traveller = new THREE.Mesh(
      ballGeometry,
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: colour, emissiveIntensity: 0.6 }),
    );
    const nameDiv = document.createElement('div');
    nameDiv.className = 'traveller-label';
    nameDiv.textContent = journey.character;
    nameDiv.style.borderColor = journey.colour;
    const nameLabel = new CSS2DObject(nameDiv);
    nameLabel.position.y = 0.9; // just above the ball (in ball-sized units)
    nameLabel.center.set(0.5, 1);
    traveller.add(nameLabel);
    traveller.userData.label = nameLabel; // hidden on the far side of the globe
    group.add(traveller);
    scaledBalls.push({ ball: traveller, scale: TRAVELLER_SCALE });

    scene.add(group);

    // --- 5. Legend row ----------------------------------------------------------------
    const { row, checkbox, playButton } = addLegendRow(journey);
    const layer = {
      group, line, stops, stopBalls, traveller, row, checkbox,
      points: [], stopPointIndex: [], // filled in by buildRoute()
      startTime: stops[0].time,
      endTime: stops[stops.length - 1].time,
    };
    buildRoute(layer);
    checkbox.addEventListener('change', () => update(layer));
    // ▶ starts a moment before the first stop, so you see the journey begin.
    playButton.addEventListener('click', () => {
      checkbox.checked = true;
      onPlay(layer.startTime - 2 / 365, layer.endTime);
    });
    layers.push(layer);
  }

  // --- Lay a journey's route over the current terrain --------------------------------------
  // `points` holds every sampled point along the whole route, in order.
  // `stopPointIndex[i]` remembers which of those points is stop i, so we can
  // later work out how far along the route the traveller is on any date.
  //
  // A stop can have "via": [[x, y], …] – points the route passes through on
  // the way TO that stop (a mountain pass, a river…) without being stops.
  // Because points are spaced evenly by distance, the traveller still moves
  // at a steady pace along the bendy route.
  //
  // This runs once at the start, and again whenever the terrain changes, so
  // the path always hugs whatever land is showing.
  function buildRoute(layer) {
    const { stops } = layer;
    const points = [];
    const stopPointIndex = [];
    const addPoint = (x, y) => points.push(mapToWorld(x, y, surfaceHeight(x, y) + LIFT));
    for (let i = 0; i < stops.length - 1; i++) {
      stopPointIndex.push(points.length);
      const via = (stops[i + 1].via ?? []).map(([x, y]) => ({ x, y }));
      const corners = [stops[i], ...via, stops[i + 1]];
      for (let c = 0; c < corners.length - 1; c++) {
        const a = corners[c], b = corners[c + 1];
        const pieces = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / SAMPLE_EVERY));
        // Add the start of each piece but not the end – the end is the start
        // of the next piece (or leg), so it would otherwise appear twice.
        for (let s = 0; s < pieces; s++) {
          const t = s / pieces; // 0 at a, nearly 1 at b
          addPoint(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        }
      }
    }
    // Finally the last stop itself, which ends the route.
    const lastStop = stops[stops.length - 1];
    addPoint(lastStop.x, lastStop.y);
    stopPointIndex.push(points.length - 1);

    // These are positions on the FLAT map; drawRoute() bends them onto the
    // globe when the world is round.
    layer.points = points;
    layer.stopPointIndex = stopPointIndex;
    layer.flatStops = stops.map((stop) => mapToWorld(stop.x, stop.y, surfaceHeight(stop.x, stop.y) + LIFT));
    drawRoute(layer);
  }

  // Give the line and stop balls their shape for the current bend.
  function drawRoute(layer) {
    // Line2 draws the line as separate segments (point 0→1, 1→2, …), and we
    // can tell it to draw only the first N of them – that's how the path
    // "grows" (see update()).
    const geometry = new LineGeometry();
    geometry.setPositions(layer.points.flatMap((p) => bendPoint(p).toArray()));
    layer.line.geometry.dispose(); // free the old shape's memory
    layer.line.geometry = geometry;
    layer.geometry = geometry;
    // Stand each stop ball on the ground.
    layer.flatStops.forEach((flat, i) => layer.stopBalls[i].position.copy(bendPoint(flat)));
  }

  // While the world bends (or unbends), redraw every journey to match.
  onBendChange(() => {
    for (const layer of layers) {
      drawRoute(layer);
      update(layer);
    }
  });

  // Called by main.js when the Age changes and a different terrain is shown.
  function setTerrain(newTerrain) {
    currentTerrain = newTerrain;
    for (const layer of layers) {
      buildRoute(layer);
      update(layer);
    }
  }

  // --- Show a journey as it was at `currentTime` -------------------------------------------
  function update(layer) {
    const started = currentTime >= layer.startTime;
    layer.group.visible = layer.checkbox.checked && started;
    // Fade the journey's row in the key while it hasn't started yet.
    layer.row.classList.toggle('not-yet', !started);
    layer.row.title = started ? '' : `Starts in ${formatYear(layer.startTime)} – press ▶ to play it`;
    if (!layer.group.visible) return;

    const finished = currentTime >= layer.endTime;
    const progress = finished ? layer.points.length - 1 : progressAt(layer, currentTime);

    // Draw only the segments already travelled. (Segments are numbered from
    // the start, and there's one fewer segment than points.)
    layer.geometry.instanceCount = Math.floor(progress);

    // Stops appear once they've been reached.
    layer.stops.forEach((stop, i) => (layer.stopBalls[i].visible = stop.time <= currentTime));

    // The traveller sits at the front of the line – between two sampled
    // points, so it glides smoothly instead of hopping 4 miles at a time.
    layer.traveller.visible = !finished;
    if (!finished) {
      const i = Math.floor(progress);
      const next = Math.min(i + 1, layer.points.length - 1);
      const flat = new THREE.Vector3().lerpVectors(layer.points[i], layer.points[next], progress - i);
      layer.traveller.position.copy(bendPoint(flat));
    }
  }

  // How far along the route (in sampled points, with fractions) the traveller
  // is at a given time. Between two stops we assume a steady pace: halfway
  // through the dates = halfway along that leg.
  function progressAt(layer, time) {
    const { stops, stopPointIndex } = layer;
    for (let i = 0; i < stops.length - 1; i++) {
      if (time < stops[i + 1].time) {
        const fraction = (time - stops[i].time) / (stops[i + 1].time - stops[i].time);
        return stopPointIndex[i] + fraction * (stopPointIndex[i + 1] - stopPointIndex[i]);
      }
    }
    return layer.points.length - 1;
  }

  // Called by the timeline whenever time changes.
  function setTime(time) {
    currentTime = time;
    for (const layer of layers) update(layer);
  }

  // --- Every frame -------------------------------------------------------------------------
  onFrame(() => {
    // The line material needs the window size to draw the right pixel width.
    for (const m of lineMaterials) m.resolution.set(window.innerWidth, window.innerHeight);
    // Keep stop balls and travellers the same size on screen as you zoom.
    for (const { ball, scale } of scaledBalls) {
      ball.scale.setScalar(camera.position.distanceTo(ball.position) * scale);
    }
    // Hide travellers' name labels when they're round the back of the globe.
    for (const { traveller } of layers) {
      traveller.userData.label.visible = facesCamera(traveller.position, camera);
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

  // The timeline slows down during these periods, so journeys can be watched.
  const spans = layers.map((l) => ({ start: l.startTime, end: l.endTime }));

  return { getExtraInfo, setTime, setTerrain, spans };
}

// Adds a row to the Journeys key: [tick box] [colour] [title] [▶]
function addLegendRow(journey) {
  const row = document.createElement('div');
  row.className = 'legend-row';

  // A <label> around the tick box and text makes the whole name clickable.
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = true;
  const swatch = document.createElement('span');
  swatch.className = 'legend-swatch';
  swatch.style.background = journey.colour;
  const text = document.createElement('span');
  text.textContent = journey.title;
  label.append(checkbox, swatch, text);

  const playButton = document.createElement('button');
  playButton.className = 'legend-play';
  playButton.textContent = '▶';
  playButton.title = `Play ${journey.character}'s journey`;

  row.append(label, playButton);
  document.getElementById('legend-rows').append(row);
  return { row, checkbox, playButton };
}
