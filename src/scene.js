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

// Sky colour, also used for the distance haze so far-off land fades into it.
const SKY_COLOUR = 0x9ec5e8;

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
    20000,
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
      panWithKeys();
      controls.update(); // needed every frame for the damping glide
      keepOverMap();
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
  // glide. The camera keeps its viewing angle.
  let flyTarget = null;
  let flyDistance = null;
  function flyTo(position, distance = null) {
    flyTarget = position.clone();
    flyDistance = distance;
  }
  onFrame(() => {
    if (!flyTarget) return;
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
  // Stop gliding if the user grabs the map themselves.
  controls.addEventListener('start', () => (flyTarget = null));

  // jumpTo(position): like flyTo, but instantly – used to set the starting view.
  function jumpTo(position) {
    camera.position.add(position.clone().sub(controls.target));
    controls.target.copy(position);
  }

  return { scene, camera, renderer, controls, start, onFrame, flyTo, jumpTo };
}
