// Nothing may stand above the drivable road (racing surface, kerbs or pit lane) on any circuit.
import "./domStub";
import * as THREE from "three";
import { MaterialLibrary } from "../src/engine3d";
import { PIT_CFG } from "../src/game/PitLane";
import { Track } from "../src/game/Track";
import { TRACK_PRESETS } from "../src/game/TrackPresets";
import { loadPropsNode } from "./loadPropsNode";

const PROPS = ["grandstand", "floodlight_tower", "drs_board", "catch_fence", "pit_gantry", "pit_wall_pod",
  "pit_equip_front_jack", "pit_equip_rear_jack", "pit_equip_wing_trolley", "pit_equip_tyre_trolley"];
/** Paint and road surface: allowed to lie on the road. */
const SURFACE = /^(road|kerbs|markings|finish_line|weather_surface|racing_line|skid_marks|serrated_kerbs|terrain)$/;
const RAISED = 0.13; // higher than paint and kerb teeth
const CLEAR_TRACK = 5.0; // car and chase camera
const CLEAR_PIT = 2.2; // wheel-gun booms hang over the boxes

interface Deck { s: number; a: number[]; b: number[]; c: number[]; pit: boolean; lo: number }

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const verbose = process.argv.includes("-v");

async function main(): Promise<void> {
  await loadPropsNode(PROPS);
  let failed = 0;
  for (const spec of TRACK_PRESETS) {
    if (only.length && !only.includes(spec.id)) continue;
    const track = new Track(spec);
    const root = track.buildSceneObjects(new MaterialLibrary());
    root.updateMatrixWorld(true);
    const decks = drivable(track);
    const cell = 8;
    const grid = new Map<string, Deck[]>();
    for (const d of decks) {
      const xs = [d.a[0], d.b[0], d.c[0]], zs = [d.a[2], d.b[2], d.c[2]];
      for (let i = Math.floor(Math.min(...xs) / cell); i <= Math.floor(Math.max(...xs) / cell); i++)
        for (let j = Math.floor(Math.min(...zs) / cell); j <= Math.floor(Math.max(...zs) / cell); j++) {
          const k = `${i},${j}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k)!.push(d);
        }
    }
    const at = (x: number, z: number): Array<{ y: number; d: Deck }> => {
      const out: Array<{ y: number; d: Deck }> = [];
      for (const d of grid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
        const { a, b, c } = d;
        const den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(den) < 1e-9) continue;
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den;
        const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        out.push({ y: u * a[1] + v * b[1] + (1 - u - v) * c[1], d });
      }
      return out;
    };

    // Known real-layout pit overlaps (same exclusions as test-track-surface.ts):
    // - ouninpohja_finland: out-and-back folded rally stage crossing itself at 0% / 50%
    // - miami_autodrome: real T1/T3 loop runs parallel to the pit-lane side of the main straight
    const skipPitOverlap = spec.id === "ouninpohja_finland" || spec.id === "miami_autodrome";
    const isPitObj = (n: string): boolean => /^(pit_complex|pit_prop:|pit_inst_|pit_garage|start_gantry)/.test(n);

    // ---- 1. objects above the road -----------------------------------------
    const hits = new Map<string, { n: number; s: number; h: number }>();
    const report = (name: string, x: number, y: number, z: number): void => {
      if (skipPitOverlap && isPitObj(name)) return;
      for (const { y: ry, d } of at(x, z)) {
        if (skipPitOverlap && d.pit) continue;
        const h = y - ry;
        if (h < RAISED || h > (d.pit ? CLEAR_PIT : CLEAR_TRACK)) continue;
        const pct = Math.round((d.s / track.totalLen) * 1000) / 10;
        const key = `${name}${d.pit ? " (pit)" : ""} @${Math.round(pct)}%`;
        const e = hits.get(key);
        if (!e) hits.set(key, { n: 1, s: pct, h });
        else { e.n++; e.h = Math.max(e.h, h); }
        return;
      }
    };
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      let name = "";
      for (let o: THREE.Object3D | null = obj; o && o !== root; o = o.parent) {
        if (SURFACE.test(o.name)) return;
        if (o.name && !name) name = o.name; // the closest named ancestor says what it is
      }
      // hidden meshes (puddles before rain) are not obstacles
      if (!obj.visible) return;
      name ||= (obj.geometry as THREE.BufferGeometry).type;
      const pos = obj.geometry.getAttribute("position");
      const idx = obj.geometry.index;
      const count = idx ? idx.count : pos.count;
      const inst = obj instanceof THREE.InstancedMesh ? obj.count : 1;
      for (let k = 0; k < inst; k++) {
        const world = obj.matrixWorld.clone();
        if (obj instanceof THREE.InstancedMesh) { obj.getMatrixAt(k, m); world.multiply(m); }
        for (let t = 0; t < count; t += 3) {
          va.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(world);
          vb.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(world);
          vc.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(world);
          const size = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va));
          const steps = Math.min(48, Math.max(1, Math.ceil(size / 0.5)));
          for (let i = 0; i <= steps; i++)
            for (let j = 0; j <= steps - i; j++) {
              p.copy(va).multiplyScalar(1 - (i + j) / steps).addScaledVector(vb, i / steps).addScaledVector(vc, j / steps);
              report(name, p.x, p.y, p.z);
            }
        }
      }
    });

    // ---- 2. road sections that meet must meet at one height -----------------
    const joins = new Map<number, { dy: number; other: number }>();
    for (let i = 0; i < track.points.length; i++) {
      const pt = track.points[i];
      const half = track.halfWidth + track.kerbWidth - 0.2;
      for (let o = -half; o <= half; o += 1) {
        const x = pt.x + pt.nx * o, z = pt.z + pt.nz * o;
        for (const { y, d } of at(x, z)) {
          if (d.pit) continue;
          const gap = Math.abs(((d.s - pt.arcLen + track.totalLen * 1.5) % track.totalLen) - track.totalLen / 2);
          if (gap < 60) continue;
          const dy = y - (pt.y + track.bankLift(pt.progress, o));
          if (Math.abs(dy) > 0.06 && Math.abs(dy) < CLEAR_TRACK) {
            const key = Math.round((pt.arcLen / track.totalLen) * 100);
            const e = joins.get(key);
            if (!e || Math.abs(dy) > Math.abs(e.dy)) joins.set(key, { dy, other: Math.round((d.s / track.totalLen) * 100) });
          }
        }
      }
    }

    const bad = hits.size + joins.size;
    if (bad) failed++;
    console.log(`${bad ? "FAIL" : "PASS"}  ${spec.id}: ${hits.size} object spot(s) over the road, ${joins.size} broken join(s)`);
    const lines = [...hits].sort((a, b) => a[1].s - b[1].s).map(([k, e]) => `      ${k}  up to ${e.h.toFixed(2)} m`);
    lines.push(...[...joins].sort((a, b) => a[0] - b[0]).map(([k, e]) => `      join @${k}% vs ${e.other}%: ${e.dy.toFixed(2)} m`));
    for (const l of verbose ? lines : lines.slice(0, 14)) console.log(l);
    if (!verbose && lines.length > 14) console.log(`      ... ${lines.length - 14} more (-v)`);
  }
  if (failed) { console.error(`${failed} circuit(s) failed`); process.exit(1); }
  console.log("All circuits clear.");
}

/** The racing surface with kerbs, and the pit road, as triangles tagged with their lap distance. */
function drivable(track: Track): Deck[] {
  const out: Deck[] = [];
  const n = track.points.length;
  const add = (s: number, a: number[], b: number[], c: number[], pit: boolean): void => {
    out.push({ s, a, b, c, pit, lo: 0 });
  };
  const half = track.halfWidth + track.kerbWidth - 0.1;
  for (let i = 0; i < n; i++) {
    const p0 = track.points[i], p1 = track.points[(i + 1) % n];
    const q = (p: typeof p0, o: number, lift = 0.02): number[] => [p.x + p.nx * o, p.y + track.bankLift(p.progress, o) + lift, p.z + p.nz * o];
    const pit = (track as unknown as { pit: import("../src/game/PitLane").PitLane }).pit;
    // beside the pit complex there is no kerb on the pit (-n) side: the wall stands where it would be
    const inner = pit.inZone(p0.progress) ? -(track.halfWidth - 0.1) : -half;
    add(p0.arcLen, q(p0, inner), q(p0, half), q(p1, half), false);
    add(p0.arcLen, q(p0, inner), q(p1, half), q(p1, inner), false);
    if (!pit.inZone(p0.progress) || !pit.inZone(p1.progress)) continue;
    const e0 = pit.edges(p0.progress), e1 = pit.edges(p1.progress);
    const lane = (p: typeof p0, o: number): number[] => q(p, -(track.halfWidth + o), 0.026);
    const lo0 = Math.max(-0.8, e0.inner) + 0.05, lo1 = Math.max(-0.8, e1.inner) + 0.05; // the wall face itself is the edge
    const hi0 = Math.min(PIT_CFG.laneOuterO, Math.max(lo0, e0.outer)), hi1 = Math.min(PIT_CFG.laneOuterO, Math.max(lo1, e1.outer));
    add(p0.arcLen, lane(p0, lo0), lane(p0, hi0), lane(p1, hi1), true);
    add(p0.arcLen, lane(p0, lo0), lane(p1, hi1), lane(p1, lo1), true);
  }
  return out;
}

void main();
