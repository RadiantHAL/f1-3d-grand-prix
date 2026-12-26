// Runs in the browser for scripts/export-preview.mjs.
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { MaterialLibrary } from "../src/engine3d";
import { preloadBlenderAssets } from "../src/game/BlenderAssets";
import { Track } from "../src/game/Track";
import { getTrackPreset, type TrackId } from "../src/game/TrackPresets";

/** Blender collection for an object, decided by the nearest named ancestor. */
const COLLECTIONS: [RegExp, string][] = [
<<<<<<< HEAD
  [/^(road|kerbs|gravel|markings|finish_line|racing_line|skid_marks|sausage_kerbs|serrated_kerbs|flyover)$/, "Track_Surface"],
||||||| 9992776
=======
  [/^(road|kerbs|gravel|markings|finish_line|weather_surface|racing_line|skid_marks|sausage_kerbs|serrated_kerbs|flyover)$/, "Track_Surface"],
>>>>>>> dynamic-weather
  [/^(walls|tecpro|armco|tyre_barriers|fence_posts|catch_fence|bollards)$/, "Safety_Barriers"],
  [/^(pit_complex|pit_garage|pit_prop:.*)$/, "Pit_Complex"],
  [/^(start_gantry|drs_board|brake_boards|brake_boards_\d+|brake_board_legs_\d+|marshal_posts|marshals|flag_panels|cranes|crane_booms|safety_vehicles|light_bars|sector_boards|weather_mast|weather_sensors|floodlight_tower|light_masts|light_heads)$/, "Racing_Infrastructure"],
  [/^(ad_boards|flags|poles|screens|screen_stands|grandstand.*|crowd|podium|media_tower.*|team_trucks|truck_roofs|hospitality|glass)$/, "Track_Decorations"],
];

function collectionOf(object: THREE.Object3D): string {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    const found = COLLECTIONS.find(([pattern]) => pattern.test(o!.name));
    if (found) return found[1];
  }
  return "Circuit_Environment";
}

export async function exportTrack(trackId: TrackId): Promise<string> {
  await new Promise<void>((resolve) => preloadBlenderAssets(resolve));
  const source = new Track(getTrackPreset(trackId)).buildSceneObjects(new MaterialLibrary());
  source.updateMatrixWorld(true);

  // Flatten to plain meshes. Instances share geometry, so they stay light in Blender.
  const scene = new THREE.Scene();
  const tinted = new Map<string, THREE.Material>();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const add = (from: THREE.Mesh, material: THREE.Material | THREE.Material[], world: THREE.Matrix4, name: string) => {
    const mesh = new THREE.Mesh(from.geometry, material);
    world.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.name = name;
    mesh.userData = { collection: collectionOf(from) };
    scene.add(mesh);
  };
  source.traverseVisible((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    let name = mesh.name;
    for (let o = mesh.parent; !name && o && o !== source; o = o.parent) name = o.name;
    name ||= "scenery";
    const instanced = mesh as THREE.InstancedMesh;
    if (!instanced.isInstancedMesh) return add(mesh, mesh.material, mesh.matrixWorld, name);
    for (let i = 0; i < instanced.count; i++) {
      instanced.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      let material = mesh.material as THREE.MeshStandardMaterial;
      if (instanced.instanceColor) {
        instanced.getColorAt(i, color);
        const key = `${material.uuid}:${color.getHexString()}`;
        let copy = tinted.get(key) as THREE.MeshStandardMaterial | undefined;
        if (!copy) {
          copy = material.clone();
          copy.color.multiply(color);
          tinted.set(key, copy);
        }
        material = copy;
      }
      add(mesh, material, matrix, name);
    }
  });

  const glb = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  const url = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(new Blob([glb]));
  });
  return url.slice(url.indexOf(",") + 1);
}
