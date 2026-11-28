// ---------------------------------------------------------------------------
// globe.js – bending the flat world into a round one.
//
// At the Downfall of Númenor the world was "made round" (The Silmarillion,
// 'Akallabêth'). Before that the map is flat; afterwards it's a globe.
//
// HOW: every point of the flat map (x east, z south, y up) is given a
// latitude and longitude, as if the map were wrapped onto a ball:
//   • 1 mile across the map = 1 mile along the ball's surface
//   • the middle of Middle-earth touches the ball at the top, so Middle-earth
//     itself hardly changes shape – the edges of the map curl away downwards
// `bend` (0 = flat, 1 = round) blends between the flat position and the
// position on the ball, which makes the bending animation.
//
// SIZE AND PLACE: Tolkien said Middle-earth is our own Earth in an imagined
// long-ago time, and compared Hobbiton's latitude with Oxford's and Minas
// Tirith's with Florence's (Letters of J.R.R. Tolkien, nos. 165, 211, 294).
// So the ball is Earth-sized (radius 3959 miles) and Middle-earth's middle is
// placed at about 47°N.
//
// Used by: terrain.js (bends the land and sea on the graphics card),
// markers.js and journeys.js (bend pins and paths), scene.js (camera).
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { MAP_CENTRE_X, MAP_CENTRE_Y } from './mapFrame.js';

export const GLOBE_RADIUS = 3959; // miles – the Earth's radius
const CENTRE_LATITUDE = THREE.MathUtils.degToRad(47); // middle of Middle-earth

// The point (map miles) that touches the top of the ball: the middle of
// Middle-earth. In 3D units the map is centred on 0, 0 (see terrain.js).
const TOUCH_X = 1000 - MAP_CENTRE_X;
const TOUCH_Z = 800 - MAP_CENTRE_Y;

// The centre of the ball, straight below the touching point.
export const GLOBE_CENTRE = new THREE.Vector3(TOUCH_X, -GLOBE_RADIUS, TOUCH_Z);

// The current bend (0 = flat, 1 = round), and functions to call when it changes.
let bend = 0;
const listeners = [];

// Values shared with the terrain's graphics-card code (see bendMaterial below).
export const globeUniforms = {
  uBend: { value: 0 },
  uTouch: { value: new THREE.Vector2(TOUCH_X, TOUCH_Z) },
  uRadius: { value: GLOBE_RADIUS },
  uLat0: { value: CENTRE_LATITUDE },
};

export function getBend() {
  return bend;
}

export function setBend(value) {
  bend = value;
  globeUniforms.uBend.value = value;
  for (const listener of listeners) listener(value);
}

// Ask to be told whenever the bend changes (e.g. to move pins).
export function onBendChange(listener) {
  listeners.push(listener);
}

// --- The maths (the same as the graphics-card version below) ------------------

const sinLat0 = Math.sin(CENTRE_LATITUDE);
const cosLat0 = Math.cos(CENTRE_LATITUDE);

// Turn a direction on the ball (as latitude/longitude maths gives it) into a
// direction in our 3D scene, where the touching point is straight up.
function toScene(v) {
  return new THREE.Vector3(
    v.x,
    v.y * sinLat0 + v.z * cosLat0, // how much it points "up"
    -(v.y * cosLat0 - v.z * sinLat0), // how much it points "south"
  );
}

// Latitude/longitude (radians) of a flat 3D point.
function latLon(flat) {
  return {
    lon: (flat.x - TOUCH_X) / GLOBE_RADIUS,
    lat: CENTRE_LATITUDE - (flat.z - TOUCH_Z) / GLOBE_RADIUS, // south = smaller latitude
  };
}

// The "up" direction at a point on the ball (pointing away from its centre).
function upOnBall(flat) {
  const { lat, lon } = latLon(flat);
  return toScene(new THREE.Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)));
}

// Where a flat point ends up for the current bend. flat.y is its height.
export function bendPoint(flat, amount = bend) {
  if (amount === 0) return flat.clone();
  const onBall = GLOBE_CENTRE.clone().addScaledVector(upOnBall(flat), GLOBE_RADIUS + flat.y);
  return flat.clone().lerp(onBall, amount);
}

// The direction of the globe's north pole (in our 3D scene). On the globe the
// camera keeps this direction at the top of the screen, like Google Earth.
export const GLOBE_NORTH = toScene(new THREE.Vector3(0, 1, 0));

// Which way is "up" at a flat point for the current bend (for standing pins up).
export function upAt(flat, amount = bend) {
  return new THREE.Vector3(0, 1, 0).lerp(upOnBall(flat), amount).normalize();
}

// Is a (bent) point on the side of the globe facing the camera? Used to hide
// labels on the far side. Always true while the world is mostly flat.
export function facesCamera(point, camera) {
  if (bend < 0.5) return true;
  const out = point.clone().sub(GLOBE_CENTRE);
  const toCamera = camera.position.clone().sub(GLOBE_CENTRE);
  // Visible if it's above the horizon as seen from the camera.
  return out.dot(toCamera) > GLOBE_RADIUS * GLOBE_RADIUS * 0.98;
}

// --- The graphics-card version, for the terrain and sea ---------------------------
// Three.js builds each material's drawing code from small chunks. We swap two
// of them: where it reads the surface's direction ("normal") and where it
// reads each point's position, so both get bent the same way as above.
export function bendMaterial(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, globeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        'void main() {',
        `uniform float uBend;
        uniform vec2 uTouch;
        uniform float uRadius;
        uniform float uLat0;
        vec3 toScene(vec3 v) {
          return vec3(v.x, v.y * sin(uLat0) + v.z * cos(uLat0), -(v.y * cos(uLat0) - v.z * sin(uLat0)));
        }
        void main() {`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float lon = (position.x - uTouch.x) / uRadius;
        float lat = uLat0 - (position.z - uTouch.y) / uRadius;
        vec3 ballUp = toScene(vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)));
        vec3 ballEast = toScene(vec3(cos(lon), 0.0, -sin(lon)));
        vec3 ballSouth = toScene(vec3(sin(lat) * sin(lon), -cos(lat), sin(lat) * cos(lon)));
        vec3 bentNormal = normal.x * ballEast + normal.y * ballUp + normal.z * ballSouth;
        vec3 objectNormal = normalize(mix(normal, bentNormal, uBend));`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 onBall = vec3(uTouch.x, -uRadius, uTouch.y) + (uRadius + position.y) * ballUp;
        vec3 transformed = mix(position, onBall, uBend);`,
      );
  };
}

// --- The ocean sphere ---------------------------------------------------------------
// Our map covers only part of the globe; this fills in the rest with sea.
// It fades in as the world bends, and is hidden while the world is flat.
export function createOceanSphere(seaLevelHeight) {
  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS + seaLevelHeight - 0.5, 160, 80),
    new THREE.MeshStandardMaterial({ color: 0x2f5f8a, roughness: 0.8, transparent: true, opacity: 0 }),
  );
  ocean.position.copy(GLOBE_CENTRE);
  ocean.visible = false;
  onBendChange((amount) => {
    ocean.visible = amount > 0.001;
    ocean.material.opacity = amount;
  });
  return ocean;
}
