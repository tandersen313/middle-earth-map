// ---------------------------------------------------------------------------
// clicks.js – works out what you clicked on in the 3D scene.
//
// Several things on the map are clickable (place pins, journey stops…). If
// each one listened for clicks separately they'd trip over each other – e.g.
// the pins would think "nothing of mine was hit, close the panel!" right after
// a journey stop opened it. So there is ONE click listener here, and other
// files register their clickable objects with it:
//
//   clicks.register(object, () => { ...what to do when clicked... });
//   clicks.onEmptyClick(() => { ...clicked on nothing clickable... });
//
// It uses a "raycaster": an invisible line shot from the camera through the
// mouse pointer, which reports every 3D object it passes through, nearest first.
// ---------------------------------------------------------------------------

import * as THREE from 'three';

export function createClickHandler(renderer, camera) {
  const targets = []; // { object, onClick }
  const emptyHandlers = [];
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const canvas = renderer.domElement;
  let downX = 0, downY = 0;

  // Dragging to spin the map also ends with a mouse-up, so we only count it
  // as a click if the mouse barely moved between pressing and releasing.
  canvas.addEventListener('pointerdown', (event) => {
    downX = event.clientX;
    downY = event.clientY;
  });

  canvas.addEventListener('pointerup', (event) => {
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;

    // Convert the mouse position into the -1..+1 range Three.js expects.
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    // Only test objects that are currently visible (the timeline hides some).
    const visible = targets.filter((t) => isShown(t.object));
    const hits = raycaster.intersectObjects(visible.map((t) => t.object), true);

    if (hits.length > 0) {
      // The hit may be a small part of a registered object (e.g. the head of
      // a pin), so find the registered object it belongs to.
      const target = visible.find((t) => isPartOf(hits[0].object, t.object));
      target.onClick();
    } else {
      for (const handler of emptyHandlers) handler();
    }
  });

  return {
    register: (object, onClick) => targets.push({ object, onClick }),
    onEmptyClick: (handler) => emptyHandlers.push(handler),
  };
}

// True if the object and everything it sits inside are visible.
function isShown(object) {
  for (let o = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

// True if `child` is `parent` itself or somewhere inside it.
function isPartOf(child, parent) {
  for (let o = child; o; o = o.parent) if (o === parent) return true;
  return false;
}
