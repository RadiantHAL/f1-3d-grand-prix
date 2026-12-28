import * as THREE from "three";

// Soft grounding blob under the chassis. It works with shadow maps off (mobile) and under flat
// light, where the sun shadow alone leaves cars looking as if they float.
let material: THREE.MeshBasicMaterial | undefined;
const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function shadowMaterial(): THREE.MeshBasicMaterial {
  if (material) return material;
  const w = 64, h = 128;
  const data = new Uint8Array(w * h * 4); // greyscale opacity mask
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // Superellipse falloff: close to the car's rounded-rectangle footprint.
      const u = Math.abs((i + 0.5) / w - 0.5) * 2;
      const v = Math.abs((j + 0.5) / h - 0.5) * 2;
      const r = (u ** 4 + v ** 4) ** 0.25;
      const t = Math.min(1, Math.max(0, (1 - r) / 0.4));
      data.fill(Math.round(255 * t * t * (3 - 2 * t)), (j * w + i) * 4, (j * w + i) * 4 + 4);
    }
  }
  const alphaMap = new THREE.DataTexture(data, w, h);
  alphaMap.magFilter = alphaMap.minFilter = THREE.LinearFilter;
  alphaMap.needsUpdate = true;
  material = new THREE.MeshBasicMaterial({
    alphaMap, color: 0x000000, opacity: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  return material;
}

/** Cars face local +x, so length runs along x and width along z. */
export function addContactShadow(root: THREE.Group, length = 6, width = 2.7): void {
  const mesh = new THREE.Mesh(geometry, shadowMaterial());
  mesh.name = "Contact_Shadow";
  // The texture's long axis lands on z after the flat rotation, so turn it onto x.
  mesh.rotation.y = Math.PI / 2;
  mesh.scale.set(width, 1, length);
  mesh.position.y = 0.05;
  mesh.renderOrder = 1;
  root.add(mesh);
}
