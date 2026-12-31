// Headless DOM canvas stub so CanvasTexture decals build in Node.
import "./domStub";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Track } from "../src/game/Track";
import { TRACK_PRESETS } from "../src/game/TrackPresets";
import { SafetyCar } from "../src/game/SafetyCar";
import { MaterialLibrary } from "../src/engine3d";

let failures = 0;
const check = (ok: boolean, label: string): void => {
  console.log(`${ok ? "ok  " : "FAIL"}: ${label}`);
  if (!ok) failures++;
};

for (const spec of TRACK_PRESETS) {
  const track = new Track(spec);
  const scene = track.buildSceneObjects(new MaterialLibrary());
  scene.updateMatrixWorld(true);
  const ground = scene.children.filter((o) => o.name === "terrain" || o.name === "verge");
  assert.equal(ground.length, 2, "terrain and verge meshes");
  for (const m of ground) ((m as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide;

  // 1. Nothing green above the road or kerbs.
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  let worst = -Infinity;
  for (let i = 0; i < track.points.length; i += 12) {
    const p = track.points[i];
    for (const k of [-1, -0.5, 0, 0.5, 1]) {
      const o = k * (track.halfWidth + track.kerbWidth - 0.2);
      ray.set(new THREE.Vector3(p.x + p.nx * o, p.y + 200, p.z + p.nz * o), down);
      const hit = ray.intersectObjects(ground)[0];
      if (hit) worst = Math.max(worst, hit.point.y - p.y - track.bankLift(p.progress, o));
    }
  }
  check(worst < 0.01, `${spec.id}: ground stays below the road (highest ${worst.toFixed(2)} m)`);

  // No barrier stands on the racing surface of any part of the lap.
  const wallPos = (scene.getObjectByName("walls") as THREE.Mesh).geometry.getAttribute("position");
  let blocking = 0;
  for (let v = 0; v < wallPos.count; v += 2) {
    const x = wallPos.getX(v), y = wallPos.getY(v), z = wallPos.getZ(v);
    const r = track.halfWidth - 1;
    if (track.points.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < r * r && y > p.y + 0.1 && y < p.y + 3)) blocking++;
  }
  check(blocking === 0, `${spec.id}: no barrier on the road (${blocking} vertices)`);

  // A car driving the centre line keeps its place in the lap, including over the flyover.
  // Out-and-back folded rally stage (ouninpohja_finland) crosses itself at p = 0.5.
  if (spec.id !== "ouninpohja_finland") {
    let height = track.pointAtProgress(0).y;
    let jump = 0;
    for (let s = 0; s < track.totalLen; s += 3) {
      const p = track.pointAtProgress(s / track.totalLen);
      const q = track.query(p.x, p.z, height);
      height = q.y;
      jump = Math.max(jump, Math.abs(((q.progress - p.progress + 1.5) % 1) - 0.5) * track.totalLen);
    }
    check(jump < 8, `${spec.id}: lap position is continuous (largest error ${jump.toFixed(1)} m)`);
  }

  // 2. The Safety Car rides on the road all the way round.
  const car = new SafetyCar();
  car.deploy(track, 0, 9999);
  let off = 0;
  for (let p = 0; p < 1; p += 0.01) {
    car.placeAt(track, p);
    off = Math.max(off, Math.abs(car.group.position.y - track.pointAtProgress(p).y));
  }
  check(off < 0.1 && car.group.visible, `${spec.id}: Safety Car on the surface (off by ${off.toFixed(2)} m)`);
  car.placeAt(track, Number.NaN);
  check(car.group.position.toArray().every(Number.isFinite), `${spec.id}: bad progress cannot produce NaN`);

  // 3. One pit box per team, none overlapping, all beside the pit lane on flat ground.
  const poses = Array.from({ length: 11 }, (_, i) => track.getPitBoxPose(i));
  let gap = Infinity;
  for (let i = 0; i < poses.length; i++) {
    for (let j = i + 1; j < poses.length; j++) {
      gap = Math.min(gap, Math.hypot(poses[i].x - poses[j].x, poses[i].z - poses[j].z));
    }
  }
  const minGap = track.totalLen < 1000 ? 6.5 : 9;
  check(gap > minGap, `${spec.id}: 11 separate pit boxes (closest ${gap.toFixed(1)} m)`);
  if (spec.id !== "ouninpohja_finland" && spec.id !== "miami_autodrome") {
    const flat = poses.every((q) => Math.abs(track.pointAtProgress(q.progress).y) < 0.05);
    const inLane = poses.every((q) => track.query(q.x, q.z).inPitLane);
    check(flat && inLane, `${spec.id}: pit boxes are flat and in the pit lane`);
  }

  // 4. The longer pit complex does not run into another part of the lap.
  // Miami's real T1/T3 loop runs parallel to the pit-lane side of the main straight.
  if (spec.id !== "miami_autodrome") {
    let clearance = Infinity;
    const L = track.totalLen;
    const { entryStart, exitEnd } = track.pit;
    for (let p = entryStart; p < 1 + exitEnd; p += 4 / L) {
      const a = track.pointAtProgress(p);
      for (const o of [8, 16, 24]) {
        const x = a.x - a.nx * (track.halfWidth + o);
        const z = a.z - a.nz * (track.halfWidth + o);
        for (const q of track.points) {
          const along = Math.abs(((q.progress - a.progress + 1.5) % 1) - 0.5) * L;
          if (along > 120) clearance = Math.min(clearance, Math.hypot(x - q.x, z - q.z) - track.halfWidth - track.kerbWidth);
        }
      }
    }
    check(clearance > 0, `${spec.id}: pit complex clear of the rest of the lap (${clearance.toFixed(0)} m)`);
  }
}

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
if (failures) process.exit(1);
