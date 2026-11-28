// ---------------------------------------------------------------------------
// scene.js – the "stage" everything else is placed on.
//
// A Three.js app always needs four things:
//   1. a SCENE    – the container that holds every 3D object
//   2. a CAMERA   – where we look from
//   3. a RENDERER – draws the scene from the camera's view onto the web page
//   4. a LOOP     – redraws about 60 times per second so movement looks smooth
//
// We also add lights (otherwise everything is black) and OrbitControls,
// which give us the Google Earth-style mouse controls.
//
// Plus a second "label renderer": it places ordinary HTML elements (like the
// place names) at 3D positions, so they can be styled with CSS and clicked
// like any web page element.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { MAP_MIN_X, MAP_MAX_X, MAP_MIN_Y, MAP_MAX_Y, MAP_CENTRE_X, MAP_CENTRE_Y } from './mapFrame.js';
import { GLOBE_CENTRE, GLOBE_RADIUS, GLOBE_NORTH, setBend } from './globe.js';

// Sky colour, also used for the distance haze so far-off land fades into it.
const SKY_COLOUR = 0x9ec5e8;
// Background once the world is round: dark space around the globe.
const SPACE_COLOUR = 0x0b1220;
// How long the world takes to bend into a globe (or back), in seconds.
const BEND_SECONDS = 2.5;
// Where the camera looks when the world goes back to flat: the middle of Middle-earth.
const FLAT_HOME = new THREE.Vector3(1000 - MAP_CENTRE_X, 0, 800 - MAP_CENTRE_Y);
const FLAT_CAMERA_OFFSET = new THREE.Vector3(0, 1300, 1400);
// How high above the globe the camera goes when the world becomes round.
const GLOBE_VIEW_ALTITUDE = 7600;
// How high above Middle-earth the camera starts if the app opens on the globe.
const GLOBE_START_ALTITUDE = 2600;

