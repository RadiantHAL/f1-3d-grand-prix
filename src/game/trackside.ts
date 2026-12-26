import * as THREE from "three";
import { MeshBuilder, type RibbonQuad } from "../engine3d";
import { CAR_CATALOG } from "./CarCatalog";
import { PIT_CFG } from "./PitLane";
import type { Track, TrackPoint } from "./Track";

/**
 * Trackside dressing: surface wear, kerb furniture, barriers, spectators, paddock
 * and marshalling. Everything repeated is instanced, one draw call per kind.
 */

interface Corner {
  /** metres along the lap */
  start: number;
  apex: number;
  end: number;
  /** +1 if the road turns toward the +n side */
  inside: -1 | 1;
  /** total heading change in radians */
  angle: number;
}

interface Item {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  color?: number;
}

/** Deterministic noise so a circuit looks the same every time it loads. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function findCorners(track: Track): Corner[] {
  const L = track.totalLen;
  const step = 5;
  const count = Math.floor(L / step);
  const heading: number[] = [];
  for (let i = 0; i < count; i++) {
    const p = track.pointAtProgress((i * step) / L);
    heading.push(Math.atan2(p.tz, p.tx));
  }
  const turn = heading.map((h, i) => {
    let d = heading[(i + 1) % count] - h;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return d;
  });
  const corners: Corner[] = [];
  let i = 0;
  while (i < count) {
    // ~110 m radius or tighter counts as cornering
    if (Math.abs(turn[i]) < step / 110) {
      i++;
      continue;
    }
    const sign = Math.sign(turn[i]);
    let j = i;
    let angle = 0;
    let apex = i;
    while (j < count && Math.sign(turn[j]) === sign && Math.abs(turn[j]) >= step / 180) {
      angle += turn[j];
      if (Math.abs(turn[j]) > Math.abs(turn[apex])) apex = j;
      j++;
    }
    if (Math.abs(angle) > 0.45) {
      corners.push({
        start: i * step,
        apex: apex * step,
        end: j * step,
        inside: sign > 0 ? 1 : -1,
        angle: Math.abs(angle),
      });
    }
    i = Math.max(j, i + 1);
  }
  return corners;
}

/** Lateral offset of the racing line by lap metres: out wide, clipping each apex, out wide again. */
export function racingLineFor(track: Track, corners = findCorners(track)): (metres: number) => number {
  const L = track.totalLen;
  const hw = track.halfWidth;
  const keys: [number, number][] = [];
  for (const c of corners) {
    const swing = Math.min(1, c.angle / 1.2) * (hw - 3.5);
    keys.push([c.start - 25, -c.inside * swing], [c.apex, c.inside * swing], [c.end + 25, -c.inside * swing]);
  }
  keys.sort((a, b) => a[0] - b[0]);
  return (m: number): number => {
    if (!keys.length) return 0;
    let prev = keys[keys.length - 1];
    let prevM = prev[0] - L;
    for (const key of keys) {
      if (key[0] >= m) {
        const t = (m - prevM) / Math.max(key[0] - prevM, 1);
        return prev[1] + (key[1] - prev[1]) * (0.5 - 0.5 * Math.cos(Math.PI * t));
      }
      prev = key;
      prevM = key[0];
    }
    return prev[1];
  };
}

