/**
 * Circuit-specific scenery: COTA's observation tower and Turn 1 bank, Zandvoort's
 * dunes and marram grass. Everything is built in the road's flat frame, so banking
 * tilts it with the rest of the scene.
 */
import * as THREE from "three";
import { findCorners } from "./trackside";
import { PIT_CFG } from "./PitLane";
import type { Track } from "./Track";

export function buildLandmarks(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = "landmarks";
  if (track.spec.landmarks === "cota") {
    observationTower(track, group);
    hillsideBank(track, group);
    sausageKerbs(track, group);
  } else if (track.spec.landmarks === "zandvoort") {
    dunes(track, group);
    pitExitGravel(track, group);
  }
  return group;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const material = (color: number, roughness = 0.8): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05, side: THREE.DoubleSide });

/** World position `lat` metres towards +n at a lap fraction. */
function beside(track: Track, progress: number, lat: number): { x: number; z: number; y: number } {
  const p = track.pointAtProgress(progress);
  return { x: p.x + p.nx * lat, z: p.z + p.nz * lat, y: p.y };
}

/** The red-framed tower: a white shaft, red tubes sweeping up one side and over the deck. */
function observationTower(track: Track, group: THREE.Group): void {
  const spot = (() => {
    for (const progress of [0.83, 0.81, 0.85, 0.79, 0.77, 0.87])
      for (const off of [22, 34, 48, 64])
        for (const side of [1, -1]) {
          const at = beside(track, progress, side * (track.barrierDist + off));
          if (track.query(at.x, at.z).dist > track.barrierDist + 14 && track.footprintClear(at.x, at.z, 0, 14, 14, at.y, 90)) return at;
        }
    return null;
  })();
  if (!spot) return;
  const tower = new THREE.Group();
  tower.name = "cota_tower";
  tower.position.set(spot.x, track.footingAt(spot.x, spot.z, 0, 12, 12), spot.z);
  // broadside to the track, so the red frame reads as a fan and not a single line
  const q = track.query(spot.x, spot.z);
  tower.rotation.y = Math.atan2(q.closestX - spot.x, q.closestZ - spot.z) + 1.1;
  const white = material(0xe5e7eb, 0.6), red = material(0xc8102e, 0.45), glass = material(0x1e3a5f, 0.2);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.6, 70, 14), white);
  shaft.position.y = 35;
  tower.add(shaft);
  for (let i = 0; i < 15; i++) {
    const t = i / 14 - 0.5;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(t * 20, 0, 11), new THREE.Vector3(t * 12, 30, 5), new THREE.Vector3(t * 10, 58, 3.8),
      new THREE.Vector3(t * 13, 72, 1), new THREE.Vector3(t * 24, 77, -7),
    ]);
    tower.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.36, 6), red));
  }
  for (const [y, r] of [[68, 8], [72.5, 6.5]]) {
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(r, r - 0.8, 0.6, 24), white);
    deck.position.y = y;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.2, 24, 1, true), glass);
    rail.position.y = y + 0.9;
    tower.add(deck, rail);
  }
  group.add(tower);
}

/** Grass bank full of spectators on the outside of Turn 1. */
function hillsideBank(track: Track, group: THREE.Group): void {
  const corner = findCorners(track).find((c) => c.angle > 1.5 && c.apex < track.totalLen / 2);
  if (!corner) return;
  const side = -corner.inside;
  const rows: [number, number][] = [[5, 0], [22, 7.5], [26, 7.5], [34, 0]]; // out from the barrier, height
  const pos: number[] = [];
  const crowd: THREE.Vector3[] = [];
  const random = rng(16);
  const column = (m: number): THREE.Vector3[] | null => {
    const out: THREE.Vector3[] = [];
    for (const [o, h] of rows) {
      const at = beside(track, m / track.totalLen, side * (track.barrierDist + o));
      if (track.query(at.x, at.z).dist < track.barrierDist + 4) return null;
      const ground = track.groundAt(at.x, at.z);
      out.push(new THREE.Vector3(at.x, ground + h - (h ? 0 : 0.4), at.z));
    }
    return out;
  };
  for (let m = corner.apex - 70; m < corner.apex + 60; m += 5) {
    const a = column(m), b = column(m + 5);
    if (!a || !b) continue;
    for (let r = 0; r < rows.length - 1; r++)
      for (const v of [a[r], a[r + 1], b[r + 1], a[r], b[r + 1], b[r]]) pos.push(v.x, v.y, v.z);
    for (let k = 0; k < 26; k++) {
      const u = 0.08 + random() * 0.9, w = random();
      crowd.push(a[0].clone().lerp(a[1], u).lerp(b[0].clone().lerp(b[1], u), w).add(new THREE.Vector3(0, 0.45, 0)));
    }
  }
  if (!pos.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const bank = new THREE.Mesh(geo, material(track.spec.groundColor, 0.95));
  bank.name = "hillside";
  group.add(bank);
  const people = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.9, 0.5), material(0xffffff), crowd.length);
  people.name = "hillside_crowd";
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const shirts = [0xdc2626, 0xf8fafc, 0x2563eb, 0xfacc15, 0xf97316, 0x1e293b];
  crowd.forEach((v, i) => {
    dummy.position.copy(v);
    dummy.updateMatrix();
    people.setMatrixAt(i, dummy.matrix);
    people.setColorAt(i, color.setHex(shirts[Math.floor(random() * shirts.length)]));
  });
  group.add(people);
}