export function createScene(container) {
  // --- 1. Scene -------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_COLOUR);
  // Fog: things more than 5000 units away start to fade, gone by 14000.
  scene.fog = new THREE.Fog(SKY_COLOUR, 5000, 14000);

  // --- 2. Camera --------------------------------------------------------------
  // 1 unit in our world = 1 mile on the map.
  // PerspectiveCamera(field of view in degrees, width/height ratio, near, far)
  // "near" and "far" are the closest and farthest distances it can see.
  const camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    1,
    60000, // far enough to see the whole globe
  );
  // Start up high and to the south, looking north across the map.
  camera.position.set(0, 1300, 1400);

  // --- 3. Renderer ------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true }); // smooth edges
  renderer.setPixelRatio(window.devicePixelRatio); // sharp on Retina screens
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement); // adds a <canvas> to the page

  // Label renderer: a see-through layer on top of the 3D canvas holding the
  // HTML labels. "pointer-events: none" lets mouse drags pass through it to
  // the 3D canvas underneath; each label turns clicks back on for itself.
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.top = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  container.appendChild(labelRenderer.domElement);

  // --- Lights -----------------------------------------------------------------
  // Hemisphere light: soft sky-blue from above, earthy colour from below.
  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x4a3b2a, 0.9));
  // Directional light acts like the sun. Placed in the north-west, the way
  // shaded relief maps are traditionally lit, so mountains read clearly.
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(-1000, 800, -600);
  scene.add(sun);

  // --- Mouse controls ---------------------------------------------------------
  // Set up like an online map:
  //   drag (left button)            -> move around the map
  //   Shift+drag, Ctrl+drag,
  //   or right-drag                 -> tilt and turn the view
  //   scroll / pinch                -> zoom in or out, towards the mouse pointer
  // (OrbitControls swaps "move" for "tilt and turn" by itself when Shift,
  // Ctrl or Cmd is held down during a left-drag.)
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0); // the point the camera looks at (and turns around)
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.PAN,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.ROTATE,
  };
  // Touch screens: one finger moves, two fingers zoom and turn.
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.zoomToCursor = true; // zoom towards whatever is under the mouse
  controls.enableDamping = true; // gentle "glide" after you let go
  controls.dampingFactor = 0.08;
  controls.minDistance = 40; // can't zoom closer than 40 miles
  controls.maxDistance = 8000; // or further than 8000 miles (enough to see the whole world)
  // Stop the camera from tipping below the horizon and looking up through
  // the ground (PI/2 would be exactly level with the ground).
  controls.maxPolarAngle = Math.PI / 2.15;
  // Move across the map's surface rather than up into the sky.
  controls.screenSpacePanning = false;

  // Keep the view over the map, so you can't drift off into empty space and
  // lose it. (The map's edges in 3D units – the map is centred on 0, 0.)
  const edges = {
    minX: MAP_MIN_X - MAP_CENTRE_X, maxX: MAP_MAX_X - MAP_CENTRE_X,
    minZ: MAP_MIN_Y - MAP_CENTRE_Y, maxZ: MAP_MAX_Y - MAP_CENTRE_Y,
  };
  function keepOverMap() {
    const t = controls.target;
    const clampedX = THREE.MathUtils.clamp(t.x, edges.minX, edges.maxX);
    const clampedZ = THREE.MathUtils.clamp(t.z, edges.minZ, edges.maxZ);
    // Move the camera by the same amount, so the view slides back rather than tilting.
    camera.position.x += clampedX - t.x;
    camera.position.z += clampedZ - t.z;
    t.x = clampedX;
    t.z = clampedZ;
  }

  // --- Flat map or round globe -----------------------------------------------------
  // On the flat map the camera looks at a point on the ground and you drag to
  // move around. On the globe the camera looks at the globe's centre, and
  // dragging spins the globe (like Google Earth).
  let round = false;
  // Which way is "up" for the camera: straight up on the flat map, the
  // globe's north pole on the globe (so north stays at the top of the
  // screen). OrbitControls works out its turning from the camera's "up" once,
  // when it's created, and keeps it in two internal values – so they're
  // updated here too.
  function setCameraUp(up) {
    camera.up.copy(up);
    controls._quat.setFromUnitVectors(camera.up, new THREE.Vector3(0, 1, 0));
    controls._quatInverse.copy(controls._quat).invert();
  }

  function useFlatControls() {
    setCameraUp(new THREE.Vector3(0, 1, 0));
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    controls.enablePan = true;
    controls.zoomToCursor = true;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 40;
    controls.maxDistance = 8000;
  }
  function useGlobeControls() {
    setCameraUp(GLOBE_NORTH);
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
    controls.enablePan = false; // the globe stays in the middle
    controls.zoomToCursor = false;
    controls.minPolarAngle = 0.01; // can look at the poles but not flip over
    controls.maxPolarAngle = Math.PI - 0.01;
    controls.minDistance = GLOBE_RADIUS + 40; // can't zoom into the ground
    controls.maxDistance = GLOBE_RADIUS * 4;
  }

  // setRound(true) bends the world into a globe over a couple of seconds;
  // setRound(false) flattens it again. { instant: true } skips the animation
  // (used when the app first opens, so it starts already round).
  let bendProgress = 0; // 0..1, how far through the bending we are
  function setRound(on, { instant = false } = {}) {
    if (instant) {
      bendProgress = on ? 1 : 0;
      setBend(bendProgress);
      scene.background = new THREE.Color(on ? SPACE_COLOUR : SKY_COLOUR);
      if (on) {
        round = true;
        useGlobeControls();
        controls.target.copy(GLOBE_CENTRE);
        // Straight above the middle of Middle-earth, looking down.
        camera.position.copy(GLOBE_CENTRE).add(new THREE.Vector3(0, GLOBE_RADIUS + GLOBE_START_ALTITUDE, 0));
        scene.fog = null;
      }
      return;
    }
    if (on === round) return;
    round = on;
    flyTarget = null;
    if (round) {
      // Look at the globe's centre from where the camera is now, then back
      // away so the whole globe comes into view as it bends.
      useGlobeControls();
      controls.target.copy(GLOBE_CENTRE);
      flyTo(GLOBE_CENTRE.clone().add(camera.position.clone().sub(GLOBE_CENTRE).setLength(GLOBE_RADIUS)), GLOBE_VIEW_ALTITUDE);
      scene.fog = null; // no haze in space
    } else {
      // Back to the flat map, looking at the middle of Middle-earth.
      useFlatControls();
      controls.target.copy(FLAT_HOME);
      camera.position.copy(FLAT_HOME).add(FLAT_CAMERA_OFFSET);
      scene.fog = new THREE.Fog(SKY_COLOUR, 5000, 14000);
    }
  }

  // Each frame, move the bend a little towards flat or round.
  const sky = new THREE.Color(SKY_COLOUR);
  const space = new THREE.Color(SPACE_COLOUR);
  let lastTime = performance.now();
  function animateBend() {
    const now = performance.now();
    const seconds = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    const goal = round ? 1 : 0;
    if (bendProgress === goal) return;
    const step = seconds / BEND_SECONDS;
    bendProgress = goal > bendProgress ? Math.min(goal, bendProgress + step) : Math.max(goal, bendProgress - step);
    const eased = THREE.MathUtils.smoothstep(bendProgress, 0, 1); // start and finish gently
    setBend(eased);
    scene.background = sky.clone().lerp(space, eased);
  }

  // --- Arrow keys / WASD move the map ---------------------------------------------
  // Each frame a key is held, slide the view a little in that direction,
  // relative to the way the camera is facing. The step grows with zoom, so
  // it feels the same speed whether you're zoomed in or out.
  const keysDown = new Set();
  const PAN_KEYS = {
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  };
  window.addEventListener('keydown', (event) => {
    // Leave the keys alone while typing or using the timeline slider.
    if (event.target.closest?.('input, textarea, select, button')) return;
    if (PAN_KEYS[event.code]) {
      keysDown.add(event.code);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => keysDown.delete(event.code));
  window.addEventListener('blur', () => keysDown.clear());

  function panWithKeys() {
    if (keysDown.size === 0) return;
    if (round) {
      // On the globe, the keys spin it instead.
      for (const code of keysDown) {
        const [sideways, ahead] = PAN_KEYS[code];
        controls.rotateLeft(sideways * 0.015);
        controls.rotateUp(-ahead * 0.015);
      }
      flyTarget = null;
      return;
    }
    // "Forward" = the direction the camera faces, flattened onto the ground.
    const forward = controls.target.clone().sub(camera.position).setY(0).normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const speed = camera.position.distanceTo(controls.target) * 0.015;
    const move = new THREE.Vector3();
    for (const code of keysDown) {
      const [sideways, ahead] = PAN_KEYS[code];
      move.addScaledVector(right, sideways * speed).addScaledVector(forward, ahead * speed);
    }
    controls.target.add(move);
    camera.position.add(move);
    flyTarget = null; // moving by hand cancels any glide
  }

  // --- Keep everything the right size if the window is resized ----------------
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
  });

  // --- 4. The render loop -----------------------------------------------------
  // Other parts of the app can ask to run some code every frame (e.g. the
  // markers resize themselves as you zoom) by calling onFrame(theirFunction).
  const frameCallbacks = [];
  function onFrame(callback) {
    frameCallbacks.push(callback);
  }

  function start() {
    renderer.setAnimationLoop(() => {
      animateBend();
      panWithKeys();
      controls.update(); // needed every frame for the damping glide
      if (!round) keepOverMap();
      for (const callback of frameCallbacks) callback();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    });
  }

  // --- Gliding the camera to a point -------------------------------------------
  // flyTo(position) slides the view so that position ends up in the centre.
  // flyTo(position, distance) also zooms so the camera ends up that many
  // miles away (used by the "Go to" buttons).
  // Each frame we move 8% of the remaining way, which gives a smooth ease-out
  // glide. On the flat map the camera keeps its viewing angle; on the globe
  // it swings round the globe until the place is straight below it.
  let flyTarget = null;
  let flyDistance = null;
  function flyTo(position, distance = null) {
    flyTarget = position.clone();
    flyDistance = distance;
  }
  onFrame(() => {
    if (!flyTarget) return;
    if (round) {
      flyAroundGlobe();
      return;
    }
    const step = flyTarget.clone().sub(controls.target).multiplyScalar(0.08);
    controls.target.add(step);
    camera.position.add(step);
    // Zoom in or out a bit, keeping the same angle.
    let zoomLeft = 0;
    if (flyDistance !== null) {
      const offset = camera.position.clone().sub(controls.target);
      const current = offset.length();
      const next = current + (flyDistance - current) * 0.08;
      camera.position.copy(controls.target).add(offset.setLength(next));
      zoomLeft = Math.abs(flyDistance - next);
    }
    if (step.length() < 0.05 && zoomLeft < 1) flyTarget = null; // close enough – stop
  });
  // On the globe: move the camera round to above flyTarget, at the
  // requested height above the surface (or the current height).
  function flyAroundGlobe() {
    const fromCentre = camera.position.clone().sub(GLOBE_CENTRE);
    const placeFromCentre = flyTarget.clone().sub(GLOBE_CENTRE);
    const currentRadius = fromCentre.length();
    const goalRadius = flyDistance !== null ? placeFromCentre.length() + flyDistance : currentRadius;
    const direction = fromCentre.clone().normalize().lerp(placeFromCentre.clone().normalize(), 0.08).normalize();
    const radius = currentRadius + (goalRadius - currentRadius) * 0.08;
    camera.position.copy(GLOBE_CENTRE).addScaledVector(direction, radius);
    const angleLeft = direction.angleTo(placeFromCentre);
    if (angleLeft < 0.0005 && Math.abs(goalRadius - radius) < 1) flyTarget = null;
  }

  // Stop gliding if the user grabs the map themselves.
  controls.addEventListener('start', () => (flyTarget = null));

  // jumpTo(position): like flyTo, but instantly – used to set the starting view.
  function jumpTo(position) {
    camera.position.add(position.clone().sub(controls.target));
    controls.target.copy(position);
  }

  return { scene, camera, renderer, controls, start, onFrame, flyTo, jumpTo, setRound };
}
