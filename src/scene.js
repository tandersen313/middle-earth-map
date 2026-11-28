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

// Sky colour, also used for the distance haze so far-off land fades into it.
const SKY_COLOUR = 0x9ec5e8;

export function createScene(container) {
  // --- 1. Scene -------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_COLOUR);
  // Fog: things more than 3000 units away start to fade, gone by 9000.
  scene.fog = new THREE.Fog(SKY_COLOUR, 3000, 9000);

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
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0); // the point the camera orbits around
  controls.enableDamping = true; // gentle "glide" after you let go
  controls.dampingFactor = 0.08;
  controls.minDistance = 40; // can't zoom closer than 40 miles
  controls.maxDistance = 5000; // or further than 5000 miles (enough to see the whole world)
  // Stop the camera from tipping below the horizon and looking up through
  // the ground (PI/2 would be exactly level with the ground).
  controls.maxPolarAngle = Math.PI / 2.15;
  // Pan sideways across the map rather than up into the sky.
  controls.screenSpacePanning = false;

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
      controls.update(); // needed every frame for the damping glide
      for (const callback of frameCallbacks) callback();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    });
  }

  // --- Gliding the camera to a point -------------------------------------------
  // flyTo(position) slides the view so that position ends up in the centre.
  // Each frame we move 8% of the remaining way, which gives a smooth ease-out
  // glide. The camera keeps its angle and zoom; it just slides.
  let flyTarget = null;
  function flyTo(position) {
    flyTarget = position.clone();
  }
  onFrame(() => {
    if (!flyTarget) return;
    const step = flyTarget.clone().sub(controls.target).multiplyScalar(0.08);
    controls.target.add(step);
    camera.position.add(step);
    if (step.length() < 0.05) flyTarget = null; // close enough – stop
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