export function buildTrackside(track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = "trackside";
  const spec = track.spec;
  const L = track.totalLen;
  const hw = track.halfWidth;
  const kerb = hw + track.kerbWidth;
  const wall = track.barrierDist;
  const street = spec.streetCircuit === true;
  const night = spec.scenery === "night_city";
  const rand = rng(spec.id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const corners = findCorners(track);

  // ---- placement -----------------------------------------------------------
  const cell = 32;
  const grid = new Map<string, TrackPoint[]>();
  for (const p of track.points) {
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    let list = grid.get(key);
    if (!list) grid.set(key, (list = []));
    list.push(p);
  }
  /** No part of the lap (nor the pit complex) within `r` metres. */
  const clear = (x: number, z: number, r: number): boolean => {
    const reach = Math.ceil((r + hw + 40) / cell);
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        for (const p of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d2 < r * r) return false;
          if (track.pit.inZone(p.progress)) {
            const lateral = (x - p.x) * p.nx + (z - p.z) * p.nz;
            const pitReach = hw + PIT_CFG.garageCenterO + 7;
            if (lateral < 0 && d2 < pitReach * pitReach) return false;
          }
        }
      }
    }
    return true;
  };

  const at = (metres: number) => track.pointAtProgress((((metres / L) % 1) + 1) % 1);
  /** A spot `offset` metres to `side` of the centre line. */
  const spot = (metres: number, side: number, offset: number): Item & { p: TrackPoint } => {
    const p = at(metres);
    const x = p.x + p.nx * offset * side;
    const z = p.z + p.nz * offset * side;
    return {
      p,
      x,
      // past the level apron, stand on the terrain instead of hanging at road height
      y: offset > wall + 4.8 ? Math.min(p.y, track.groundAt(x, z)) : p.y,
      z,
      yaw: Math.atan2(-p.tz, p.tx),
    };
  };
  const pitSide = (metres: number, side: number): boolean => side < 0 && track.pit.inZone(at(metres).progress);

  const dummy = new THREE.Object3D();
  const instanced = (
    name: string,
    geometry: THREE.BufferGeometry,
    items: Item[],
    color = 0xffffff,
    glow = false
  ): void => {
    if (!items.length) return;
    const material = glow
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1 });
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const tint = new THREE.Color();
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw ?? 0, 0);
      dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (it.color !== undefined) mesh.setColorAt(i, tint.setHex(it.color));
    });
    mesh.computeBoundingSphere();
    mesh.name = name;
    group.add(mesh);
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);

  // ---- surface wear: rubbered line and braking marks -----------------------
  const wear = (name: string, quads: RibbonQuad[], opacity: number): void => {
    if (!quads.length) return;
    const mesh = MeshBuilder.createRibbonMesh(quads, 0.9);
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.transparent = true;
    material.opacity = opacity;
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    mesh.name = name;
    group.add(mesh);
  };
  /** Strip between lateral offsets `a(m)` and `b(m)` from `from` to `to` metres. */
  const strip = (out: RibbonQuad[], from: number, to: number, a: (m: number) => number, b: (m: number) => number,
    y: number, color: number): void => {
    for (let m = from; m < to; m += 4) {
      const p0 = at(m);
      const m1 = Math.min(m + 4, to);
      const p1 = at(m1);
      const v = (p: TrackPoint, o: number): [number, number, number] => [p.x + p.nx * o, p.y + y, p.z + p.nz * o];
      out.push({ p0Left: v(p0, a(m)), p0Right: v(p0, b(m)), p1Right: v(p1, b(m1)), p1Left: v(p1, a(m1)), color });
    }
  };

  const lineAt = racingLineFor(track, corners);
  const rubber: RibbonQuad[] = [];
  strip(rubber, 0, L, (m) => lineAt(m) - 2.2, (m) => lineAt(m) + 2.2, 0.026, 0x0b0d10);
  wear("racing_line", rubber, 0.28);

  const skids: RibbonQuad[] = [];
  for (const c of corners) {
    if (c.angle < 0.9) continue;
    for (let k = 0; k < 4; k++) {
      const from = c.start - 40 - rand() * 55;
      const lat = lineAt(c.start) + (rand() - 0.5) * 3.5;
      for (const wheel of [-0.9, 0.9]) {
        strip(skids, from, from + 22 + rand() * 25, () => lat + wheel - 0.17, () => lat + wheel + 0.17, 0.03, 0x050506);
      }
    }
  }
  wear("skid_marks", skids, 0.45);

  // ---- kerb furniture ------------------------------------------------------
  const sausages: Item[] = [];
  const teeth: Item[] = [];
  const bollards: Item[] = [];
  for (const c of corners) {
    if (c.angle < 0.8) continue;
    for (let m = c.apex - 7; m <= c.apex + 7; m += 2.4) {
      const s = spot(m, c.inside, kerb + 0.35);
      if (!pitSide(m, c.inside) && clear(s.x, s.z, kerb - 0.1)) sausages.push({ ...s, y: s.y + 0.08 });
    }
    // Serrated exit kerb on the outside
    for (let m = c.end; m <= c.end + 24; m += 1.6) {
      const s = spot(m, -c.inside, kerb - 0.45);
      if (!pitSide(m, -c.inside) && clear(s.x, s.z, kerb - 0.6)) teeth.push({ ...s, y: s.y + 0.05 });
    }
    if (c.angle > 1.5) {
      for (const m of [c.apex - 14, c.apex + 14]) {
        const s = spot(m, c.inside, kerb + 1.2);
        if (!pitSide(m, c.inside) && clear(s.x, s.z, kerb + 0.5)) bollards.push({ ...s, y: s.y + 0.45 });
      }
    }
  }
  const sausage = new THREE.CylinderGeometry(0.22, 0.22, 2.0, 8);
  sausage.rotateZ(Math.PI / 2);
  instanced("sausage_kerbs", sausage, sausages, 0xfacc15);
  instanced("serrated_kerbs", box(0.7, 0.09, 0.9), teeth, spec.kerbColorA);
  instanced("bollards", new THREE.CylinderGeometry(0.16, 0.2, 0.9, 8), bollards, 0xf97316);

  // ---- barriers: TecPro in the big stops, Armco rails on the straights -----
  const tecpro: Item[] = [];
  for (const c of corners) {
    if (c.angle < 1.4) continue;
    let i = 0;
    for (let m = c.apex - 12; m <= c.end + 10; m += 2.1, i++) {
      const s = spot(m, -c.inside, wall - 0.75);
      if (!pitSide(m, -c.inside) && clear(s.x, s.z, wall - 2)) {
        tecpro.push({ ...s, y: s.y + 0.6, color: i % 2 ? 0xdc2626 : 0x1d4ed8 });
      }
    }
  }
  instanced("tecpro", box(2.0, 1.2, 0.9), tecpro);

  const armco: Item[] = [];
  for (let m = 0; m < L; m += 4) {
    for (const side of [-1, 1]) {
      const s = spot(m, side, wall + 1.05);
      if (pitSide(m, side) || !clear(s.x, s.z, wall - 0.5)) continue;
      for (const h of [1.65, 2.05]) armco.push({ ...s, y: s.y + h });
    }
  }
  instanced("armco", box(4.1, 0.2, 0.1), armco, 0xb6c2cf);

  // ---- marshal posts, flags, safety vehicles -------------------------------
  const huts: Item[] = [];
  const marshals: Item[] = [];
  const panels: Item[] = [];
  const poles: Item[] = [];
  const flags: Item[] = [];
  const cranes: Item[] = [];
  const booms: Item[] = [];
  const vans: Item[] = [];
  const stripes: Item[] = [];
  const off = street ? 2.2 : 3.2;
  for (let m = 90, post = 0; m < L - 40; m += 330, post++) {
    const side = post % 2 ? 1 : -1;
    const s = spot(m, side, wall + off);
    if (pitSide(m, side) || !clear(s.x, s.z, wall + 1.5)) continue;
    huts.push({ ...s, y: s.y + 1.1 });
    marshals.push({ ...spot(m + 2.6, side, wall + off - 0.8), y: s.y + 0.85 });
    panels.push({ ...spot(m - 2.4, side, wall + off - 1.0), y: s.y + 2.3 });
    poles.push({ ...spot(m - 2.4, side, wall + off - 1.0), y: s.y + 1.2, sy: 0.5 });
  }
  const flagColors = [0xdc2626, 0xf8fafc, 0x16a34a, 0xfacc15, 0x2563eb];
  for (let m = -120, i = 0; m <= 160; m += 14, i++) {
    const s = spot(m, 1, wall + 3.5);
    // none in front of the start gantry's outer pillar
    if (Math.abs(m - 6) < 9 || !clear(s.x, s.z, wall + 2)) continue;
    poles.push({ ...s, y: s.y + 3.5, sy: 1.45 });
    flags.push({ ...spot(m + 1.2, 1, wall + 3.5), y: s.y + 6.2, color: flagColors[i % flagColors.length] });
  }
  corners.filter((c) => c.angle > 1.2).forEach((c, i) => {
    const m = c.end + 30;
    const s = spot(m, -c.inside, wall + 4.5);
    if (pitSide(m, -c.inside) || !clear(s.x, s.z, wall + 3)) return;
    if (i % 2 === 0) {
      cranes.push({ ...s, y: s.y + 1.0, color: 0xf59e0b });
      booms.push({ ...s, y: s.y + 4.2 });
    } else {
      // medical car / safety van
      vans.push({ ...s, y: s.y + 0.9, color: i % 4 === 1 ? 0xf8fafc : 0xfacc15 });
      stripes.push({ ...s, y: s.y + 1.75 });
    }
  });
  instanced("marshal_posts", box(2.2, 2.2, 1.6), huts, 0xf97316);
  instanced("marshals", new THREE.CapsuleGeometry(0.28, 1.0, 3, 8), marshals, 0xff6a00);
  instanced("flag_panels", box(0.25, 0.9, 1.3), panels, 0x22c55e, true);
  instanced("poles", new THREE.CylinderGeometry(0.09, 0.12, 4.8, 6), poles, 0x94a3b8);
  instanced("flags", box(2.3, 1.3, 0.06), flags);
  instanced("cranes", box(4.6, 2.0, 2.4), cranes);
  instanced("crane_booms", box(0.45, 4.6, 0.45), booms, 0xfbbf24);
  instanced("safety_vehicles", box(4.6, 1.5, 2.1), vans);
  instanced("light_bars", box(1.4, 0.2, 1.6), stripes, 0x38bdf8, true);

  // ---- grandstands with crowds ---------------------------------------------
  const tiers: Item[] = [];
  const roofs: Item[] = [];
  const roofPosts: Item[] = [];
  const crowd: Item[] = [];
  const shirts = [0xdc2626, 0xf8fafc, 0x2563eb, 0xfacc15, 0x16a34a, 0xf97316, 0x1e293b, 0x22d3ee];
  const standAt = (metres: number, side: number): void => {
    const gap = wall + (street ? 3.5 : 9);
    const centre = spot(metres, side, gap + 4.5);
    const half = 15;
    for (const along of [-half, 0, half]) {
      const probe = spot(metres + along, side, gap + 4.5);
      if (pitSide(metres + along, side) || !clear(probe.x, probe.z, gap - 1)) return;
    }
    if (!track.footprintClear(centre.x, centre.z, centre.yaw ?? 0, half + 1, 6, centre.y, 9.4)) return;
    if (tiers.some((t) => Math.hypot(t.x - centre.x, t.z - centre.z) < 34)) return;
    const p = centre.p;
    const base = centre.y;
    // tiers and posts reach down to the lowest ground under the stand; no stand over a big drop
    const [fx, fz] = [centre.x + p.nx * 1 * side, centre.z + p.nz * 1 * side];
    const foot = Math.min(base, track.footingAt(fx, fz, centre.yaw ?? 0, half + 1, 6));
    if (base - foot > 5) return;
    const out = (o: number): [number, number] => [centre.x + p.nx * o * side, centre.z + p.nz * o * side];
    for (let row = 0; row < 5; row++) {
      const [x, z] = out(-4 + row * 2);
      tiers.push({ x, z, y: (base + row + 1 + foot) / 2, yaw: centre.yaw, sy: base + row + 1 - foot });
      for (let k = 0; k < 34; k++) {
        if (rand() < 0.18) continue;
        const a = -half + 0.6 + k * 0.87;
        crowd.push({
          x: x + p.tx * a,
          z: z + p.tz * a,
          y: base + (row + 1) + 0.45,
          color: spec.crowdColor !== undefined && rand() < 0.65 ? spec.crowdColor : shirts[Math.floor(rand() * shirts.length)],
        });
      }
    }
    const [rx, rz] = out(1);
    roofs.push({ x: rx, z: rz, y: base + 9.2, yaw: centre.yaw, color: spec.kerbColorA });
    for (const a of [-half, -half / 3, half / 3, half]) {
      const [x, z] = out(5.2);
      roofPosts.push({ x: x + p.tx * a, z: z + p.tz * a, y: (base + 9.2 + foot) / 2, sy: (base + 9.2 - foot) / 9.2 });
    }
  };
  standAt(-70, 1);
  standAt(30, 1);
  standAt(130, 1);
  for (const c of corners.filter((k) => k.angle > 1.0)) standAt(c.apex, -c.inside);
  instanced("grandstand_tiers", box(31, 1, 2), tiers, 0x64748b);
  instanced("grandstand_roofs", box(32, 0.35, 11), roofs);
  instanced("grandstand_posts", box(0.3, 9.2, 0.3), roofPosts, 0xcbd5e1);
  instanced("crowd", box(0.55, 0.9, 0.5), crowd);

  // ---- paddock behind the garages, podium, media tower, screens ------------
  const trucks: Item[] = [];
  const cabs: Item[] = [];
  const hospitality: Item[] = [];
  const glass: Item[] = [];
  const paddockO = hw + PIT_CFG.garageCenterO;
  const behind = (metres: number, depth: number): Item & { p: TrackPoint } => spot(metres, -1, paddockO + depth);
  /** Paddock spots must not reach another part of the lap. */
  const room = (s: Item): boolean =>
    track.points.every((q, i) => i % 3 !== 0 || track.pit.inZone(q.progress) || (s.x - q.x) ** 2 + (s.z - q.z) ** 2 > (wall + 4) ** 2);
  CAR_CATALOG.forEach((team, i) => {
    const m = (i - (PIT_CFG.totalBays - 1) / 2) * PIT_CFG.bayPitch;
    const t = behind(m, 17);
    if (room(t)) {
      trucks.push({ ...t, y: t.y + 1.9, color: team.primaryHex });
      cabs.push({ ...behind(m, 17), y: t.y + 3.6 });
    }
    const h = behind(m, 30);
    if (i % 2 === 0 && room(h)) {
      hospitality.push({ ...h, y: h.y + 4.5 });
      for (const storey of [1.8, 4.6, 7.4]) glass.push({ ...behind(m, 25.8), y: h.y + storey });
    }
  });
  instanced("team_trucks", box(5.5, 3.6, 12), trucks);
  instanced("truck_roofs", box(5.6, 0.2, 12.1), cabs, 0xe2e8f0);
  instanced("hospitality", box(22, 9, 8), hospitality, 0xe8edf4);
  instanced("glass", box(21.4, 1.7, 0.25), glass, 0x1e6f9f);

  const towerAt = behind((PIT_CFG.totalBays / 2) * PIT_CFG.bayPitch + 22, 6);
  if (room(towerAt)) {
    instanced("media_tower", box(9, 24, 9), [{ ...towerAt, y: towerAt.y + 12 }], 0xdbe2ea);
    instanced("media_tower_glass", box(10.5, 3.4, 10.5), [{ ...towerAt, y: towerAt.y + 22 }], 0x1e6f9f);
  }
  const podiumAt = behind(-(PIT_CFG.totalBays / 2) * PIT_CFG.bayPitch - 14, 2);
  if (room(podiumAt)) {
    const steps = ([[0, 2.6, 0xfacc15], [-3.2, 1.9, 0xcbd5e1], [3.2, 1.4, 0xb45309]] as const).map(([dx, h, color]) => ({
      x: podiumAt.x + podiumAt.p.tx * dx,
      z: podiumAt.z + podiumAt.p.tz * dx,
      y: podiumAt.y + h / 2,
      yaw: podiumAt.yaw,
      sy: h,
      color,
    }));
    instanced("podium", box(3, 1, 3), steps);
  }

  const screens: Item[] = [];
  const frames: Item[] = [];
  for (const c of corners.filter((k) => k.angle > 1.6).slice(0, 5)) {
    const s = spot(c.start - 20, -c.inside, wall + 7);
    if (pitSide(c.start - 20, -c.inside) || !clear(s.x, s.z, wall + 5)) continue;
    screens.push({ ...s, y: s.y + 7 });
    frames.push({ ...s, y: s.y + 2.5 });
  }
  instanced("screens", box(10, 5.2, 0.5), screens, 0x38bdf8, true);
  instanced("screen_stands", box(1.2, 5, 1.2), frames, 0x334155);

  // sector timing boards and the weather station by the pit exit
  const timing: Item[] = [];
  for (const frac of [1 / 3, 2 / 3]) {
    const s = spot(L * frac, 1, wall + 1.6);
    if (clear(s.x, s.z, wall)) timing.push({ ...s, y: s.y + 3.4, color: frac < 0.5 ? 0xfacc15 : 0x38bdf8 });
  }
  instanced("sector_boards", box(3.4, 1.8, 0.35), timing);
  const weather = spot(track.pit.exitEnd * L + 25, -1, wall + 4);
  if (clear(weather.x, weather.z, wall + 2)) {
    instanced("weather_mast", new THREE.CylinderGeometry(0.1, 0.14, 7, 6), [{ ...weather, y: weather.y + 3.5 }], 0xe2e8f0);
    instanced("weather_sensors", box(1.8, 0.35, 0.35), [{ ...weather, y: weather.y + 6.8 }], 0xdc2626);
  }

  // ---- planting and rocks, matched to the setting --------------------------
  if (!street) {
    const bushes: Item[] = [];
    const rocks: Item[] = [];
    const sandy = spec.scenery === "desert_twilight";
    for (let m = 0; m < L; m += 17) {
      for (const side of [-1, 1]) {
        const s = spot(m, side, wall + 6 + rand() * 9);
        if (!clear(s.x, s.z, wall + 4)) continue;
        const scale = 0.6 + rand() * 0.9;
        const y = track.groundAt(s.x, s.z);
        if (rand() < (sandy ? 0.6 : 0.16)) rocks.push({ ...s, y: y + 0.3 * scale, yaw: rand() * 6, sx: scale, sy: scale * 0.6, sz: scale });
        else bushes.push({ ...s, y: y + 0.6 * scale, sx: scale, sy: scale * 0.8, sz: scale });
      }
    }
    instanced("bushes", new THREE.IcosahedronGeometry(1.1, 0), bushes, sandy ? 0x6b7030 : 0x2f6b35);
    instanced("rocks", new THREE.DodecahedronGeometry(1.0, 0), rocks, sandy ? 0x9a7b56 : 0x7c8088);
  }

  // ---- floodlights and skyline for the night race --------------------------
  if (night) {
    const masts: Item[] = [];
    const heads: Item[] = [];
    for (let m = 0, i = 0; m < L; m += 38, i++) {
      const side = i % 2 ? 1 : -1;
      const s = spot(m, side, wall + 2);
      if (pitSide(m, side) || !clear(s.x, s.z, wall + 0.8)) continue;
      masts.push({ ...s, y: s.y + 6 });
      heads.push({ ...spot(m, side, wall + 1.3), y: s.y + 12 });
    }
    instanced("light_masts", new THREE.CylinderGeometry(0.16, 0.24, 12, 6), masts, 0x64748b);
    instanced("light_heads", box(2.4, 0.45, 0.9), heads, 0xfff7d6, true);

    const towers: Item[] = [];
    const windows: Item[] = [];
    for (let x = track.minX - 240; x <= track.maxX + 240; x += 62) {
      for (let z = track.minZ - 240; z <= track.maxZ + 240; z += 62) {
        const px = x + (rand() - 0.5) * 26;
        const pz = z + (rand() - 0.5) * 26;
        if (rand() < 0.55 || !clear(px, pz, wall + 42)) continue;
        const h = 24 + rand() * rand() * 110;
        const w = 14 + rand() * 16;
        const y = track.getTerrainHeight(px, pz);
        towers.push({ x: px, z: pz, y: y + h / 2, sx: w, sy: h, sz: w });
        const lit = [0xfde68a, 0x7dd3fc, 0xf8fafc][Math.floor(rand() * 3)];
        for (let level = 6; level < h - 3; level += 7) {
          windows.push({ x: px, z: pz, y: y + level, sx: w + 0.3, sz: w + 0.3, color: lit });
        }
      }
    }
    instanced("skyline", box(1, 1, 1), towers, 0x141d33);
    instanced("skyline_windows", box(1, 1.1, 1), windows, 0xffffff, true);
  }

  return group;
}