/** Raised yellow sausage kerbs just behind the apex kerb. */
function sausageKerbs(track: Track, group: THREE.Group): void {
  const places: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const lat = track.halfWidth + track.kerbWidth + 0.45;
  for (const c of findCorners(track).filter((k) => k.angle > 0.9)) {
    for (let m = c.apex - 6; m <= c.apex + 6; m += 2.4) {
      const progress = (((m / track.totalLen) % 1) + 1) % 1;
      if (c.inside < 0 && track.pit.inZone(progress)) continue;
      const at = beside(track, progress, c.inside * lat);
      const p = track.pointAtProgress(progress);
      dummy.position.set(at.x, at.y + 0.03, at.z);
      dummy.rotation.set(0, Math.atan2(-p.tz, p.tx), 0);
      dummy.updateMatrix();
      places.push(dummy.matrix.clone());
    }
  }
  if (!places.length) return;
  const geo = new THREE.CylinderGeometry(0.16, 0.16, 2, 8, 1, false).rotateZ(Math.PI / 2).scale(1, 0.8, 1.4);
  const mesh = new THREE.InstancedMesh(geo, material(0xfacc15, 0.6), places.length);
  mesh.name = "sausage_kerbs";
  places.forEach((m, i) => mesh.setMatrixAt(i, m));
  group.add(mesh);
}

/** Sand dunes outside the barriers, with tufts of marram grass on them and at their feet. */
function dunes(track: Track, group: THREE.Group): void {
  const random = rng(1948);
  const mounds: { matrix: THREE.Matrix4; color: number }[] = [];
  const tufts: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const clear = (x: number, z: number, r: number): boolean => {
    const q = track.query(x, z);
    const pit = track.pit.inZone(q.progress) ? PIT_CFG.laneOuterO + 8 : 0;
    return q.dist > Math.max(track.barrierDist + 5, track.halfWidth + pit) + r;
  };
  const tuft = (x: number, y: number, z: number): void => {
    for (let k = 0; k < 5; k++) {
      dummy.position.set(x + (random() - 0.5) * 1.1, y + 0.35, z + (random() - 0.5) * 1.1);
      dummy.rotation.set((random() - 0.5) * 0.7, random() * 6, (random() - 0.5) * 0.7);
      dummy.scale.setScalar(0.7 + random() * 0.7);
      dummy.updateMatrix();
      tufts.push(dummy.matrix.clone());
    }
  };
  for (let m = 0; m < track.totalLen; m += 13) {
    for (const side of [-1, 1]) {
      const radius = 5 + random() * 9;
      const at = beside(track, m / track.totalLen, side * (track.barrierDist + 7 + radius + random() * 18));
      if (clear(at.x, at.z, radius)) {
        const height = 2 + random() * 4.5;
        const ground = track.groundAt(at.x, at.z) - 0.8;
        dummy.position.set(at.x, ground, at.z);
        dummy.rotation.set(0, random() * 6, 0);
        dummy.scale.set(radius, height, radius * (0.6 + random() * 0.4));
        dummy.updateMatrix();
        mounds.push({ matrix: dummy.matrix.clone(), color: random() < 0.5 ? 0xd2bb86 : 0xc4ad78 });
        for (let k = 0; k < 3; k++) tuft(at.x + (random() - 0.5) * radius * 0.6, ground + height * 0.72, at.z + (random() - 0.5) * radius * 0.6);
      }
      // low grass just behind the fence
      const near = beside(track, (m + 6) / track.totalLen, side * (track.barrierDist + 6 + random() * 5));
      if (clear(near.x, near.z, 0)) tuft(near.x, track.groundAt(near.x, near.z) - 0.15, near.z);
    }
  }
  const dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const sand = new THREE.InstancedMesh(dome, material(0xffffff, 0.98), mounds.length);
  sand.name = "dunes";
  const color = new THREE.Color();
  mounds.forEach((d, i) => {
    sand.setMatrixAt(i, d.matrix);
    sand.setColorAt(i, color.setHex(d.color));
  });
  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.9, 4), material(0x8f9a5b, 0.95), tufts.length);
  grass.name = "marram_grass";
  tufts.forEach((m, i) => grass.setMatrixAt(i, m));
  group.add(sand, grass);
}

/** Gravel beyond the pit exit road where it runs round the outside of Tarzan. */
function pitExitGravel(track: Track, group: THREE.Group): void {
  const pos: number[] = [];
  const from = track.pit.exitEnd * track.totalLen - 190;
  for (let m = from; m < track.pit.exitEnd * track.totalLen - 20; m += 4) {
    const corner = [m, m + 4].map((s) => [PIT_CFG.laneOuterO + 0.6, PIT_CFG.laneOuterO + 7].map((o) => {
      const at = beside(track, s / track.totalLen, -(track.halfWidth + o));
      return new THREE.Vector3(at.x, at.y + 0.012, at.z);
    }));
    const [[a, b], [c, d]] = corner;
    if ([a, b, c, d].some((v) => track.query(v.x, v.z).dist < track.halfWidth + PIT_CFG.laneOuterO)) continue;
    for (const v of [a, c, d, a, d, b]) pos.push(v.x, v.y, v.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material(0xc2a375, 0.98));
  mesh.name = "gravel";
  group.add(mesh);
}
