import * as THREE from "three";
import { MaterialLibrary, MeshBuilder } from "../engine3d";
import { buildBlenderCarRig, getF1RegYear } from "./BlenderAssets";
import { f1LiveryTexture, getF1PaintFinish } from "./F1Livery";
import { gtLiveryTexture } from "./GtLivery";
import { hyperLiveryTexture } from "./HyperLivery";
import { HYPER_TEAMS } from "./HyperRoster";
import { isGtRoster } from "./GtRoster";
import { addContactShadow } from "./ContactShadow";
import { type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";

import type { TyreCorner } from "./DamageSystem";

export interface TireStateMeshes {
  intact?: THREE.Object3D;
  deflated?: THREE.Object3D;
  shredded?: THREE.Object3D;
}

export interface CarDamagePivots {
  frontAero?: THREE.Object3D;
  rearAero?: THREE.Object3D;
  lightPod?: THREE.Object3D;
  mudflaps?: THREE.Object3D;
  windshieldCrack?: THREE.Object3D;
  headlightMats?: THREE.MeshBasicMaterial[];
  // Modular 2025/2026 F1 damage & active-aero nodes
  frontWingMain?: THREE.Object3D;
  frontWingFlapL?: THREE.Object3D;
  frontWingFlapR?: THREE.Object3D;
  frontWingEndplateL?: THREE.Object3D;
  frontWingEndplateR?: THREE.Object3D;
  frontWingFractureL?: THREE.Object3D;
  frontWingFractureR?: THREE.Object3D;
  rearWingAssembly?: THREE.Object3D;
  rearWingEndplateL?: THREE.Object3D;
  rearWingEndplateR?: THREE.Object3D;
  sidepodDamageL?: THREE.Object3D;
  sidepodDamageR?: THREE.Object3D;
  floorDamageL?: THREE.Object3D;
  floorDamageR?: THREE.Object3D;
  activeFrontFlapL?: THREE.Object3D;
  activeFrontFlapR?: THREE.Object3D;
  suspPivots?: Partial<Record<TyreCorner, THREE.Object3D>>;
  suspBaseY?: Partial<Record<TyreCorner, number>>;
  tireStates?: Partial<Record<TyreCorner, TireStateMeshes>>;
  tCamMat?: THREE.MeshStandardMaterial;
}

export interface F1CarRig {
  drsOpenAngle?: number; // flap rotation when open; differs between code-built and GLB rigs
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheels: THREE.Group[];
  drsFlap: THREE.Group;
  flame: THREE.Mesh;
  tireRingMat: THREE.MeshStandardMaterial;
  brakeGlowMat?: THREE.MeshStandardMaterial;
  rainLightMat?: THREE.MeshStandardMaterial;
  steeringWheel?: THREE.Object3D;
  driverHelmet?: THREE.Object3D;
  tailLightMats?: THREE.MeshStandardMaterial[];
  damagePivots?: CarDamagePivots;
}

let crackedWindshieldMat: THREE.MeshBasicMaterial | null = null;
function getCrackedWindshieldMaterial(): THREE.MeshBasicMaterial {
  if (crackedWindshieldMat) return crackedWindshieldMat;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 128);
  ctx.strokeStyle = "rgba(226, 232, 240, 0.85)";
  ctx.lineWidth = 2;
  const cx = 148;
  const cy = 62;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.18;
    const len = 36 + (i % 3) * 28;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len * 0.55, cy + Math.sin(a) * len * 0.45 + 6);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.72);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0.3, Math.PI * 1.65);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  crackedWindshieldMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return crackedWindshieldMat;
}

const decalMatCache = new Map<string, THREE.MeshBasicMaterial>();

export function getNumberDecalMaterial(spec: CarTeamSpec): THREE.MeshBasicMaterial {
  const gt = isGtRoster();
  const key = `${gt}_${spec.carNumber}_${spec.primaryHex}_${spec.accentHex}`;
  let mat = decalMatCache.get(key);
  if (mat) return mat;

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = gt ? "#ffffff" : `#${spec.primaryHex.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = `#${spec.accentHex.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 102, 128, 16);

  ctx.fillStyle = gt ? "#0b0e14" : "#ffffff";
  ctx.strokeStyle = gt ? "#ffffff" : "#0b0e14";
  ctx.lineWidth = 6;
  ctx.font = "900 72px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = String(spec.carNumber);
  ctx.strokeText(label, 64, 56);
  ctx.fillText(label, 64, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  mat = new THREE.MeshBasicMaterial({ map: tex });
  decalMatCache.set(key, mat);
  return mat;
}

function proceduralWheelDamagePivots(
  frontLeftSteer: THREE.Group,
  frontRightSteer: THREE.Group,
  flWheel: THREE.Group,
  frWheel: THREE.Group,
  rlWheel: THREE.Group,
  rrWheel: THREE.Group
) {
  return {
    suspPivots: { FL: frontLeftSteer, FR: frontRightSteer, RL: rlWheel, RR: rrWheel },
    suspBaseY: {
      FL: frontLeftSteer.position.y,
      FR: frontRightSteer.position.y,
      RL: rlWheel.position.y,
      RR: rrWheel.position.y,
    },
    tireStates: {
      FL: flWheel.userData.tireStates as TireStateMeshes | undefined,
      FR: frWheel.userData.tireStates as TireStateMeshes | undefined,
      RL: rlWheel.userData.tireStates as TireStateMeshes | undefined,
      RR: rrWheel.userData.tireStates as TireStateMeshes | undefined,
    },
  };
}

function makeWingEndplateShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.42, 0);
  s.lineTo(0.42, 0);
  s.quadraticCurveTo(0.48, 0.32, 0.2, 0.44);
  s.lineTo(-0.34, 0.42);
  s.quadraticCurveTo(-0.46, 0.2, -0.42, 0);
  return s;
}

function makeSharkFinShape(longSpine: boolean): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(longSpine ? -1.68 : -1.35, 0);
  s.lineTo(longSpine ? -1.72 : -1.45, longSpine ? 0.36 : 0.32);
  s.quadraticCurveTo(-0.65, 0.44, 0, 0.46);
  s.closePath();
  return s;
}

function buildWheelAssembly(
  spec: CarTeamSpec,
  isFront: boolean,
  isLeft: boolean,
  rimAccentMat: THREE.MeshStandardMaterial,
  mats: MaterialLibrary,
  radiusOverride?: number,
  widthOverride?: number,
  isGtWheel = false,
  openRim2026 = false
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const radius = radiusOverride ?? (isFront ? 0.36 : 0.36);
  const width = widthOverride ?? (isFront ? 0.305 : 0.405);

  const rubberMat = mats.standard(0x15161a, 0.88, 0.05);
  const coverMat = mats.standard(0x1c1f26, 0.42, 0.36);
  const teamAccentMat = mats.standard(spec.accentHex, 0.3, 0.4);
  const silverMat = mats.standard(0xdbe2ec, 0.25, 0.78);

  const intactTire = new THREE.Group();
  intactTire.name = "Tire_Intact";
  intactTire.add(
    MeshBuilder.createCylinder(
      radius,
      radius,
      width,
      24,
      rubberMat,
      [0, 0, 0],
      Math.PI / 2
    )
  );
  wheelGroup.add(intactTire);

  // Visible deflated & shredded puncture carcasses (never vanish on puncture!)
  const rimR_dmg = radius * 0.63;
  const deflatedTire = new THREE.Group();
  deflatedTire.name = "Tire_Deflated";
  const deflatedRubber = MeshBuilder.createCylinder(radius * 0.87, radius * 0.84, width * 1.06, 18, mats.standard(0x111216, 0.96, 0.05), [0, 0, 0], Math.PI / 2, false);
  deflatedRubber.scale.set(1.06, 0.82, 1);
  const deflatedRim = MeshBuilder.createCylinder(rimR_dmg, rimR_dmg, width * 1.02, 16, mats.standard(0x475569, 0.42, 0.85), [0, 0, 0], Math.PI / 2, false);
  deflatedTire.add(deflatedRubber, deflatedRim);
  deflatedTire.visible = false;

  const shreddedTire = new THREE.Group();
  shreddedTire.name = "Tire_Shredded";
  const shredCarcass = MeshBuilder.createCylinder(radius * 0.72, radius * 0.69, width * 0.78, 14, mats.standard(0x0c0d10, 0.98, 0.04), [0, 0, 0], Math.PI / 2, false);
  shredCarcass.scale.set(1.08, 0.76, 1);
  const exposedRim = MeshBuilder.createCylinder(rimR_dmg * 1.03, rimR_dmg * 1.03, width * 0.98, 16, mats.standard(0x94a3b8, 0.35, 0.9), [0, 0, 0], Math.PI / 2, false);
  const redDamageBand = MeshBuilder.createTorus(rimR_dmg * 1.04, 0.015, 6, 18, Math.PI * 2, new THREE.MeshBasicMaterial({ color: 0xef4444 }), [0, 0, (isLeft ? -1 : 1) * (width * 0.49)], [0, 0, 0], false);
  shreddedTire.add(shredCarcass, exposedRim, redDamageBand);
  shreddedTire.visible = false;

  wheelGroup.add(deflatedTire, shreddedTire);
  wheelGroup.userData.tireStates = { intact: intactTire, deflated: deflatedTire, shredded: shreddedTire };

  const sideSign = isLeft ? -1 : 1;
  const coverZ = sideSign * (width * 0.5 + 0.005);
  const rimR = radius * (isGtWheel ? 0.68 : 0.64);

  if (isGtWheel) {
    // Modern 18-inch GT3 multi-spoke forged wheel + visible brake disc/caliper
    const discMat = mats.standard(0x3a3d45, 0.4, 0.75);
    const caliperMat = mats.standard(spec.accentHex, 0.28, 0.45);
    wheelGroup.add(
      MeshBuilder.createCylinder(radius * 0.52, radius * 0.52, 0.03, 18, discMat, [0, 0, sideSign * (width * 0.22)], Math.PI / 2, false),
      MeshBuilder.createBox(0.11, 0.19, 0.06, caliperMat, [radius * 0.34, 0.06, sideSign * (width * 0.28)], false),
      MeshBuilder.createTorus(rimR, 0.022, 8, 24, Math.PI * 2, silverMat, [0, 0, coverZ], [0, 0, 0], false),
      MeshBuilder.createCylinder(0.065, 0.065, 0.03, 10, mats.standard(0xd4af37, 0.25, 0.8), [0, 0, coverZ + sideSign * 0.012], Math.PI / 2, false)
    );
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const sp = MeshBuilder.createBox(rimR * 1.92, 0.036, 0.02, silverMat, [0, 0, coverZ + sideSign * 0.005], false);
      sp.rotation.z = ang;
      wheelGroup.add(sp);
    }
    return wheelGroup;
  }

  // 2026 FIA stepped concentric aero wheel-cover rings vs 2025 closed aero wheel cover + 3-arc Pirelli markings
  if (openRim2026) {
    wheelGroup.add(
      MeshBuilder.createCylinder(rimR * 0.92, rimR * 0.92, 0.03, 20, mats.standard(0x2d3139, 0.42, 0.72), [0, 0, sideSign * (width * 0.2)], Math.PI / 2, false),
      MeshBuilder.createCylinder(rimR * 0.72, rimR * 0.72, 0.016, 18, coverMat, [0, 0, coverZ], Math.PI / 2, false),
      MeshBuilder.createCylinder(rimR * 0.44, rimR * 0.44, 0.022, 16, coverMat, [0, 0, coverZ + sideSign * 0.008], Math.PI / 2, false),
      MeshBuilder.createCylinder(0.052, 0.052, 0.028, 8, mats.standard(0xfacc15, 0.25, 0.72), [0, 0, coverZ + sideSign * 0.018], Math.PI / 2, false)
    );
    // 3 crisp Pirelli-style circumferential compound arcs with dark-rubber gaps
    const arcLen = (Math.PI * 2) / 3 - 0.30;
    for (let a = 0; a < 3; a++) {
      const arc = MeshBuilder.createTorus(radius * 0.76, 0.016, 6, 16, arcLen, rimAccentMat, [0, 0, coverZ + sideSign * 0.006], [0, 0, a * ((Math.PI * 2) / 3)], false);
      wheelGroup.add(arc);
    }
    for (let s = 0; s < 5; s++) {
      const sp = MeshBuilder.createBox(rimR * 1.88, 0.03, 0.018, silverMat, [0, 0, coverZ + sideSign * 0.004], false);
      sp.rotation.z = (s / 5) * Math.PI * 2;
      wheelGroup.add(sp);
    }
    return wheelGroup;
  }

  // 2025 FIA 18-inch F1 wheel with smooth flush dished aero wheel cover + 3-arc compound sidewall markings
  const grooveMat = mats.standard(0x0b0d11, 0.6, 0.2);
  wheelGroup.add(
    MeshBuilder.createCylinder(
      rimR,
      rimR * 0.96,
      0.018,
      20,
      coverMat,
      [0, 0, coverZ],
      Math.PI / 2,
      false
    ),
    MeshBuilder.createTorus(
      rimR * 0.94,
      0.010,
      6,
      22,
      Math.PI * 2,
      grooveMat,
      [0, 0, coverZ + sideSign * 0.005],
      [0, 0, 0],
      false
    ),
    MeshBuilder.createCylinder(
      isLeft ? rimR * 0.88 : rimR * 0.42,
      isLeft ? rimR * 0.42 : rimR * 0.88,
      0.018,
      20,
      coverMat,
      [0, 0, coverZ + sideSign * 0.010],
      Math.PI / 2,
      false
    )
  );
  const arcLen25 = (Math.PI * 2) / 3 - 0.30;
  for (let a = 0; a < 3; a++) {
    wheelGroup.add(
      MeshBuilder.createTorus(
        radius * 0.74,
        0.018,
        6,
        16,
        arcLen25,
        rimAccentMat,
        [0, 0, coverZ + sideSign * 0.008],
        [0, 0, a * ((Math.PI * 2) / 3)],
        false
      )
    );
  }

  // Team-specific aero wheel-cover detail
  if (spec.id === "papaya") {
    for (let k = 0; k < 2; k++) {
      const spoke = MeshBuilder.createBox(
        radius * 1.16,
        0.04,
        0.014,
        k === 0 ? mats.standard(spec.primaryHex, 0.3, 0.3) : teamAccentMat,
        [0, 0, coverZ + sideSign * 0.012],
        false
      );
      spoke.rotation.z = k * (Math.PI / 2);
      wheelGroup.add(spoke);
    }
  } else if (spec.id === "silver_arrow") {
    for (let k = 0; k < 3; k++) {
      const spoke = MeshBuilder.createBox(
        radius * 1.12,
        0.028,
        0.014,
        silverMat,
        [0, 0, coverZ + sideSign * 0.012],
        false
      );
      spoke.rotation.z = (k * Math.PI) / 3;
      wheelGroup.add(spoke);
    }
  } else if (spec.id === "rossa" || spec.id === "apex_rb") {
    wheelGroup.add(
      MeshBuilder.createCylinder(
        0.072,
        0.072,
        0.022,
        12,
        teamAccentMat,
        [0, 0, coverZ + sideSign * 0.012],
        Math.PI / 2,
        false
      )
    );
  }

  // Center-lock wheel nut + 6-bolt retainer ring
  const nutMat = mats.standard(0xfacc15, 0.25, 0.72);
  wheelGroup.add(
    MeshBuilder.createCylinder(0.052, 0.052, 0.028, 8, nutMat, [0, 0, coverZ + sideSign * 0.018], Math.PI / 2, false)
  );
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2;
    wheelGroup.add(
      MeshBuilder.createCylinder(
        0.013,
        0.013,
        0.018,
        6,
        silverMat,
        [Math.cos(ang) * radius * 0.48, Math.sin(ang) * radius * 0.48, coverZ + sideSign * 0.012],
        Math.PI / 2,
        false
      )
    );
  }

  return wheelGroup;
}

interface CarStation {
  x: number;
  y0: number; // underbody height
  yB: number; // shoulder / beltline height
  yT: number; // hood / roof crown height
  w0: number; // lower half-width
  wB: number; // shoulder half-width
  wT: number; // roof / top half-width
  crown?: number; // extra center-line height bulge
}

type LoftUvMode = "none" | "f1" | "gt_atlas";

function getProceduralSubdiv(base: number): number {
  try {
    const q =
      (typeof document !== "undefined" ? document.body?.dataset?.quality : undefined) ??
      (typeof localStorage !== "undefined" ? localStorage.getItem("f1_graphics_quality") : null) ??
      "high";
    if (q === "low") return 2;
    if (q === "medium") return Math.min(base, 3);
  } catch {
    // Non-browser environment (unit tests)
  }
  return base;
}

function buildLoftedCarMesh(
  stations: CarStation[],
  mat: THREE.Material,
  subdivPerSeg = 3,
  uvMode: LoftUvMode = "none",
  xSpanOverride?: [number, number]
): THREE.Mesh {
  const effectiveSubdiv = getProceduralSubdiv(subdivPerSeg);
  // Interpolate stations smoothly along X
  const dense: CarStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    for (let s = 0; s < effectiveSubdiv; s++) {
      const t = s / effectiveSubdiv;
      const e = t * t * (3 - 2 * t); // smoothstep for organic transitions
      dense.push({
        x: a.x + (b.x - a.x) * t,
        y0: a.y0 + (b.y0 - a.y0) * e,
        yB: a.yB + (b.yB - a.yB) * e,
        yT: a.yT + (b.yT - a.yT) * e,
        w0: a.w0 + (b.w0 - a.w0) * e,
        wB: a.wB + (b.wB - a.wB) * e,
        wT: a.wT + (b.wT - a.wT) * e,
        crown: (a.crown ?? 0) + ((b.crown ?? 0) - (a.crown ?? 0)) * e,
      });
    }
  }
  dense.push(stations[stations.length - 1]);

  const xMin = xSpanOverride ? xSpanOverride[0] : dense[0].x;
  const xMax = xSpanOverride ? xSpanOverride[1] : dense[dense.length - 1].x;
  const xLen = Math.max(0.001, xMax - xMin);
  let maxHalfW = 0.01;
  for (const st of dense) {
    if (st.wB > maxHalfW) maxHalfW = st.wB;
    if (st.wT > maxHalfW) maxHalfW = st.wT;
  }

  // Build rounded cross-section ring per station (14 points around perimeter, CCW looking from +X)
  const ringLen = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < dense.length; i++) {
    const st = dense[i];
    const c = st.crown ?? 0.04;
    const yMidLow = st.y0 + (st.yB - st.y0) * 0.45;
    const wMidLow = st.w0 + (st.wB - st.w0) * 0.72;
    const yShoulder = st.yB + (st.yT - st.yB) * 0.25;
    const wShoulder = st.wB * 0.96;
    const yTopEdge = st.yT;
    const wTopEdge = st.wT;

    const ring: Array<[number, number]> = [
      [0, st.y0],
      [st.w0 * 0.72, st.y0],
      [wMidLow, yMidLow],
      [st.wB, st.yB],
      [wShoulder, yShoulder],
      [wTopEdge, yTopEdge],
      [wTopEdge * 0.45, yTopEdge + c * 0.75],
      [0, yTopEdge + c],
      [-wTopEdge * 0.45, yTopEdge + c * 0.75],
      [-wTopEdge, yTopEdge],
      [-wShoulder, yShoulder],
      [-st.wB, st.yB],
      [-wMidLow, yMidLow],
      [-st.w0 * 0.72, st.y0],
    ];
    const uNorm = Math.max(0, Math.min(1, (st.x - xMin) / xLen));
    for (let j = 0; j < ring.length; j++) {
      const [z, y] = ring[j];
      positions.push(st.x, y, z);
      if (uvMode === "f1") {
        // Mirrors blender/vehicle_livery.py & src/game/F1Livery.ts (U: rear->nose, V: right->center->left)
        const vNorm = Math.max(0, Math.min(1, 0.5 + (z / maxHalfW) * 0.44));
        uvs.push(uNorm, vNorm);
      } else if (uvMode === "gt_atlas") {
        // Mirrors blender/vehicle_gt3.py & src/game/GtLivery.ts (flipY = false canvas coords)
        const isTop = j >= 5 && j <= 9;
        if (isTop) {
          // Invert Z sign so hood plates (rotated -90 deg in GtLivery) read upright from the nose
          const zNorm = Math.max(-1, Math.min(1, -z / maxHalfW));
          uvs.push(uNorm, 1 - (0.5 + (zNorm * 0.5 + 0.5) * 0.5));
        } else if (z >= 0) {
          uvs.push(uNorm, 1 - (0.25 + Math.max(0, Math.min(1, y / 1.5)) * 0.25));
        } else {
          uvs.push(1 - uNorm, 1 - Math.max(0, Math.min(1, y / 1.5)) * 0.25);
        }
      }
    }
  }

  // Side quads
  for (let i = 0; i < dense.length - 1; i++) {
    const rowA = i * ringLen;
    const rowB = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      const a = rowA + j;
      const b = rowA + jn;
      const c = rowB + jn;
      const d = rowB + j;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Cap rear (i = 0) and front (i = last)
  const addCap = (stIdx: number, flip: boolean) => {
    const st = dense[stIdx];
    const centerIdx = positions.length / 3;
    positions.push(st.x, (st.y0 + st.yT) * 0.5, 0);
    if (uvMode === "f1") {
      const uNorm = Math.max(0, Math.min(1, (st.x - xMin) / xLen));
      uvs.push(uNorm, 0.5);
    } else if (uvMode === "gt_atlas") {
      const uNorm = Math.max(0, Math.min(1, (st.x - xMin) / xLen));
      uvs.push(uNorm, 0.25);
    }
    const base = stIdx * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      if (flip) indices.push(centerIdx, base + j, base + jn);
      else indices.push(centerIdx, base + jn, base + j);
    }
  };
  addCap(0, true);
  addCap(dense.length - 1, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (uvMode !== "none") {
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const GT_MID_BODY: CarStation[] = [
  { x: -2.26, y0: 0.22, yB: 0.62, yT: 0.72, w0: 0.80, wB: 0.96, wT: 0.82, crown: 0.03 },
  { x: -1.75, y0: 0.16, yB: 0.70, yT: 0.82, w0: 0.90, wB: 1.02, wT: 0.86, crown: 0.04 },
  { x: -1.20, y0: 0.14, yB: 0.72, yT: 0.86, w0: 0.90, wB: 1.01, wT: 0.84, crown: 0.04 },
  { x: -0.45, y0: 0.13, yB: 0.68, yT: 0.76, w0: 0.88, wB: 0.96, wT: 0.82, crown: 0.02 },
  { x: 0.55, y0: 0.13, yB: 0.66, yT: 0.72, w0: 0.88, wB: 0.96, wT: 0.80, crown: 0.03 },
  { x: 1.42, y0: 0.14, yB: 0.62, yT: 0.68, w0: 0.88, wB: 0.98, wT: 0.82, crown: 0.03 },
  { x: 1.98, y0: 0.15, yB: 0.44, yT: 0.50, w0: 0.80, wB: 0.90, wT: 0.72, crown: 0.02 },
  { x: 2.28, y0: 0.17, yB: 0.32, yT: 0.36, w0: 0.58, wB: 0.68, wT: 0.52, crown: 0.01 },
];

const GT_FRONT_BODY: CarStation[] = [
  { x: -2.28, y0: 0.22, yB: 0.64, yT: 0.76, w0: 0.82, wB: 0.98, wT: 0.84, crown: 0.03 },
  { x: -1.60, y0: 0.16, yB: 0.72, yT: 0.82, w0: 0.90, wB: 1.02, wT: 0.88, crown: 0.03 },
  { x: -0.75, y0: 0.14, yB: 0.70, yT: 0.76, w0: 0.90, wB: 0.98, wT: 0.84, crown: 0.02 },
  { x: 0.35, y0: 0.13, yB: 0.68, yT: 0.76, w0: 0.90, wB: 0.98, wT: 0.84, crown: 0.04 },
  { x: 1.35, y0: 0.14, yB: 0.66, yT: 0.74, w0: 0.90, wB: 0.99, wT: 0.84, crown: 0.04 },
  { x: 2.02, y0: 0.15, yB: 0.50, yT: 0.56, w0: 0.82, wB: 0.92, wT: 0.76, crown: 0.03 },
  { x: 2.34, y0: 0.18, yB: 0.36, yT: 0.40, w0: 0.62, wB: 0.72, wT: 0.56, crown: 0.02 },
];

// Iconic rear-engine Porsche 911 fastback silhouette (sloping deck, tall front fenders, low frunk)
const GT_REAR_BODY: CarStation[] = [
  { x: -2.26, y0: 0.22, yB: 0.66, yT: 0.78, w0: 0.84, wB: 0.98, wT: 0.86, crown: 0.03 },
  { x: -1.68, y0: 0.16, yB: 0.74, yT: 0.88, w0: 0.90, wB: 1.01, wT: 0.84, crown: 0.05 },
  { x: -0.96, y0: 0.14, yB: 0.78, yT: 0.96, w0: 0.90, wB: 1.00, wT: 0.78, crown: 0.06 },
  { x: -0.20, y0: 0.13, yB: 0.72, yT: 0.82, w0: 0.88, wB: 0.96, wT: 0.80, crown: 0.04 },
  { x: 0.72, y0: 0.13, yB: 0.66, yT: 0.72, w0: 0.88, wB: 0.96, wT: 0.76, crown: 0.02 },
  { x: 1.50, y0: 0.14, yB: 0.68, yT: 0.72, w0: 0.88, wB: 0.98, wT: 0.78, crown: -0.02 },
  { x: 2.02, y0: 0.15, yB: 0.48, yT: 0.54, w0: 0.80, wB: 0.90, wT: 0.72, crown: -0.01 },
  { x: 2.28, y0: 0.18, yB: 0.34, yT: 0.38, w0: 0.60, wB: 0.70, wT: 0.54, crown: 0.01 },
];

// Low wedge silhouette for historic Lancia Stratos
const RALLY_WEDGE_BODY: CarStation[] = [
  { x: -1.84, y0: 0.22, yB: 0.62, yT: 0.74, w0: 0.82, wB: 0.92, wT: 0.80, crown: 0.02 },
  { x: -1.10, y0: 0.19, yB: 0.70, yT: 0.82, w0: 0.86, wB: 0.94, wT: 0.80, crown: 0.03 },
  { x: -0.20, y0: 0.18, yB: 0.70, yT: 1.06, w0: 0.86, wB: 0.94, wT: 0.66, crown: 0.04 },
  { x: 0.55, y0: 0.18, yB: 0.66, yT: 0.88, w0: 0.84, wB: 0.90, wT: 0.72, crown: 0.03 },
  { x: 1.35, y0: 0.19, yB: 0.52, yT: 0.58, w0: 0.80, wB: 0.86, wT: 0.74, crown: 0.01 },
  { x: 1.84, y0: 0.22, yB: 0.38, yT: 0.42, w0: 0.68, wB: 0.74, wT: 0.64, crown: 0.01 },
];

const RALLY_HATCH_BODY: CarStation[] = [
  { x: -1.96, y0: 0.24, yB: 0.76, yT: 1.24, w0: 0.82, wB: 0.94, wT: 0.68, crown: 0.05 },
  { x: -1.35, y0: 0.20, yB: 0.82, yT: 1.32, w0: 0.88, wB: 0.97, wT: 0.72, crown: 0.06 },
  { x: -0.25, y0: 0.19, yB: 0.80, yT: 1.32, w0: 0.88, wB: 0.95, wT: 0.70, crown: 0.06 },
  { x: 0.55, y0: 0.19, yB: 0.78, yT: 0.96, w0: 0.88, wB: 0.95, wT: 0.78, crown: 0.04 },
  { x: 1.42, y0: 0.20, yB: 0.70, yT: 0.78, w0: 0.88, wB: 0.96, wT: 0.80, crown: 0.03 },
  { x: 1.92, y0: 0.22, yB: 0.56, yT: 0.62, w0: 0.80, wB: 0.88, wT: 0.72, crown: 0.02 },
  { x: 2.08, y0: 0.24, yB: 0.42, yT: 0.46, w0: 0.66, wB: 0.74, wT: 0.60, crown: 0.01 },
];

const RALLY_SEDAN_BODY: CarStation[] = [
  { x: -2.06, y0: 0.22, yB: 0.72, yT: 0.78, w0: 0.80, wB: 0.92, wT: 0.80, crown: 0.02 },
  { x: -1.42, y0: 0.19, yB: 0.78, yT: 0.84, w0: 0.88, wB: 0.96, wT: 0.82, crown: 0.03 },
  { x: -0.95, y0: 0.19, yB: 0.78, yT: 1.24, w0: 0.88, wB: 0.95, wT: 0.68, crown: 0.05 },
  { x: 0.15, y0: 0.19, yB: 0.78, yT: 1.26, w0: 0.88, wB: 0.95, wT: 0.68, crown: 0.05 },
  { x: 0.75, y0: 0.19, yB: 0.76, yT: 0.84, w0: 0.88, wB: 0.95, wT: 0.80, crown: 0.03 },
  { x: 1.52, y0: 0.20, yB: 0.68, yT: 0.75, w0: 0.88, wB: 0.96, wT: 0.80, crown: 0.03 },
  { x: 2.04, y0: 0.22, yB: 0.50, yT: 0.56, w0: 0.78, wB: 0.86, wT: 0.70, crown: 0.02 },
  { x: 2.16, y0: 0.24, yB: 0.38, yT: 0.42, w0: 0.62, wB: 0.70, wT: 0.56, crown: 0.01 },
];

const CABIN_GLASS_GT: CarStation[] = [
  { x: -1.10, y0: 0.74, yB: 0.92, yT: 0.98, w0: 0.72, wB: 0.64, wT: 0.50, crown: 0.04 },
  { x: -0.35, y0: 0.72, yB: 1.06, yT: 1.15, w0: 0.76, wB: 0.66, wT: 0.52, crown: 0.05 },
  { x: 0.25, y0: 0.70, yB: 1.04, yT: 1.12, w0: 0.74, wB: 0.64, wT: 0.50, crown: 0.04 },
  { x: 0.82, y0: 0.68, yB: 0.78, yT: 0.82, w0: 0.70, wB: 0.62, wT: 0.50, crown: 0.02 },
];

// Real-world 1:1 modern GT3 dimensions (meters) matching blender/specs/gt.json
interface Gt3ChassisDim {
  length: number;
  width: number;
  wheelbase: number;
  layout: "front" | "mid" | "rear";
}

const GT3_CHASSIS_SPECS: Record<CarModelId, Gt3ChassisDim> = {
  rossa: { length: 4.565, width: 2.05, wheelbase: 2.66, layout: "mid" },          // Ferrari 296 GT3
  apex_rb: { length: 4.62, width: 2.05, wheelbase: 2.507, layout: "rear" },       // Porsche 911 GT3 R
  silver_arrow: { length: 4.74, width: 2.05, wheelbase: 2.625, layout: "front" }, // Mercedes-AMG GT3 Evo
  papaya: { length: 4.66, width: 2.04, wheelbase: 2.67, layout: "mid" },          // McLaren 720S GT3 Evo
  emerald: { length: 4.55, width: 2.05, wheelbase: 2.694, layout: "front" },      // Aston Martin Vantage GT3
  enstone: { length: 5.02, width: 2.04, wheelbase: 2.917, layout: "front" },      // BMW M4 GT3 Evo
  grove: { length: 4.58, width: 2.00, wheelbase: 2.65, layout: "mid" },           // Audi R8 LMS GT3 Evo II
  faenza: { length: 4.55, width: 2.05, wheelbase: 2.62, layout: "mid" },          // Lamborghini Huracán GT3 Evo2
  kannapolis: { length: 4.86, width: 2.05, wheelbase: 2.718, layout: "front" },   // Ford Mustang GT3
  hinwil: { length: 4.61, width: 2.04, wheelbase: 2.63, layout: "mid" },          // Acura NSX GT3 Evo22
  detroit: { length: 4.84, width: 2.03, wheelbase: 2.73, layout: "front" },       // Lexus RC F GT3
};

function getCarPaintMat(
  spec: CarTeamSpec,
  mats: MaterialLibrary
): THREE.MeshStandardMaterial {
  const f = getF1PaintFinish(spec.id, getF1RegYear());
  if (f) return mats.standard(f.color, f.roughness, f.metalness);
  return mats.standard(spec.primaryHex, 0.24, 0.36);
}

function addGtManufacturerFascia(
  root: THREE.Group,
  spec: CarTeamSpec,
  halfL: number,
  halfW: number,
  sz: number,
  carbonMat: THREE.Material,
  secondaryMat: THREE.Material,
  accentMat: THREE.Material,
  headlightMat: THREE.Material,
  tailMat: THREE.Material,
  mats: MaterialLibrary
): void {
  const key = `${spec.id} ${spec.carCode ?? ""} ${spec.teamName ?? ""}`.toLowerCase();
  const chromeMat = mats.standard(0xdbe2ec, 0.22, 0.85);
  const intakeMat = mats.standard(0x090b10, 0.9, 0.05);

  const isPorsche = key.includes("porsche") || key.includes("911") || spec.id === "apex_rb";
  const isAmg = key.includes("amg") || key.includes("mercedes") || spec.id === "silver_arrow";
  const isBmw = key.includes("bmw") || key.includes("m4") || key.includes("m8") || spec.id === "enstone";
  const isMcLaren = key.includes("mclaren") || key.includes("720") || key.includes("artura") || spec.id === "papaya";
  const isLambo = key.includes("lambo") || key.includes("huracan") || spec.id === "faenza";
  const isFord = key.includes("ford") || key.includes("mustang") || spec.id === "kannapolis";
  const isFerrari = key.includes("ferrari") || key.includes("296") || key.includes("488") || spec.id === "rossa";
  const isAston = key.includes("aston") || key.includes("vantage") || spec.id === "emerald";
  const isAudi = key.includes("audi") || key.includes("r8") || spec.id === "grove";

  if (isPorsche) {
    // Round/oval recessed headlights + wide low grille + continuous full-width rear LED light bar
    root.add(MeshBuilder.createBox(0.06, 0.14, halfW * 0.92, intakeMat, [halfL - 0.03, 0.23, 0], false));
    for (const side of [-1, 1]) {
      const pod = MeshBuilder.createCylinder(0.115, 0.115, 0.07, 14, headlightMat, [halfL - 0.14, 0.45, side * 0.65 * sz], Math.PI / 2, false);
      pod.rotation.z = -0.35;
      root.add(
        pod,
        MeshBuilder.createCylinder(0.135, 0.135, 0.05, 14, carbonMat, [halfL - 0.15, 0.45, side * 0.65 * sz], Math.PI / 2, false)
      );
    }
    root.add(MeshBuilder.createBox(0.06, 0.045, halfW * 1.48, tailMat, [-halfL + 0.03, 0.58, 0], false));
    return;
  }

  if (isAmg) {
    // Panamericana vertical-slat grille + angular swept LEDs
    root.add(MeshBuilder.createBox(0.08, 0.28, halfW * 0.96, intakeMat, [halfL - 0.04, 0.27, 0], false));
    for (let s = -5; s <= 5; s++) {
      root.add(MeshBuilder.createBox(0.09, 0.24, 0.018, chromeMat, [halfL - 0.03, 0.27, s * 0.078 * sz], false));
    }
    for (const side of [-1, 1]) {
      const hl = MeshBuilder.createBox(0.24, 0.055, 0.34, headlightMat, [halfL - 0.16, 0.46, side * 0.68 * sz], false);
      hl.rotation.y = side * 0.22;
      root.add(
        hl,
        MeshBuilder.createBox(0.06, 0.05, 0.44, tailMat, [-halfL + 0.03, 0.56, side * 0.62 * sz], false)
      );
    }
    return;
  }

  if (isBmw) {
    // Iconic twin vertical kidney grilles + dual-ring DRL blades
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.07, 0.40, 0.24, intakeMat, [halfL - 0.04, 0.33, side * 0.16 * sz], false),
        MeshBuilder.createBox(0.08, 0.43, 0.024, accentMat, [halfL - 0.035, 0.33, side * 0.04 * sz], false),
        MeshBuilder.createBox(0.08, 0.43, 0.024, accentMat, [halfL - 0.035, 0.33, side * 0.28 * sz], false),
        MeshBuilder.createBox(0.08, 0.024, 0.26, accentMat, [halfL - 0.035, 0.53, side * 0.16 * sz], false),
        MeshBuilder.createBox(0.08, 0.024, 0.26, accentMat, [halfL - 0.035, 0.13, side * 0.16 * sz], false),
        // Dual angular DRL eyes
        MeshBuilder.createBox(0.14, 0.055, 0.14, headlightMat, [halfL - 0.12, 0.50, side * 0.54 * sz], false),
        MeshBuilder.createBox(0.14, 0.055, 0.14, headlightMat, [halfL - 0.12, 0.50, side * 0.72 * sz], false),
        MeshBuilder.createBox(0.06, 0.055, 0.46, tailMat, [-halfL + 0.03, 0.58, side * 0.62 * sz], false)
      );
    }
    return;
  }

  if (isMcLaren) {
    // Deep dark eye-socket headlight intakes + razor DRL + high-mount rear exhausts
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.28, 0.14, 0.30, intakeMat, [halfL - 0.20, 0.43, side * 0.60 * sz], false),
        MeshBuilder.createBox(0.20, 0.026, 0.24, headlightMat, [halfL - 0.15, 0.44, side * 0.60 * sz], false),
        MeshBuilder.createBox(0.06, 0.032, 0.52, tailMat, [-halfL + 0.03, 0.56, side * 0.58 * sz], false)
      );
    }
    root.add(
      MeshBuilder.createBox(0.06, 0.12, halfW * 1.15, intakeMat, [halfL - 0.03, 0.22, 0], false),
      MeshBuilder.createCylinder(0.06, 0.06, 0.12, 10, chromeMat, [-halfL + 0.06, 0.62, -0.22 * sz], Math.PI / 2, false),
      MeshBuilder.createCylinder(0.06, 0.06, 0.12, 10, chromeMat, [-halfL + 0.06, 0.62, 0.22 * sz], Math.PI / 2, false)
    );
    return;
  }

  if (isLambo) {
    // Sharp hexagonal intakes + signature Y-shaped DRLs and Y-taillights
    root.add(MeshBuilder.createBox(0.07, 0.18, halfW * 0.72, intakeMat, [halfL - 0.03, 0.23, 0], false));
    for (const side of [-1, 1]) {
      const barA = MeshBuilder.createBox(0.22, 0.028, 0.03, headlightMat, [halfL - 0.18, 0.44, side * 0.58 * sz], false);
      const barB = MeshBuilder.createBox(0.14, 0.028, 0.03, headlightMat, [halfL - 0.11, 0.45, side * 0.68 * sz], false);
      barB.rotation.y = side * 0.55;
      const barC = MeshBuilder.createBox(0.14, 0.028, 0.03, headlightMat, [halfL - 0.11, 0.45, side * 0.50 * sz], false);
      barC.rotation.y = -side * 0.55;
      const tailMain = MeshBuilder.createBox(0.05, 0.032, 0.24, tailMat, [-halfL + 0.03, 0.56, side * 0.58 * sz], false);
      const tailFork = MeshBuilder.createBox(0.05, 0.032, 0.16, tailMat, [-halfL + 0.03, 0.60, side * 0.72 * sz], false);
      tailFork.rotation.x = side * 0.55;
      root.add(barA, barB, barC, tailMain, tailFork);
    }
    return;
  }

  if (isFord) {
    // Tri-bar front DRLs + tri-bar vertical taillights (+ flying buttresses on Ford GT GTE)
    root.add(MeshBuilder.createBox(0.07, 0.24, halfW * 1.02, intakeMat, [halfL - 0.03, 0.28, 0], false));
    for (const side of [-1, 1]) {
      for (const j of [-1, 0, 1]) {
        root.add(
          MeshBuilder.createBox(0.10, 0.085, 0.035, headlightMat, [halfL - 0.10, 0.47, side * (0.64 + j * 0.08) * sz], false),
          MeshBuilder.createBox(0.05, 0.16, 0.04, tailMat, [-halfL + 0.03, 0.58, side * (0.60 + j * 0.09) * sz], false)
        );
      }
    }
    if (key.includes("gt_gte") || key.includes("ford_gt")) {
      for (const side of [-1, 1]) {
        const buttress = MeshBuilder.createBox(1.18, 0.12, 0.10, secondaryMat, [-0.95, 0.88, side * 0.62 * sz], false);
        buttress.rotation.z = -0.18;
        root.add(buttress);
      }
    }
    return;
  }

  if (isFerrari) {
    // Wide low Ferrari mouth + sleek recessed horizontal LEDs + twin circular rear lights
    root.add(MeshBuilder.createBox(0.07, 0.16, halfW * 1.12, intakeMat, [halfL - 0.03, 0.22, 0], false));
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.28, 0.042, 0.30, headlightMat, [halfL - 0.18, 0.45, side * 0.66 * sz], false),
        MeshBuilder.createCylinder(0.065, 0.065, 0.05, 12, tailMat, [-halfL + 0.03, 0.58, side * 0.56 * sz], Math.PI / 2, false),
        MeshBuilder.createCylinder(0.065, 0.065, 0.05, 12, tailMat, [-halfL + 0.03, 0.58, side * 0.74 * sz], Math.PI / 2, false)
      );
    }
    return;
  }

  if (isAston) {
    // Signature wide Aston Martin horizontal-slat grille
    root.add(MeshBuilder.createBox(0.07, 0.22, halfW * 1.24, intakeMat, [halfL - 0.03, 0.24, 0], false));
    for (let r = -1; r <= 1; r++) {
      root.add(MeshBuilder.createBox(0.08, 0.016, halfW * 1.18, chromeMat, [halfL - 0.025, 0.24 + r * 0.065, 0], false));
    }
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.26, 0.055, 0.30, headlightMat, [halfL - 0.16, 0.46, side * 0.66 * sz], false)
      );
    }
    root.add(MeshBuilder.createBox(0.06, 0.035, halfW * 1.38, tailMat, [-halfL + 0.03, 0.58, 0], false));
    return;
  }

  if (isAudi) {
    // Wide hexagonal Singleframe grille + sharp laser-LED blades + sideblade accents
    root.add(
      MeshBuilder.createBox(0.07, 0.26, halfW * 0.86, intakeMat, [halfL - 0.03, 0.26, 0], false),
      MeshBuilder.createBox(0.08, 0.28, 0.026, accentMat, [halfL - 0.025, 0.26, -halfW * 0.44], false),
      MeshBuilder.createBox(0.08, 0.28, 0.026, accentMat, [halfL - 0.025, 0.26, halfW * 0.44], false)
    );
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.24, 0.048, 0.34, headlightMat, [halfL - 0.14, 0.46, side * 0.66 * sz], false),
        MeshBuilder.createBox(0.32, 0.46, 0.04, secondaryMat, [-0.52, 0.58, side * (halfW - 0.04)], false), // iconic R8 sideblade
        MeshBuilder.createBox(0.06, 0.045, 0.42, tailMat, [-halfL + 0.03, 0.56, side * 0.62 * sz], false)
      );
    }
    return;
  }

  // Fallback (Corvette / Acura / Lexus / Nissan / Bentley): sculpted angular twin-slit LEDs + central intake
  root.add(MeshBuilder.createBox(0.07, 0.18, halfW * 0.88, intakeMat, [halfL - 0.03, 0.23, 0], false));
  for (const side of [-1, 1]) {
    root.add(
      MeshBuilder.createBox(0.18, 0.042, 0.34, headlightMat, [halfL - 0.11, 0.44, side * 0.64 * sz], false),
      MeshBuilder.createBox(0.12, 0.026, 0.26, accentMat, [halfL - 0.10, 0.49, side * 0.64 * sz], false),
      MeshBuilder.createBox(0.06, 0.06, 0.42, tailMat, [-halfL + 0.03, 0.56, side * 0.62 * sz], false)
    );
  }
}

function buildGtOrRallyModel(
  root: THREE.Group,
  spec: CarTeamSpec,
  vehicleClass: "gt" | "rally",
  mats: MaterialLibrary
): F1CarRig {
  const isRally = vehicleClass === "rally";
  const primaryMat = getCarPaintMat(spec, mats);
  const secondaryMat = mats.standard(spec.secondaryHex, 0.36, 0.32);
  const accentMat = mats.standard(spec.accentHex, 0.28, 0.38);
  const carbonMat = mats.standard(0x161920, 0.42, 0.24);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.06,
    metalness: 0.25,
    transparent: true,
    opacity: 0.72,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0505, emissive: 0xff1e1e, emissiveIntensity: 0.25, roughness: 0.25 });
  const decalMat = getNumberDecalMaterial(spec);

  const isSedanRally =
    isRally &&
    (spec.id === "grove" ||
      spec.id === "kannapolis" ||
      spec.id === "hinwil" ||
      spec.id === "detroit" ||
      spec.id === "silver_arrow");

  if (!isRally) {
    // 1:1 Modern GT3 coupe matching blender/specs/gt.json dimensions & unified gtLiveryTexture
    const dim = GT3_CHASSIS_SPECS[spec.id] ?? { length: 4.65, width: 2.04, wheelbase: 2.66, layout: "mid" as const };
    const halfL = dim.length * 0.5;
    const halfW = dim.width * 0.5;
    const halfWb = dim.wheelbase * 0.5;
    const sx = dim.length / 4.6;
    const sz = halfW / 1.02;

    const gtPaintMat = new THREE.MeshPhysicalMaterial({
      map: gtLiveryTexture(spec),
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.42,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const baseStations =
      dim.layout === "front" ? GT_FRONT_BODY : dim.layout === "rear" ? GT_REAR_BODY : GT_MID_BODY;
    const scaledBody: CarStation[] = baseStations.map((st) => ({
      ...st,
      x: st.x * sx,
      w0: st.w0 * sz,
      wB: st.wB * sz,
      wT: st.wT * sz,
    }));
    root.add(buildLoftedCarMesh(scaledBody, gtPaintMat, 3, "gt_atlas", [-halfL, halfL]));

    // Cabin glass greenhouse shifted cleanly by engine layout (front vs mid vs rear-engine 911)
    const cabinShift = dim.layout === "front" ? -0.22 : dim.layout === "rear" ? 0.12 : 0.06;
    const scaledCabin: CarStation[] = CABIN_GLASS_GT.map((st) => ({
      ...st,
      x: st.x * sx + cabinShift,
      w0: st.w0 * sz,
      wB: st.wB * sz,
      wT: st.wT * sz,
    }));
    root.add(buildLoftedCarMesh(scaledCabin, glassMat, 3));

    // Roll-cage hoop visible through tinted GT3 canopy
    const cageMat = mats.standard(0xcbd5e1, 0.35, 0.65);
    for (const side of [-1, 1]) {
      const aPillar = MeshBuilder.createBox(0.62, 0.035, 0.035, cageMat, [0.35 + cabinShift, 0.90, side * 0.48 * sz], false);
      aPillar.rotation.z = -0.52;
      root.add(aPillar);
    }
    // Windshield team banner strip
    const banner = MeshBuilder.createBox(0.16, 0.06, 1.18 * sz, mats.standard(0x0b0d10, 0.4, 0.2), [0.68 + cabinShift, 0.86, 0], false);
    banner.rotation.z = -0.45;
    root.add(banner);

    // Carbon front splitter (detachable local pivot), hood louvres, side skirts, diveplanes, diffuser fins & LED lights
    const gtFrontAeroPivot = new THREE.Group();
    gtFrontAeroPivot.name = "DamagePivot_FrontAero";
    gtFrontAeroPivot.add(
      MeshBuilder.createBox(0.26, 0.03, dim.width + 0.02, carbonMat, [halfL + 0.04, 0.11, 0])
    );
    for (const side of [-1, 1]) {
      gtFrontAeroPivot.add(
        MeshBuilder.createBox(0.32, 0.022, 0.14, carbonMat, [halfL - 0.22, 0.34, side * (halfW - 0.01)], false),
        MeshBuilder.createBox(0.24, 0.022, 0.12, carbonMat, [halfL - 0.32, 0.44, side * (halfW - 0.01)], false)
      );
    }
    root.add(gtFrontAeroPivot);
    root.add(
      MeshBuilder.createBox(dim.length + 0.06, 0.05, dim.width - 0.02, carbonMat, [0.06, 0.10, 0]),
      MeshBuilder.createBox(0.56, 0.03, 1.06 * sz, carbonMat, [halfL * 0.56, 0.64, 0], false) // hood vent
    );
    for (const dz of [-0.52, -0.26, 0, 0.26, 0.52]) {
      root.add(MeshBuilder.createBox(0.42, 0.16, 0.025, carbonMat, [-halfL + 0.16, 0.19, dz * sz], false));
    }
    for (const ez of [-0.34, 0.34]) {
      root.add(MeshBuilder.createCylinder(0.05, 0.05, 0.16, 10, mats.standard(0x94a3b8, 0.25, 0.85), [-halfL - 0.01, 0.26, ez * sz], Math.PI / 2, false));
    }
    for (const side of [-1, 1]) {
      root.add(
        // Widebody fender arches + aero mirrors (flush within spec bounds)
        MeshBuilder.createCylinder(0.40, 0.40, 0.18, 18, primaryMat, [halfWb, 0.35, side * (halfW - 0.10)], Math.PI / 2),
        MeshBuilder.createCylinder(0.41, 0.41, 0.20, 18, primaryMat, [-halfWb, 0.36, side * (halfW - 0.10)], Math.PI / 2),
        MeshBuilder.createBox(0.14, 0.08, 0.16, carbonMat, [0.44 + cabinShift, 0.78, side * (halfW - 0.07)], false)
      );
    }
    addGtManufacturerFascia(root, spec, halfL, halfW, sz, carbonMat, secondaryMat, accentMat, headlightMat, tailMat, mats);

    // Swan-neck GT3 rear wing + endplates (detachable local pivot)
    const wingX = -halfL + 0.04;
    const wingY = 1.08;
    const wingZ = dim.width - 0.08;
    const gtRearAeroPivot = new THREE.Group();
    gtRearAeroPivot.name = "DamagePivot_RearAero";
    gtRearAeroPivot.add(
      MeshBuilder.createBox(0.34, 0.045, wingZ, carbonMat, [wingX, wingY, 0]),
      MeshBuilder.createBox(0.08, 0.36, 0.04, carbonMat, [wingX + 0.04, wingY - 0.18, -0.44]),
      MeshBuilder.createBox(0.08, 0.36, 0.04, carbonMat, [wingX + 0.04, wingY - 0.18, 0.44]),
      MeshBuilder.createBox(0.46, 0.30, 0.03, secondaryMat, [wingX, wingY - 0.02, -wingZ * 0.5], false),
      MeshBuilder.createBox(0.46, 0.30, 0.03, secondaryMat, [wingX, wingY - 0.02, wingZ * 0.5], false)
    );
    const drsFlap = new THREE.Group();
    drsFlap.position.set(wingX - 0.09, wingY + 0.05, 0);
    const drsBlade = MeshBuilder.createBox(0.18, 0.035, wingZ - 0.08, accentMat, [0, 0, 0]);
    drsBlade.rotation.z = 0.25;
    drsFlap.add(drsBlade);
    gtRearAeroPivot.add(drsFlap);
    root.add(gtRearAeroPivot);

    const flame = MeshBuilder.createCone(0.18, 0.95, 8, new THREE.MeshBasicMaterial({ color: 0xffaa22 }), [-halfL - 0.25, 0.28, 0], Math.PI / 2, false);
    flame.visible = false;
    root.add(flame);

    const brakeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x36363a,
      emissive: 0xff3b00,
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.72,
    });
    const tireRingMat = new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.85, metalness: 0.05 });
    const frontZ = halfW - 0.15;
    const addGtDisc = (w: THREE.Group, zSign: number) => {
      w.add(MeshBuilder.createCylinder(0.18, 0.18, 0.04, 12, brakeGlowMat, [0, 0, zSign * 0.05], Math.PI / 2, false));
    };
    const frontLeftSteer = new THREE.Group();
    frontLeftSteer.position.set(halfWb, 0.34, -frontZ);
    const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats, 0.34, 0.32, true);
    addGtDisc(flWheel, -1);
    frontLeftSteer.add(flWheel);
    root.add(frontLeftSteer);

    const frontRightSteer = new THREE.Group();
    frontRightSteer.position.set(halfWb, 0.34, frontZ);
    const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats, 0.34, 0.32, true);
    addGtDisc(frWheel, 1);
    frontRightSteer.add(frWheel);
    root.add(frontRightSteer);

    const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats, 0.345, 0.34, true);
    rlWheel.position.set(-halfWb, 0.345, -frontZ);
    addGtDisc(rlWheel, -1);
    root.add(rlWheel);

    const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats, 0.345, 0.34, true);
    rrWheel.position.set(-halfWb, 0.345, frontZ);
    addGtDisc(rrWheel, 1);
    root.add(rrWheel);

    return {
      frontLeftSteer,
      frontRightSteer,
      wheels: [flWheel, frWheel, rlWheel, rrWheel],
      drsFlap,
      flame,
      tireRingMat,
      brakeGlowMat,
      damagePivots: {
        frontAero: gtFrontAeroPivot,
        rearAero: gtRearAeroPivot,
        headlightMats: [headlightMat],
        ...proceduralWheelDamagePivots(frontLeftSteer, frontRightSteer, flWheel, frWheel, rlWheel, rrWheel),
      },
    };
  }

  // Rally WRC / Historic 1:1 procedural model
  const rallyKey = `${spec.id} ${spec.carCode ?? ""} ${spec.teamName ?? ""}`.toLowerCase();
  const isStratos = rallyKey.includes("stratos");
  const isEscort = rallyKey.includes("escort");
  const isGroupBBox =
    rallyKey.includes("quattro") ||
    rallyKey.includes("delta") ||
    rallyKey.includes("turbo") ||
    rallyKey.includes("metro");
  const isRally1 =
    !isStratos &&
    !isEscort &&
    !isGroupBBox &&
    !isSedanRally &&
    (rallyKey.includes("rally1") || rallyKey.includes("yaris") || rallyKey.includes("i20") || rallyKey.includes("puma") || spec.id === "rossa" || spec.id === "apex_rb" || spec.id === "papaya");

  const bodyStations = isStratos
    ? RALLY_WEDGE_BODY
    : isSedanRally
      ? RALLY_SEDAN_BODY
      : RALLY_HATCH_BODY;
  root.add(buildLoftedCarMesh(bodyStations, primaryMat, 3));

  const cabY = isStratos ? 0.90 : 1.00;
  const scoopY = isStratos ? 1.12 : 1.35;
  // Beveled WRC widebody hatchback/sedan/wedge with flared arches, roof scoop, light pod & mudflaps
  root.add(
    MeshBuilder.createBox(isStratos ? 3.66 : 4.00, 0.12, isStratos ? 1.72 : 1.84, carbonMat, [0, 0.20, 0]),
    MeshBuilder.createBox(isStratos ? 1.30 : 1.58, isStratos ? 0.28 : 0.34, 1.52, glassMat, [isStratos ? 0.05 : -0.14, cabY, 0], false),
    MeshBuilder.createBox(0.54, 0.12, 0.34, accentMat, [-0.14, scoopY, 0]), // roof scoop
    MeshBuilder.createBox(isStratos ? 3.45 : 3.72, 0.07, 0.28, accentMat, [0.04, isStratos ? 0.56 : 0.72, 0], false), // center stripe
    MeshBuilder.createBox(0.40, 0.015, 0.40, decalMat, [isStratos ? 0.95 : 1.22, isStratos ? 0.58 : 0.74, 0], false)
  );
  if (isSedanRally) {
    // Classic rally sedan hood scoop (Impreza / Lancer Evo)
    root.add(MeshBuilder.createBox(0.42, 0.07, 0.38, secondaryMat, [1.18, 0.81, 0], false));
  }
  const rallyMudflapsPivot = new THREE.Group();
  rallyMudflapsPivot.name = "DamagePivot_Mudflaps";
  for (const side of [-1, 1]) {
    if (isGroupBBox || isRally1) {
      // Crisp squared box-arch fenders (Group B Quattro/Delta/R5/Metro & Rally1)
      root.add(
        MeshBuilder.createBox(0.84, 0.40, 0.16, secondaryMat, [1.40, 0.46, side * 0.90]),
        MeshBuilder.createBox(0.86, 0.42, 0.16, secondaryMat, [-1.36, 0.48, side * 0.90])
      );
    } else {
      root.add(
        MeshBuilder.createCylinder(0.44, 0.44, 0.20, 16, secondaryMat, [1.42, 0.42, side * 0.88], Math.PI / 2),
        MeshBuilder.createCylinder(0.46, 0.46, 0.20, 16, secondaryMat, [-1.38, 0.44, side * 0.88], Math.PI / 2)
      );
    }
    if (isRally1) {
      // Rear-quarter hybrid cooling ducts exclusive to Rally1
      root.add(
        MeshBuilder.createBox(0.56, 0.24, 0.12, carbonMat, [-0.94, 0.84, side * 0.91], false)
      );
    }
    root.add(
      MeshBuilder.createBox(2.02, 0.12, 0.04, secondaryMat, [0.0, 0.48, side * 0.90], false),
      MeshBuilder.createBox(2.02, 0.04, 0.045, accentMat, [0.0, 0.56, side * 0.90], false),
      MeshBuilder.createBox(0.14, 0.11, 0.18, secondaryMat, [0.48, 0.88, side * 0.92], false)
    );
    rallyMudflapsPivot.add(
      MeshBuilder.createBox(0.06, 0.30, 0.36, accentMat, [-1.84, 0.24, side * 0.88], false)
    );
  }
  root.add(rallyMudflapsPivot);

  // Detachable Rally quad light pod (or Stratos recessed pop-up pods) + cracked windshield overlay decal
  const rallyLightPodPivot = new THREE.Group();
  rallyLightPodPivot.name = "DamagePivot_LightPod";
  if (isStratos) {
    for (const z of [-0.50, 0.50]) {
      rallyLightPodPivot.add(
        MeshBuilder.createBox(0.22, 0.08, 0.26, carbonMat, [1.56, 0.48, z], false),
        MeshBuilder.createBox(0.06, 0.06, 0.20, headlightMat, [1.66, 0.48, z], false)
      );
    }
  } else {
    for (const z of [-0.52, -0.18, 0.18, 0.52]) {
      rallyLightPodPivot.add(
        MeshBuilder.createCylinder(0.10, 0.10, 0.08, 12, headlightMat, [2.00, 0.52, z], Math.PI / 2, false)
      );
    }
  }
  root.add(rallyLightPodPivot);

  const windshieldCrack = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.42),
    getCrackedWindshieldMaterial()
  );
  windshieldCrack.position.set(0.68, 1.00, 0);
  windshieldCrack.rotation.order = "YXZ";
  windshieldCrack.rotation.y = Math.PI / 2;
  windshieldCrack.rotation.x = -0.35;
  windshieldCrack.visible = false;
  root.add(windshieldCrack);

  for (const side of [-1, 1]) {
    root.add(MeshBuilder.createBox(0.08, 0.14, 0.34, tailMat, [-2.02, 0.72, side * 0.62], false));
  }

  // Rear Rally wing + endplates (Rally1 dual-plane / Escort whale-tail / Stratos lip / WRC standard)
  const wingZ = isStratos ? 1.48 : 1.72;
  const wingY = isStratos ? 0.86 : isSedanRally ? 1.12 : 1.38;
  const wingX = isStratos ? -1.72 : -1.84;
  const rallyRearAeroPivot = new THREE.Group();
  rallyRearAeroPivot.name = "DamagePivot_RearAero";
  if (isStratos) {
    rallyRearAeroPivot.add(
      MeshBuilder.createBox(0.24, 0.05, wingZ, primaryMat, [wingX, wingY, 0])
    );
  } else if (isEscort) {
    // Iconic bi-plane Escort RS Cosworth whale-tail wing
    rallyRearAeroPivot.add(
      MeshBuilder.createBox(0.38, 0.055, wingZ, primaryMat, [wingX, wingY, 0]),
      MeshBuilder.createBox(0.32, 0.045, wingZ * 0.94, secondaryMat, [wingX + 0.06, wingY - 0.34, 0]),
      MeshBuilder.createBox(0.08, 0.52, 0.05, carbonMat, [wingX, wingY - 0.26, -0.46]),
      MeshBuilder.createBox(0.08, 0.52, 0.05, carbonMat, [wingX, wingY - 0.26, 0.46]),
      MeshBuilder.createBox(0.46, 0.38, 0.035, secondaryMat, [wingX, wingY - 0.14, -wingZ * 0.5], false),
      MeshBuilder.createBox(0.46, 0.38, 0.035, secondaryMat, [wingX, wingY - 0.14, wingZ * 0.5], false)
    );
  } else {
    rallyRearAeroPivot.add(
      MeshBuilder.createBox(isRally1 ? 0.38 : 0.32, 0.055, wingZ, carbonMat, [wingX, wingY, 0]),
      ...(isRally1 ? [MeshBuilder.createBox(0.28, 0.04, wingZ - 0.04, secondaryMat, [wingX - 0.04, wingY - 0.12, 0])] : []),
      MeshBuilder.createBox(0.08, 0.38, 0.05, carbonMat, [wingX, wingY - 0.19, -0.50]),
      MeshBuilder.createBox(0.08, 0.38, 0.05, carbonMat, [wingX, wingY - 0.19, 0.50]),
      MeshBuilder.createBox(0.46, isRally1 ? 0.38 : 0.30, 0.035, secondaryMat, [wingX, wingY - 0.02, -wingZ * 0.5], false),
      MeshBuilder.createBox(0.46, isRally1 ? 0.38 : 0.30, 0.035, secondaryMat, [wingX, wingY - 0.02, wingZ * 0.5], false)
    );
  }
  const drsFlap = new THREE.Group();
  drsFlap.position.set(wingX - 0.08, wingY + 0.08, 0);
  const drsBlade = MeshBuilder.createBox(0.22, 0.045, wingZ - 0.08, accentMat, [0, 0, 0]);
  drsBlade.rotation.z = 0.35;
  drsFlap.add(drsBlade);
  rallyRearAeroPivot.add(drsFlap);
  root.add(rallyRearAeroPivot);

  const flame = MeshBuilder.createCone(
    0.2,
    1.1,
    8,
    new THREE.MeshBasicMaterial({ color: 0xffaa22 }),
    [-2.3, 0.35, 0],
    Math.PI / 2,
    false
  );
  flame.visible = false;
  root.add(flame);

  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.35,
    metalness: 0.2,
  });
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x36363a,
    emissive: 0xff3b00,
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.72,
  });
  const addRallyDisc = (w: THREE.Group, zSign: number) => {
    w.add(MeshBuilder.createCylinder(0.17, 0.17, 0.04, 12, brakeGlowMat, [0, 0, zSign * 0.05], Math.PI / 2, false));
  };

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(1.42, 0.38, -0.96);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats);
  addRallyDisc(flWheel, -1);
  frontLeftSteer.add(flWheel);
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(1.42, 0.38, 0.96);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats);
  addRallyDisc(frWheel, 1);
  frontRightSteer.add(frWheel);
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats);
  rlWheel.position.set(-1.38, 0.4, -0.96);
  addRallyDisc(rlWheel, -1);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats);
  rrWheel.position.set(-1.38, 0.4, 0.96);
  addRallyDisc(rrWheel, 1);
  root.add(rrWheel);

  // Rally hardware parity: twin roof whip antennas & hood bonnet latch pins
  for (const s of [-1, 1]) {
    root.add(
      MeshBuilder.createCylinder(0.006, 0.004, 0.16, 6, carbonMat, [-0.56, 1.46, s * 0.14], 0, false),
      MeshBuilder.createBox(0.06, 0.016, 0.04, mats.standard(0x94a3b8, 0.3, 0.8), [1.58, 0.86, s * 0.44], false)
    );
  }

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    flame,
    tireRingMat,
    brakeGlowMat,
    damagePivots: {
      rearAero: rallyRearAeroPivot,
      lightPod: rallyLightPodPivot,
      mudflaps: rallyMudflapsPivot,
      windshieldCrack,
      headlightMats: [headlightMat],
      ...proceduralWheelDamagePivots(frontLeftSteer, frontRightSteer, flWheel, frWheel, rlWheel, rrWheel),
    },
  };
}

/** Sculpted cover, louvres, and rear aero, shared by the code-built and GLB F1 cars. */
export function addF1RearKit(
  root: THREE.Object3D,
  coverMat: THREE.Material,
  carbonMat: THREE.Material,
  intakeMat: THREE.Material
): void {
  // Coke-bottle cover: full behind the airbox, pinched tight over the gearbox
  const engineCover = buildLoftedCarMesh(
    [
      { x: -2.2, y0: 0.36, yB: 0.46, yT: 0.52, w0: 0.06, wB: 0.07, wT: 0.04, crown: 0.01 },
      { x: -1.65, y0: 0.26, yB: 0.47, yT: 0.58, w0: 0.14, wB: 0.12, wT: 0.06, crown: 0.02 },
      { x: -1.05, y0: 0.24, yB: 0.5, yT: 0.69, w0: 0.34, wB: 0.27, wT: 0.11, crown: 0.03 },
      { x: -0.3, y0: 0.24, yB: 0.57, yT: 0.78, w0: 0.38, wB: 0.33, wT: 0.17, crown: 0.03 },
    ],
    coverMat,
    6
  );
  // Cooling louvres along each flank
  for (const side of [-1, 1]) {
    for (let n = 0; n < 4; n++) {
      const x = -0.75 - n * 0.16;
      const gill = MeshBuilder.createBox(0.05, 0.11, 0.012, intakeMat, [x, 0.5 - n * 0.008, side * (0.305 - n * 0.033)], false);
      gill.rotation.z = -0.35;
      gill.rotation.y = -side * 0.2;
      root.add(gill);
    }
  }
  root.add(engineCover);

  // 9. Rear aero: actuator pod, and lower beam element
  root.add(
    MeshBuilder.createBox(0.2, 0.07, 0.09, carbonMat, [-2.32, 1.07, 0], false),
    MeshBuilder.createBox(0.18, 0.028, 1.12, carbonMat, [-2.3, 0.64, 0], false)
  );

}

interface HyperShape {
  nose: number;
  pod: number;
  cut: number;
  cabW: number;
  cabFront: number;
  cabRear: number;
  roofY: number;
  finY: number;
  lamp:
    | "bars"
    | "quad"
    | "vertical"
    | "hook"
    | "slash"
    | "claw"
    | "triangle"
    | "why"
    | "jewel"
    | "ell"
    | "twoline";
  tip?: number;
  wingY?: number;
  biplane?: boolean;
  chisel?: boolean;
  wedge?: boolean;
  kidneys?: boolean;
  tunnels?: boolean;
  bowAmt?: number;
  slimBacking?: boolean;
}

const ENDURANCE_SHAPES: Record<string, HyperShape> = {
  ferrari_499p: { nose: 0.16, pod: 0.69, cut: 0.12, cabW: 0.42, cabFront: 0.72, cabRear: 0.34, roofY: 1.06, finY: 1.10, lamp: "bars", biplane: true, tip: 0.13, bowAmt: 0.34 },
  porsche_963: { nose: 0.34, pod: 0.82, cut: 0.08, cabW: 0.45, cabFront: 0.70, cabRear: 0.34, roofY: 1.07, finY: 1.17, lamp: "quad", bowAmt: 0.22, slimBacking: true },
  cadillac_v_series_r: { nose: 0.24, pod: 0.75, cut: 0.18, cabW: 0.44, cabFront: 0.71, cabRear: 0.34, roofY: 1.07, finY: 1.10, lamp: "vertical", tip: 0.14, chisel: true, bowAmt: 0.62 },
  bmw_m_hybrid_v8: { nose: 0.42, pod: 0.76, cut: 0.10, cabW: 0.45, cabFront: 0.70, cabRear: 0.33, roofY: 1.08, finY: 1.10, lamp: "hook", kidneys: true, bowAmt: 0.16, slimBacking: true },
  toyota_gr010: { nose: 0.46, pod: 0.73, cut: 0.16, cabW: 0.43, cabFront: 0.72, cabRear: 0.35, roofY: 1.06, finY: 1.10, lamp: "slash", bowAmt: 0.24 },
  peugeot_9x8: { nose: 0.15, pod: 0.62, cut: 0.10, cabW: 0.42, cabFront: 0.74, cabRear: 0.30, roofY: 1.03, finY: 0.95, lamp: "claw", wingY: 0.80, tip: 0.11, wedge: true, bowAmt: 0.46 },
  alpine_a424: { nose: 0.28, pod: 0.73, cut: 0.15, cabW: 0.43, cabFront: 0.71, cabRear: 0.33, roofY: 1.07, finY: 1.12, lamp: "triangle", bowAmt: 0.42 },
  lamborghini_sc63: { nose: 0.18, pod: 0.71, cut: 0.17, cabW: 0.43, cabFront: 0.72, cabRear: 0.34, roofY: 1.05, finY: 1.10, lamp: "why", tip: 0.12, chisel: true, bowAmt: 0.66 },
  acura_arx06: { nose: 0.36, pod: 0.75, cut: 0.22, cabW: 0.42, cabFront: 0.71, cabRear: 0.34, roofY: 1.06, finY: 1.11, lamp: "jewel", bowAmt: 0.38, slimBacking: true },
  aston_valkyrie_lmh: { nose: 0.28, pod: 0.78, cut: 0.24, cabW: 0.30, cabFront: 0.73, cabRear: 0.36, roofY: 1.07, finY: 1.09, lamp: "ell", tunnels: true, bowAmt: 0.28 },
  genesis_gmr001: { nose: 0.30, pod: 0.76, cut: 0.12, cabW: 0.44, cabFront: 0.72, cabRear: 0.32, roofY: 1.07, finY: 1.08, lamp: "twoline", bowAmt: 0.26, slimBacking: true },
};

function resolveHyperModelId(spec: CarTeamSpec): string {
  const fromRoster = HYPER_TEAMS[spec.id]?.model;
  const key = `${spec.carCode ?? ""} ${spec.teamName ?? ""}`.toLowerCase();
  if (key.includes("499p") || key.includes("ferrari")) return "ferrari_499p";
  if (key.includes("963") || key.includes("porsche")) return "porsche_963";
  if (key.includes("cadillac") || key.includes("v-series")) return "cadillac_v_series_r";
  if (key.includes("bmw") || key.includes("m hybrid")) return "bmw_m_hybrid_v8";
  if (key.includes("toyota") || key.includes("gr010")) return "toyota_gr010";
  if (key.includes("peugeot") || key.includes("9x8")) return "peugeot_9x8";
  if (key.includes("alpine") || key.includes("a424")) return "alpine_a424";
  if (key.includes("lamborghini") || key.includes("sc63")) return "lamborghini_sc63";
  if (key.includes("acura") || key.includes("arx")) return "acura_arx06";
  if (key.includes("valkyrie") || key.includes("aston")) return "aston_valkyrie_lmh";
  if (key.includes("genesis") || key.includes("gmr")) return "genesis_gmr001";
  return fromRoster ?? "ferrari_499p";
}

function applyHyperAtlasUvs(
  mesh: THREE.Mesh,
  halfL: number,
  hw: number,
  xOff = 0,
  yOff = 0,
  zOff = 0
): void {
  const geom = mesh.geometry;
  if (!geom.attributes.normal) geom.computeVertexNormals();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const norm = geom.attributes.normal as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  const L = Math.max(0.001, halfL * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) + xOff;
    const py = pos.getY(i) + yOff;
    const pz = pos.getZ(i) + zOff;
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const uNorm = Math.max(0, Math.min(1, (px + halfL) / L));
    if (ny < 0.35 && nz > 0.72 && Math.abs(px) < halfL - 0.35) {
      if (pz >= 0) {
        uvs[i * 2] = uNorm;
        uvs[i * 2 + 1] = 1 - (0.25 + Math.max(0, Math.min(1, py / 1.5)) * 0.25);
      } else {
        uvs[i * 2] = 1 - uNorm;
        uvs[i * 2 + 1] = 1 - Math.max(0, Math.min(1, py / 1.5)) * 0.25;
      }
    } else {
      const zNorm = Math.max(-1, Math.min(1, -pz / hw));
      uvs[i * 2] = uNorm;
      uvs[i * 2 + 1] = 1 - (0.5 + (zNorm * 0.5 + 0.5) * 0.5);
    }
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

function addLedSegment(
  parent: THREE.Object3D,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  thickness: number,
  height: number,
  mat: THREE.Material
): THREE.Mesh {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.max(0.01, Math.hypot(dx, dy, dz));
  const mesh = MeshBuilder.createBox(
    len,
    height,
    thickness,
    mat,
    [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5],
    false
  );
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
  parent.add(mesh);
  return mesh;
}

function buildEnduranceModel(
  root: THREE.Group,
  spec: CarTeamSpec,
  mats: MaterialLibrary
): F1CarRig {
  // 1:1 procedural twin of blender/vehicle_hyper.py for all 11 LMH / LMDh Hypercars
  const modelId = resolveHyperModelId(spec);
  const shape = ENDURANCE_SHAPES[modelId] ?? ENDURANCE_SHAPES.ferrari_499p;
  const L = 5.0;
  const halfL = L * 0.5;
  const hw = 1.0;
  const wbHalf = 3.148 * 0.5; // ±1.574m matching endurance.json
  const rh = 0.05;
  const tip = shape.tip ?? 0.26;
  const bowAmt = shape.bowAmt ?? 0.28;
  const xAt = (t: number) => -halfL + L * t;

  const paintMat =
    typeof document !== "undefined"
      ? new THREE.MeshStandardMaterial({
          map: hyperLiveryTexture(spec),
          color: 0xffffff,
          roughness: 0.18,
          metalness: 0.38,
          envMapIntensity: 1.25,
        })
      : getCarPaintMat(spec, mats);
  const solidPrimaryMat = mats.standard(spec.primaryHex, 0.22, 0.36);
  const accentMat = mats.standard(spec.accentHex, 0.24, 0.42);
  const carbonMat = mats.standard(0x14171d, 0.38, 0.25);
  const darkMat = mats.standard(0x090b10, 0.65, 0.12);
  const smokeMat = mats.standard(0x0f1116, 0.35, 0.2);
  const bannerMat = mats.standard(0x050608, 0.25, 0.1);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x09101c,
    roughness: 0.05,
    metalness: 0.58,
    transparent: true,
    opacity: 0.86,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x36363a,
    emissive: 0xff3b00,
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.72,
  });
  const rainLightMat = new THREE.MeshStandardMaterial({
    color: 0x3a0505,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.6,
  });

  // 1. Sculpted central monocoque hull (low nose / wedge nose / chisel keel parity)
  const hullStations: CarStation[] = [
    { x: -halfL + 0.04, y0: rh + 0.08, yB: 0.34, yT: 0.50, w0: 0.72, wB: 0.88, wT: 0.56, crown: 0.02 },
    { x: xAt(0.16), y0: rh + 0.04, yB: 0.40, yT: 0.61, w0: 0.84, wB: 0.96, wT: 0.70, crown: 0.02 },
    { x: xAt(0.32), y0: rh + 0.04, yB: 0.42, yT: 0.66, w0: 0.80, wB: 0.94, wT: 0.66, crown: 0.03 },
    { x: xAt(0.50), y0: rh + 0.05, yB: 0.38, yT: shape.tunnels ? 0.56 : 0.60, w0: Math.max(0.58, 0.92 - shape.cut), wB: Math.max(0.68, 0.93 - shape.cut * 0.5), wT: 0.64, crown: 0.03 },
    { x: xAt(0.68), y0: rh + 0.04, yB: 0.36, yT: 0.55, w0: 0.82, wB: 0.94, wT: 0.62, crown: 0.02 },
    { x: xAt(0.84), y0: rh + 0.04, yB: 0.30, yT: shape.wedge ? 0.36 : 0.45, w0: 0.82, wB: 0.88, wT: 0.56, crown: 0.01 },
    { x: halfL - (shape.chisel ? 0.01 : 0.06), y0: rh + 0.04, yB: Math.max(rh + 0.12, shape.nose * 0.72), yT: shape.nose + 0.04, w0: shape.chisel ? 0.36 : 0.74, wB: shape.chisel ? 0.46 : 0.82, wT: shape.chisel ? 0.28 : 0.58, crown: shape.chisel ? 0.05 : 0.01 },
  ];
  const hullMesh = buildLoftedCarMesh(hullStations, paintMat, 4, "none");
  applyHyperAtlasUvs(hullMesh, halfL, hw);
  root.add(hullMesh);

  // 2. Sculpted raised left & right wheel pods (exact manufacturer pod height & sidepod undercut)
  const podStations: CarStation[] = [
    { x: -halfL + 0.06, y0: rh + 0.10, yB: 0.48, yT: 0.74, w0: 0.22, wB: 0.28, wT: 0.19, crown: 0.02 },
    { x: -wbHalf, y0: rh + 0.05, yB: 0.54, yT: 0.84, w0: 0.26, wB: 0.32, wT: 0.21, crown: 0.025 },
    { x: xAt(0.42), y0: rh + 0.06, yB: 0.38, yT: 0.60, w0: 0.20, wB: 0.26, wT: 0.18, crown: 0.02 },
    { x: xAt(0.56), y0: rh + 0.07, yB: 0.36, yT: 0.56, w0: Math.max(0.14, 0.24 - shape.cut * 0.3), wB: 0.25, wT: 0.17, crown: 0.02 },
    { x: wbHalf, y0: rh + 0.05, yB: 0.50, yT: shape.pod, w0: 0.26, wB: 0.32, wT: 0.22, crown: 0.025 },
    { x: xAt(0.90), y0: rh + 0.05, yB: 0.36, yT: Math.max(0.26, shape.pod - 0.17), w0: 0.24, wB: 0.28, wT: 0.18, crown: 0.015 },
    { x: halfL - Math.min(0.42, bowAmt * 0.72), y0: rh + 0.05, yB: Math.max(rh + 0.10, tip + 0.06), yT: Math.max(rh + 0.16, tip + 0.16), w0: 0.19, wB: 0.22, wT: 0.15, crown: 0.01 },
  ];
  for (const side of [-1, 1]) {
    const pod = buildLoftedCarMesh(podStations, paintMat, 4, "none");
    pod.position.z = side * 0.69;
    pod.updateMatrixWorld();
    // Apply world-aligned Hypercar atlas UVs in car space (offset z by side * 0.69)
    const g = pod.geometry;
    g.translate(0, 0, side * 0.69);
    pod.position.z = 0;
    applyHyperAtlasUvs(pod, halfL, hw);
    root.add(pod);

    // Sidepod undercut floor intake / open Venturi tunnel strakes
    root.add(
      MeshBuilder.createBox(
        1.15,
        shape.tunnels ? 0.22 : 0.14,
        shape.tunnels ? 0.20 : 0.14,
        darkMat,
        [xAt(0.50), rh + 0.20, side * (shape.tunnels ? 0.72 : 0.88)],
        false
      )
    );
    // FIA wheel-arch safety louvres behind front wheel & channel vents behind them
    for (let j = 0; j < 4; j++) {
      const lx = wbHalf - 0.18 + j * 0.085;
      const louvre = MeshBuilder.createBox(0.036, 0.016, 0.22, carbonMat, [lx, shape.pod - 0.01, side * 0.73], false);
      louvre.rotation.y = side * 0.16;
      root.add(louvre);
    }
    root.add(MeshBuilder.createBox(0.50, 0.025, 0.16, darkMat, [xAt(0.61), 0.56, side * 0.46], false));
    if (shape.lamp === "why") {
      // Lamborghini SC63 NACA side ducts
      root.add(MeshBuilder.createBox(0.38, 0.025, 0.16, darkMat, [xAt(0.46), 0.58, side * 0.68], false));
    }
  }

  // Optional chisel center nose keel (Cadillac V-Series.R & Lamborghini SC63)
  if (shape.chisel) {
    const keel = MeshBuilder.createBox(0.58, 0.12, 0.06, carbonMat, [halfL - 0.26, rh + 0.18, 0], false);
    root.add(keel);
  }

  // 3. Front splitter (detachable local pivot), underfloor & rear diffuser
  const endFrontAeroPivot = new THREE.Group();
  endFrontAeroPivot.name = "DamagePivot_FrontAero";
  endFrontAeroPivot.add(MeshBuilder.createBox(0.56, 0.028, 1.88, carbonMat, [halfL - 0.24, rh + 0.015, 0]));
  root.add(endFrontAeroPivot);
  root.add(
    MeshBuilder.createBox(L * 0.74, 0.024, 1.72, carbonMat, [0, rh + 0.008, 0]),
    MeshBuilder.createBox(0.68, 0.20, 1.48, darkMat, [-halfL + 0.34, rh + 0.14, 0])
  );
  for (const dz of [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66]) {
    root.add(MeshBuilder.createBox(0.66, 0.18, 0.016, carbonMat, [-halfL + 0.30, rh + 0.15, dz], false));
  }

  // 4. BMW M Hybrid V8 illuminated twin vertical kidney grilles
  if (shape.kidneys) {
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.08, 0.24, 0.26, darkMat, [halfL - 0.09, 0.27, side * 0.18], false),
        MeshBuilder.createBox(0.07, 0.25, 0.024, headlightMat, [halfL - 0.07, 0.27, side * 0.055], false),
        MeshBuilder.createBox(0.07, 0.25, 0.024, headlightMat, [halfL - 0.07, 0.27, side * 0.305], false),
        MeshBuilder.createBox(0.07, 0.024, 0.26, headlightMat, [halfL - 0.07, 0.39, side * 0.18], false),
        MeshBuilder.createBox(0.07, 0.024, 0.26, headlightMat, [halfL - 0.07, 0.15, side * 0.18], false)
      );
      for (const zOff of [0.11, 0.18, 0.25]) {
        root.add(MeshBuilder.createBox(0.06, 0.19, 0.012, carbonMat, [halfL - 0.075, 0.27, side * zOff], false));
      }
    }
  }

  // 5. All 11 manufacturer LED headlight signatures on the front face of each wheel pod
  const lx = xAt(0.905) - Math.min(0.18, bowAmt * 0.28);
  const ly = shape.pod - 0.24;
  const lzBase = 0.68;
  for (const side of [-1, 1]) {
    const cz = side * lzBase;
    const housingMat = shape.slimBacking ? smokeMat : carbonMat;
    if (!shape.slimBacking) {
      root.add(MeshBuilder.createBox(0.28, 0.06, 0.30, housingMat, [lx + 0.03, ly - 0.01, cz], false));
    }
    const addSig = (u1: number, s1: number, u2: number, s2: number, th = 0.036, h = 0.034) => {
      const y1 = ly + u1 * 0.24;
      const y2 = ly + u2 * 0.24;
      addLedSegment(
        root,
        lx + 0.08 + u1 * 0.55,
        Math.max(rh + 0.16, y1),
        cz + side * s1,
        lx + 0.08 + u2 * 0.55,
        Math.max(rh + 0.16, y2),
        cz + side * s2,
        th,
        h,
        headlightMat
      );
    };
    if (shape.lamp === "bars") {
      addSig(0.06, -0.14, 0.06, 0.14);
      addSig(-0.08, -0.14, -0.08, 0.14);
    } else if (shape.lamp === "quad") {
      for (const u of [-0.10, 0.08]) {
        for (const s of [-0.09, 0.09]) {
          addSig(u, s, u + 0.05, s, 0.065, 0.042);
        }
      }
    } else if (shape.lamp === "vertical") {
      addSig(-0.18, -0.04, 0.18, -0.04, 0.042, 0.05);
      addSig(-0.16, 0.07, 0.12, 0.07, 0.034, 0.042);
    } else if (shape.lamp === "hook") {
      addSig(0.08, -0.14, 0.08, 0.11);
      addSig(0.08, 0.11, -0.12, 0.15);
    } else if (shape.lamp === "slash") {
      addSig(0.10, -0.16, -0.06, 0.14, 0.04);
    } else if (shape.lamp === "claw") {
      for (const s of [-0.12, -0.02, 0.08]) {
        addSig(0.12, s, -0.12, s + 0.06, 0.032, 0.038);
      }
    } else if (shape.lamp === "triangle") {
      for (const o of [-0.12, 0, 0.12]) {
        root.add(MeshBuilder.createBox(0.08, 0.05, 0.06, headlightMat, [lx + 0.08, ly + o * 0.18, cz + side * o], false));
      }
    } else if (shape.lamp === "why") {
      addSig(0, 0, 0.16, 0, 0.036);
      addSig(0, 0, -0.12, -0.09, 0.032);
      addSig(0, 0, -0.12, 0.09, 0.032);
    } else if (shape.lamp === "jewel") {
      for (const s of [-0.13, -0.05, 0.03, 0.11]) {
        addSig(0.03 - s * 0.18, s, 0.03 - (s + 0.04) * 0.18, s + 0.04, 0.038, 0.042);
      }
    } else if (shape.lamp === "ell") {
      addSig(0.13, -0.05, -0.14, -0.05, 0.036);
      addSig(-0.14, -0.05, -0.14, 0.13, 0.036);
    } else if (shape.lamp === "twoline") {
      for (const s of [-0.05, 0.06]) {
        addSig(0.14, s, -0.34, s + 0.05, 0.034, 0.036);
      }
    }
  }

  // 6. Narrow teardrop cockpit canopy, painted roof spine, sun strip, roof scoop & mirrors
  const xCanRear = xAt(shape.cabRear);
  const xCanFront = xAt(shape.cabFront);
  const canMid = (xCanRear + xCanFront) * 0.5;
  const canopyMesh = buildLoftedCarMesh(
    [
      { x: xCanRear, y0: 0.56, yB: 0.72, yT: 0.84, w0: shape.cabW * 0.50, wB: shape.cabW * 0.42, wT: shape.cabW * 0.22, crown: 0.02 },
      { x: xCanRear + (xCanFront - xCanRear) * 0.42, y0: 0.54, yB: 0.84, yT: shape.roofY, w0: shape.cabW * 1.0, wB: shape.cabW * 0.88, wT: shape.cabW * 0.62, crown: 0.02 },
      { x: xCanRear + (xCanFront - xCanRear) * 0.66, y0: 0.52, yB: 0.84, yT: shape.roofY, w0: shape.cabW * 1.02, wB: shape.cabW * 0.86, wT: shape.cabW * 0.58, crown: 0.02 },
      { x: xCanFront, y0: 0.48, yB: 0.60, yT: 0.68, w0: shape.cabW * 0.68, wB: shape.cabW * 0.56, wT: shape.cabW * 0.34, crown: 0.01 },
    ],
    glassMat,
    4
  );
  root.add(canopyMesh);

  // Painted roof spine + windshield sun banner + roof airbox scoop
  const roofSpine = MeshBuilder.createBox(
    (xCanFront - xCanRear) * 0.48,
    0.04,
    shape.cabW * 1.12,
    paintMat,
    [canMid - 0.08, shape.roofY + 0.01, 0],
    false
  );
  applyHyperAtlasUvs(roofSpine, halfL, hw, canMid - 0.08, shape.roofY + 0.01, 0);
  root.add(roofSpine);
  root.add(
    MeshBuilder.createBox(0.18, 0.025, shape.cabW * 1.16, bannerMat, [canMid + 0.34, shape.roofY - 0.02, 0], false),
    MeshBuilder.createBox(0.42, 0.09, modelId === "cadillac_v_series_r" ? 0.30 : 0.22, carbonMat, [canMid - 0.14, shape.roofY + 0.055, 0], false),
    MeshBuilder.createBox(0.02, 0.06, modelId === "cadillac_v_series_r" ? 0.22 : 0.17, darkMat, [canMid + 0.075, shape.roofY + 0.055, 0], false)
  );
  for (const side of [-1, 1]) {
    const mz = side * (shape.cabW + 0.24);
    const my = 0.72;
    root.add(
      MeshBuilder.createBox(0.12, 0.075, 0.16, accentMat, [xAt(0.685), my, mz], false),
      MeshBuilder.createBox(0.05, 0.028, 0.22, carbonMat, [xAt(0.685), my - 0.03, side * (shape.cabW + 0.10)], false)
    );
  }

  // 7. Dorsal shark fin scaled to manufacturer height (low 0.95m Peugeot 9X8 -> tall 1.17m Porsche 963)
  const wingY = shape.wingY ?? 1.02;
  const finTop = Math.min(shape.finY, wingY + 0.16);
  const finRearX = -halfL + 0.26;
  const finFrontX = canMid - 0.32;
  const finLen = Math.max(0.9, finFrontX - finRearX);
  const finCenterY = 0.60 + (finTop - 0.60) * 0.5;
  const finHeight = Math.max(0.18, finTop - 0.58);
  root.add(
    MeshBuilder.createBox(finLen, finHeight, 0.026, carbonMat, [(finRearX + finFrontX) * 0.5, finCenterY, 0]),
    MeshBuilder.createBox(finLen * 0.96, 0.04, 0.032, accentMat, [(finRearX + finFrontX) * 0.5, finTop - 0.01, 0], false)
  );

  // 8. Taillights (Lamborghini SC63 Y-signature vs full-width LMH LED bar) + FIA rain light
  if (modelId === "lamborghini_sc63") {
    for (const side of [-1, 1]) {
      const bz = side * 0.68;
      addLedSegment(root, -halfL - 0.02, 0.56, bz, -halfL - 0.02, 0.63, bz - side * 0.14, 0.032, 0.032, tailMat);
      addLedSegment(root, -halfL - 0.02, 0.56, bz, -halfL - 0.02, 0.56, bz + side * 0.14, 0.032, 0.032, tailMat);
      addLedSegment(root, -halfL - 0.02, 0.56, bz, -halfL - 0.02, 0.48, bz - side * 0.05, 0.032, 0.032, tailMat);
    }
  } else {
    root.add(MeshBuilder.createBox(0.04, 0.036, 1.72, tailMat, [-halfL - 0.015, 0.62, 0], false));
  }
  root.add(MeshBuilder.createBox(0.04, 0.075, 0.11, rainLightMat, [-halfL - 0.025, 0.38, 0], false));

  // 9. Rear wing (`DamagePivot_RearAero`) — Peugeot 9X8 low wing, Ferrari 499P biplane & arched bridges
  const wx = -halfL + 0.16;
  const span = hw * 1.80;
  const endRearAeroPivot = new THREE.Group();
  endRearAeroPivot.name = "DamagePivot_RearAero";
  endRearAeroPivot.add(
    MeshBuilder.createBox(0.30, 0.04, span, carbonMat, [wx + 0.04, wingY, 0]),
    MeshBuilder.createBox(0.08, Math.max(0.24, wingY - 0.55), 0.038, carbonMat, [wx + 0.18, wingY - Math.max(0.12, (wingY - 0.55) * 0.5), -0.32]),
    MeshBuilder.createBox(0.08, Math.max(0.24, wingY - 0.55), 0.038, carbonMat, [wx + 0.18, wingY - Math.max(0.12, (wingY - 0.55) * 0.5), 0.32]),
    MeshBuilder.createBox(0.38, shape.biplane ? 0.38 : 0.30, 0.026, solidPrimaryMat, [wx, wingY + (shape.biplane ? 0.04 : -0.02), -span * 0.5], false),
    MeshBuilder.createBox(0.38, shape.biplane ? 0.38 : 0.30, 0.026, solidPrimaryMat, [wx, wingY + (shape.biplane ? 0.04 : -0.02), span * 0.5], false)
  );
  if (shape.biplane) {
    endRearAeroPivot.add(MeshBuilder.createBox(0.20, 0.036, span, carbonMat, [wx - 0.06, wingY + 0.15, 0]));
    for (const side of [-1, 1]) {
      endRearAeroPivot.add(MeshBuilder.createBox(0.22, 0.046, 0.08, accentMat, [wx + 0.12, wingY - 0.24, side * 0.68], false));
    }
  }
  const drsFlap = new THREE.Group();
  drsFlap.position.set(wx - 0.10, wingY + 0.055, 0);
  const drsBlade = MeshBuilder.createBox(0.16, 0.032, span - 0.06, carbonMat, [0, 0, 0]);
  drsBlade.rotation.z = 0.22;
  drsFlap.add(drsBlade);
  endRearAeroPivot.add(drsFlap);
  root.add(endRearAeroPivot);

  const flame = MeshBuilder.createCone(
    0.16,
    0.9,
    8,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    [-halfL - 0.12, 0.32, 0],
    Math.PI / 2,
    false
  );
  flame.visible = false;
  root.add(flame);

  const tireRingMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.85, metalness: 0.05 });
  const addDisc = (w: THREE.Group, zSign: number) => {
    const disc = MeshBuilder.createCylinder(0.19, 0.19, 0.04, 14, brakeGlowMat, [0, 0, zSign * 0.06], Math.PI / 2, false);
    w.add(disc);
  };

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(wbHalf, 0.355, -0.84);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats, 0.355, 0.34, true);
  addDisc(flWheel, -1);
  frontLeftSteer.add(flWheel);
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(wbHalf, 0.355, 0.84);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats, 0.355, 0.34, true);
  addDisc(frWheel, 1);
  frontRightSteer.add(frWheel);
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats, 0.355, 0.36, true);
  rlWheel.position.set(-wbHalf, 0.355, -0.84);
  addDisc(rlWheel, -1);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats, 0.355, 0.36, true);
  rrWheel.position.set(-wbHalf, 0.355, 0.84);
  addDisc(rrWheel, 1);
  root.add(rrWheel);

  // Endurance WEC hardware parity: front-fender pressure-relief louvre slats & central wiper
  const wecCarbon = mats.standard(0x16191f, 0.44, 0.24);
  for (const s of [-1, 1]) {
    for (let li = 0; li < 4; li++) {
      root.add(MeshBuilder.createBox(0.05, 0.016, 0.24, wecCarbon, [wbHalf + 0.14 - li * 0.095, 0.74, s * 0.66], false));
    }
  }
  const wecWiper = MeshBuilder.createBox(0.32, 0.012, 0.016, wecCarbon, [0.58, 0.90, 0], false);
  wecWiper.rotation.z = -0.35;
  root.add(wecWiper);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    flame,
    tireRingMat,
    brakeGlowMat,
    rainLightMat,
    damagePivots: {
      frontAero: endFrontAeroPivot,
      rearAero: endRearAeroPivot,
      headlightMats: [headlightMat],
      ...proceduralWheelDamagePivots(frontLeftSteer, frontRightSteer, flWheel, frWheel, rlWheel, rrWheel),
    },
  };
}

export function buildF1CarModel(
  root: THREE.Group,
  spec: CarTeamSpec,
  isPlayer: boolean,
  mats: MaterialLibrary,
  vehicleClass: VehicleClass = "f1",
  seat?: 1 | 2
): F1CarRig {
  const rig = buildCarBody(root, spec, isPlayer, mats, vehicleClass, seat);
  addContactShadow(root);
  return rig;
}

function buildNascarModel(
  root: THREE.Group,
  spec: CarTeamSpec,
  mats: MaterialLibrary
): F1CarRig {
  // 1:1 2026 NASCAR Cup Series Next Gen procedural parity (4.912m x 1.996m x 1.280m, WB 2.794m)
  const L = 4.912;
  const W = 1.996;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const halfWb = 2.794 * 0.5;
  const wheelR = 0.355;

  const primaryMat = getCarPaintMat(spec, mats);
  const secondaryMat = mats.standard(spec.secondaryHex, 0.34, 0.30);
  const accentMat = mats.standard(spec.accentHex, 0.28, 0.35);
  const carbonMat = mats.standard(0x14171d, 0.46, 0.24);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.06,
    metalness: 0.28,
    transparent: true,
    opacity: 0.72,
  });
  const polySpoilerMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0505, emissive: 0xff1e1e, emissiveIntensity: 0.25, roughness: 0.25 });
  const decalMat = getNumberDecalMaterial(spec);

  // Continuous sculpted Next Gen stock-car body stations (w0/wB/wT for tumblehome & haunches)
  const stations: CarStation[] = [
    { x: -halfL, y0: 0.16, yB: 0.64, yT: 0.80, w0: halfW * 0.84, wB: halfW * 0.90, wT: halfW * 0.80 },
    { x: -halfL + 0.42, y0: 0.11, yB: 0.72, yT: 0.88, w0: halfW * 0.92, wB: halfW * 0.98, wT: halfW * 0.86 },
    { x: -halfWb, y0: 0.10, yB: 0.76, yT: 0.90, w0: halfW * 0.96, wB: halfW * 1.00, wT: halfW * 0.88 },
    { x: -0.55, y0: 0.10, yB: 0.74, yT: 0.90, w0: halfW * 0.92, wB: halfW * 0.96, wT: halfW * 0.82 },
    { x: 0.55, y0: 0.10, yB: 0.73, yT: 0.89, w0: halfW * 0.92, wB: halfW * 0.96, wT: halfW * 0.84 },
    { x: halfWb, y0: 0.11, yB: 0.70, yT: 0.85, w0: halfW * 0.96, wB: halfW * 1.00, wT: halfW * 0.88 },
    { x: halfL - 0.55, y0: 0.11, yB: 0.60, yT: 0.76, w0: halfW * 0.92, wB: halfW * 0.95, wT: halfW * 0.86 },
    { x: halfL - 0.16, y0: 0.12, yB: 0.50, yT: 0.65, w0: halfW * 0.86, wB: halfW * 0.89, wT: halfW * 0.82 },
    { x: halfL, y0: 0.14, yB: 0.42, yT: 0.54, w0: halfW * 0.78, wB: halfW * 0.82, wT: halfW * 0.74 },
  ];
  root.add(buildLoftedCarMesh(stations, primaryMat, 3));

  // Sealed carbon undertray + stepped front splitter + rear 7-strake diffuser
  root.add(
    MeshBuilder.createBox(L * 0.82, 0.04, W * 0.92, carbonMat, [0, 0.095, 0]),
    MeshBuilder.createBox(0.32, 0.028, W * 0.96, carbonMat, [halfL - 0.10, 0.088, 0]),
    MeshBuilder.createBox(0.12, 0.018, W * 0.90, carbonMat, [halfL + 0.02, 0.082, 0]),
    MeshBuilder.createBox(0.56, 0.12, W * 0.80, carbonMat, [-halfL + 0.28, 0.15, 0])
  );
  for (let i = -3; i <= 3; i++) {
    root.add(MeshBuilder.createBox(0.44, 0.14, 0.02, carbonMat, [-halfL + 0.18, 0.16, i * 0.22], false));
  }

  // Sculpted fastback greenhouse + painted roof crown + rear camera pod
  root.add(
    MeshBuilder.createBox(2.25, 0.34, W * 0.74, glassMat, [-0.26, 1.05, 0], false),
    MeshBuilder.createBox(1.16, 0.06, W * 0.66, primaryMat, [-0.18, 1.24, 0]),
    MeshBuilder.createBox(0.15, 0.05, 0.10, carbonMat, [-0.74, 1.29, 0]),
    // Hood radiator louvers
    MeshBuilder.createBox(0.40, 0.018, 0.18, carbonMat, [1.26, 0.83, -0.40], false),
    MeshBuilder.createBox(0.40, 0.018, 0.18, carbonMat, [1.26, 0.83, 0.40], false),
    // Center livery stripe + forward-shifted door numbers
    MeshBuilder.createBox(L * 0.86, 0.014, 0.24, accentMat, [0.05, 0.88, 0], false),
    MeshBuilder.createBox(0.62, 0.42, 0.02, decalMat, [0.44, 0.56, halfW * 0.96], false),
    MeshBuilder.createBox(0.62, 0.42, 0.02, decalMat, [0.44, 0.56, -halfW * 0.96], false)
  );

  // Split side-exit exhaust booms + flush decal headlights/taillights
  for (const s of [-1, 1]) {
    root.add(
      MeshBuilder.createBox(0.42, 0.06, 0.06, carbonMat, [-0.05, 0.17, s * (halfW - 0.015)], false),
      MeshBuilder.createBox(0.04, 0.12, 0.42, headlightMat, [halfL - 0.01, 0.48, s * 0.58], false),
      MeshBuilder.createBox(0.04, 0.11, 0.42, tailMat, [-halfL + 0.01, 0.66, s * 0.58], false)
    );
  }
  root.add(
    MeshBuilder.createBox(0.05, 0.20, 0.72, carbonMat, [halfL - 0.01, 0.30, 0], false),
    MeshBuilder.createBox(0.04, 0.16, W * 0.88, secondaryMat, [-halfL + 0.01, 0.34, 0], false)
  );

  // Clear polycarbonate rear decklid spoiler + aluminum brace + Next Gen hardware parity
  const spoilerPivot = new THREE.Group();
  spoilerPivot.position.set(-halfL + 0.07, 0.88, 0);
  spoilerPivot.add(
    MeshBuilder.createBox(0.04, 0.03, W * 0.88, carbonMat, [0, 0, 0]),
    MeshBuilder.createBox(0.02, 0.16, W * 0.88, polySpoilerMat, [0, 0.09, 0])
  );
  root.add(spoilerPivot);
  for (const s of [-1, 1]) {
    root.add(MeshBuilder.createBox(0.42, 0.02, 0.26, carbonMat, [halfL - 0.92, 0.77, s * 0.32], false));
  }
  root.add(MeshBuilder.createBox(0.18, 0.05, 0.08, carbonMat, [0.02, 1.30, 0], false));

  // 18" x 12" BBS forged aluminum center-lock wheels + yellow Goodyear Eagle ring
  const yellowRingMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 });
  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(halfWb, wheelR, -halfW + 0.14);
  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(halfWb, wheelR, halfW - 0.14);
  const flWheel = buildWheelAssembly(spec, true, true, yellowRingMat, mats, wheelR, 0.305, true);
  const frWheel = buildWheelAssembly(spec, true, false, yellowRingMat, mats, wheelR, 0.305, true);
  const rlWheel = buildWheelAssembly(spec, false, true, yellowRingMat, mats, wheelR, 0.305, true);
  const rrWheel = buildWheelAssembly(spec, false, false, yellowRingMat, mats, wheelR, 0.305, true);
  rlWheel.position.set(-halfWb, wheelR, -halfW + 0.14);
  rrWheel.position.set(-halfWb, wheelR, halfW - 0.14);
  frontLeftSteer.add(flWheel);
  frontRightSteer.add(frWheel);
  root.add(frontLeftSteer, frontRightSteer, rlWheel, rrWheel);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.45, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8c00, transparent: true, opacity: 0.0 })
  );
  flame.rotation.z = Math.PI / 2;
  flame.position.set(-0.32, 0.17, halfW - 0.02);
  root.add(flame);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap: spoilerPivot,
    flame,
    tireRingMat: yellowRingMat,
    tailLightMats: [tailMat],
    damagePivots: {
      rearAero: spoilerPivot,
      headlightMats: [headlightMat],
      ...proceduralWheelDamagePivots(frontLeftSteer, frontRightSteer, flWheel, frWheel, rlWheel, rrWheel),
    },
  };
}

function buildCarBody(
  root: THREE.Group,
  spec: CarTeamSpec,
  isPlayer: boolean,
  mats: MaterialLibrary,
  vehicleClass: VehicleClass = "f1",
  seat?: 1 | 2
): F1CarRig {
  const blenderRig = buildBlenderCarRig(root, vehicleClass, spec, isPlayer, seat);
  if (blenderRig) {
    return blenderRig;
  }
  if (vehicleClass === "endurance") {
    return buildEnduranceModel(root, spec, mats);
  }
  if (vehicleClass === "nascar") {
    return buildNascarModel(root, spec, mats);
  }
  if (vehicleClass === "gt" || vehicleClass === "rally") {
    return buildGtOrRallyModel(root, spec, vehicleClass, mats);
  }
  const regYear = getF1RegYear();
  const is2026 = regYear === 2026;
  const isAudi2026 = is2026 && spec.id === "hinwil";
  const accentHexEff = isAudi2026 ? 0xf22414 : spec.accentHex;
  const secondaryHexEff = isAudi2026 ? 0x0d0f13 : spec.secondaryHex;
  const f1Finish = getF1PaintFinish(spec.id, regYear);
  const primaryMat = new THREE.MeshStandardMaterial({
    map: f1LiveryTexture(spec, regYear),
    color: 0xffffff,
    roughness: f1Finish.roughness,
    metalness: f1Finish.metalness,
    envMapIntensity: f1Finish.envMapIntensity,
  });
  const solidPrimaryMat = mats.standard(f1Finish.color, f1Finish.roughness, f1Finish.metalness);
  const secondaryMat = mats.standard(secondaryHexEff, 0.35, 0.35);
  const accentMat = mats.standard(accentHexEff, 0.28, 0.35);
  const carbonMat = mats.standard(0x16191f, 0.44, 0.24);
  const intakeMat = mats.standard(0x0b0c10, 0.9, 0.05);
  const metalMat = mats.standard(0x94a3b8, 0.3, 0.8);
  const helmetMat = mats.standard(
    isPlayer ? 0xfacc15 : isAudi2026 ? 0xf22414 : spec.helmetHex,
    0.18,
    0.25
  );
  const visorMat = mats.standard(0x0f172a, 0.1, 0.9);
  const rainLightMat = new THREE.MeshStandardMaterial({ color: 0x3a0505, emissive: 0xff1e1e, emissiveIntensity: 0.6 });
  const decalMat = getNumberDecalMaterial(isAudi2026 ? { ...spec, primaryHex: f1Finish.color, accentHex: accentHexEff } : spec);

  // 1. FIA Ground-Effect Venturi Floor (2026: narrower 1.45m / 2.75m; 2025: 1.60m / 2.96m)
  const floorWidth = is2026 ? 1.45 : 1.60;
  const floorLen = is2026 ? 2.75 : 2.96;
  const edgeZ = floorWidth * 0.5 + 0.015;
  const axleX = is2026 ? 1.70 : 1.80;
  const xScale = is2026 ? 0.96 : 1.0;
  root.add(
    MeshBuilder.createBox(floorLen, 0.028, floorWidth, carbonMat, [-0.12, 0.072, 0]),
    MeshBuilder.createBox(0.40, 0.02, is2026 ? 0.40 : 0.44, carbonMat, [is2026 ? 1.32 : 1.44, 0.072, 0]), // Venturi bib / T-tray splitter
    MeshBuilder.createBox(is2026 ? 2.20 : 2.40, 0.012, 0.30, metalMat, [-0.12, 0.054, 0], false), // titanium skid plank
    MeshBuilder.createBox(0.54, 0.18, is2026 ? 0.88 : 0.96, carbonMat, [is2026 ? -2.02 : -2.12, 0.155, 0]) // rear diffuser tunnel
  );
  for (const side of [-1, 1]) {
    // Floor-edge wing strip
    root.add(
      MeshBuilder.createBox(is2026 ? 1.80 : 1.96, 0.016, 0.068, carbonMat, [-0.18, 0.088, side * edgeZ], false),
      MeshBuilder.createBox(is2026 ? 1.76 : 1.92, 0.012, 0.022, accentMat, [-0.18, 0.098, side * (edgeZ + 0.027)], false)
    );
    if (!is2026) {
      // 2025 tall flared outer Venturi entrance scythe fence + curled mid-floor scroll lip
      const scythe = MeshBuilder.createBox(0.58, 0.24, 0.014, carbonMat, [0.92, 0.19, side * 0.77], false);
      scythe.rotation.x = -side * 0.22;
      scythe.rotation.y = side * 0.12;
      const scrollLip = MeshBuilder.createBox(1.16, 0.036, 0.022, carbonMat, [-0.12, 0.115, side * (edgeZ + 0.01)], false);
      root.add(scythe, scrollLip);
    }
    // 3 forward Venturi intake fences per side (zero pre-2022 bargeboards)
    for (let fi = 0; fi < 3; fi++) {
      const fz = side * ((is2026 ? 0.33 : 0.36) + fi * (is2026 ? 0.16 : 0.18));
      root.add(MeshBuilder.createBox(0.36 - fi * 0.04, 0.16, 0.014, carbonMat, [(is2026 ? 1.00 : 1.08) - fi * 0.05, 0.15, fz], false));
    }
  }

  // 2. Sculpted 1:1 FIA Lofted Monocoque Tub & Nosecone (2026: ~5.40m / 1.90m; 2025: 5.62m / 2.00m)
  root.add(
    buildLoftedCarMesh(
      [
        { x: -1.85 * xScale, y0: 0.16, yB: 0.34, yT: 0.48, w0: 0.14, wB: 0.18, wT: 0.12, crown: 0.02 },
        { x: -1.10 * xScale, y0: 0.11, yB: 0.44, yT: 0.58, w0: 0.30, wB: 0.34, wT: 0.24, crown: 0.04 },
        { x: -0.25 * xScale, y0: 0.11, yB: 0.50, yT: 0.62, w0: 0.32, wB: 0.36, wT: 0.27, crown: 0.04 },
        { x: 0.85 * xScale, y0: 0.12, yB: 0.48, yT: 0.57, w0: 0.30, wB: 0.33, wT: 0.24, crown: 0.03 },
        { x: 1.80 * xScale, y0: 0.17, yB: 0.36, yT: 0.42, w0: 0.20, wB: 0.23, wT: 0.17, crown: 0.02 },
        { x: 2.52 * xScale, y0: 0.16, yB: 0.26, yT: 0.30, w0: 0.14, wB: 0.16, wT: 0.12, crown: 0.015 },
        { x: 2.94 * xScale, y0: 0.15, yB: 0.20, yT: 0.23, w0: 0.11, wB: 0.12, wT: 0.09, crown: 0.01 },
      ],
      primaryMat,
      4,
      "f1",
      [-2.52 * xScale, 2.96 * xScale]
    )
  );

  if (spec.id === "apex_rb") {
    // Broad bull-nose with yellow tip cap + red dorsal spine + dipped mainplane
    const nose = MeshBuilder.createBox(1.5, 0.25, 0.48, primaryMat, [1.85, 0.28, 0]);
    nose.rotation.z = -0.08;
    const tip = MeshBuilder.createBox(0.52, 0.15, 0.42, accentMat, [2.62, 0.19, 0]);
    tip.rotation.z = -0.12;
    const spine = MeshBuilder.createBox(1.3, 0.03, 0.12, secondaryMat, [1.82, 0.41, 0], false);
    spine.rotation.z = -0.08;
    root.add(nose, tip, spine);
  } else if (spec.id === "silver_arrow") {
    // Low needle nose reaching leading mainplane edge
    const nose = MeshBuilder.createBox(1.65, 0.2, 0.34, primaryMat, [1.9, 0.25, 0]);
    nose.rotation.z = -0.11;
    const tip = MeshBuilder.createBox(0.55, 0.11, 0.24, primaryMat, [2.72, 0.15, 0]);
    tip.rotation.z = -0.13;
    root.add(nose, tip);
  } else if (spec.id === "papaya") {
    // 3-panel chiseled wedge nose (carbon spine + dual papaya blades)
    const center = MeshBuilder.createBox(1.55, 0.23, 0.24, secondaryMat, [1.86, 0.27, 0]);
    center.rotation.z = -0.09;
    root.add(center);
    for (const side of [-1, 1]) {
      const blade = MeshBuilder.createBox(1.45, 0.2, 0.14, primaryMat, [1.82, 0.26, side * 0.18]);
      blade.rotation.z = -0.09;
      blade.rotation.y = side * 0.06;
      root.add(blade);
    }
  } else if (spec.id === "emerald") {
    // High flat pelican nose mounted on twin vertical carbon pylons
    const nose = MeshBuilder.createBox(1.6, 0.2, 0.42, primaryMat, [1.88, 0.33, 0]);
    nose.rotation.z = -0.05;
    root.add(
      nose,
      MeshBuilder.createBox(0.3, 0.2, 0.05, carbonMat, [2.46, 0.22, -0.12]),
      MeshBuilder.createBox(0.3, 0.2, 0.05, carbonMat, [2.46, 0.22, 0.12])
    );
  } else if (spec.id === "enstone") {
    // Wide spatulate pink nose tip + recessed S-duct slot
    const nose = MeshBuilder.createBox(1.52, 0.24, 0.46, primaryMat, [1.85, 0.27, 0]);
    nose.rotation.z = -0.09;
    const tip = MeshBuilder.createBox(0.55, 0.14, 0.46, accentMat, [2.62, 0.18, 0]);
    tip.rotation.z = -0.14;
    const sDuct = MeshBuilder.createBox(0.24, 0.03, 0.2, intakeMat, [1.45, 0.43, 0], false);
    root.add(nose, tip, sDuct);
  } else if (spec.id === "grove") {
    // Williams slim royal-blue low nose + bright cyan dorsal airbox stripe
    const nose = MeshBuilder.createBox(1.62, 0.21, 0.36, primaryMat, [1.88, 0.25, 0]);
    nose.rotation.z = -0.10;
    const tip = MeshBuilder.createBox(0.56, 0.12, 0.28, accentMat, [2.66, 0.16, 0]);
    tip.rotation.z = -0.13;
    const stripe = MeshBuilder.createBox(1.42, 0.03, 0.08, accentMat, [1.82, 0.38, 0], false);
    stripe.rotation.z = -0.10;
    root.add(nose, tip, stripe);
  } else if (spec.id === "faenza") {
    // Racing Bulls sculpted pearl-white nose + blue & crimson center flashes
    const nose = MeshBuilder.createBox(1.56, 0.24, 0.44, primaryMat, [1.86, 0.27, 0]);
    nose.rotation.z = -0.09;
    const tip = MeshBuilder.createBox(0.54, 0.14, 0.38, secondaryMat, [2.62, 0.18, 0]);
    tip.rotation.z = -0.13;
    const crest = MeshBuilder.createBox(1.12, 0.032, 0.12, accentMat, [1.92, 0.40, 0], false);
    crest.rotation.z = -0.09;
    root.add(nose, tip, crest);
  } else if (spec.id === "kannapolis") {
    // Haas crisp white/black/red twin-flank nose
    const nose = MeshBuilder.createBox(1.55, 0.23, 0.38, primaryMat, [1.86, 0.27, 0]);
    nose.rotation.z = -0.09;
    const tip = MeshBuilder.createBox(0.56, 0.14, 0.32, secondaryMat, [2.62, 0.18, 0]);
    tip.rotation.z = -0.13;
    for (const side of [-1, 1]) {
      const flank = MeshBuilder.createBox(1.30, 0.04, 0.045, accentMat, [1.84, 0.28, side * 0.21], false);
      flank.rotation.z = -0.09;
      root.add(flank);
    }
    root.add(nose, tip);
  } else if (spec.id === "hinwil") {
    // Sauber neon-green/black high-contrast wedge nose + aero cheeks
    const nose = MeshBuilder.createBox(1.58, 0.22, 0.40, secondaryMat, [1.86, 0.26, 0]);
    nose.rotation.z = -0.09;
    const tip = MeshBuilder.createBox(0.58, 0.13, 0.34, primaryMat, [2.64, 0.17, 0]);
    tip.rotation.z = -0.13;
    const vaneL = MeshBuilder.createBox(1.22, 0.045, 0.04, primaryMat, [1.88, 0.35, -0.18], false);
    const vaneR = MeshBuilder.createBox(1.22, 0.045, 0.04, primaryMat, [1.88, 0.35, 0.18], false);
    vaneL.rotation.z = -0.09;
    vaneR.rotation.z = -0.09;
    root.add(nose, tip, vaneL, vaneR);
  } else if (spec.id === "detroit") {
    // Cadillac metallic gold wide flat nose on twin carbon pylons
    const nose = MeshBuilder.createBox(1.60, 0.22, 0.46, primaryMat, [1.86, 0.31, 0]);
    nose.rotation.z = -0.06;
    const crest = MeshBuilder.createBox(1.26, 0.032, 0.14, secondaryMat, [1.84, 0.43, 0], false);
    crest.rotation.z = -0.06;
    root.add(
      nose,
      crest,
      MeshBuilder.createBox(0.32, 0.20, 0.05, carbonMat, [2.46, 0.21, -0.14]),
      MeshBuilder.createBox(0.32, 0.20, 0.05, carbonMat, [2.46, 0.21, 0.14])
    );
  } else {
    // "rossa": Tapered pointed Rosso Corsa nosecone reaching flap 2
    const nose = MeshBuilder.createBox(1.56, 0.23, 0.42, primaryMat, [1.86, 0.27, 0]);
    nose.rotation.z = -0.09;
    const tip = MeshBuilder.createBox(0.56, 0.14, 0.34, primaryMat, [2.62, 0.18, 0]);
    tip.rotation.z = -0.14;
    const spine = MeshBuilder.createBox(1.36, 0.028, 0.10, secondaryMat, [1.82, 0.40, 0], false);
    spine.rotation.z = -0.09;
    root.add(nose, tip, spine);
  }

  // Nose number decal plane (per-seat car number!)
  const noseDecal = MeshBuilder.createBox(0.38, 0.014, 0.25, decalMat, [2.16, 0.37, 0], false);
  noseDecal.rotation.z = -0.10;
  root.add(noseDecal);
  if (!is2026) {
    // 2025 twin lateral nose-side FOM camera pods
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.11, 0.026, 0.13, carbonMat, [1.98, 0.26, side * 0.20], false),
        MeshBuilder.createBox(0.06, 0.022, 0.022, carbonMat, [2.01, 0.26, side * 0.255], false)
      );
    }
  }

  // FIA Front Wing (detachable local pivot; 2026: 1.80m narrower 3-element; 2025: 2.00m 4-element)
  const fwSpan = is2026 ? 1.80 : 2.00;
  const fwBaseX = is2026 ? 2.74 : 2.88;
  const f1FrontAeroPivot = new THREE.Group();
  f1FrontAeroPivot.name = "DamagePivot_FrontAero";
  const fwMain = MeshBuilder.createBox(0.24, 0.028, fwSpan - 0.04, carbonMat, [fwBaseX, 0.105, 0]);
  const fwFlap1 = MeshBuilder.createBox(0.20, 0.026, fwSpan - 0.06, solidPrimaryMat, [fwBaseX - 0.16, 0.148, 0]);
  fwFlap1.rotation.z = 0.18;
  const fwFlap2 = MeshBuilder.createBox(0.18, 0.024, fwSpan - 0.08, is2026 ? accentMat : carbonMat, [fwBaseX - 0.30, 0.192, 0]);
  fwFlap2.rotation.z = 0.26;
  f1FrontAeroPivot.add(fwMain, fwFlap1, fwFlap2);
  if (!is2026) {
    const fwFlap3 = MeshBuilder.createBox(0.15, 0.022, fwSpan - 0.10, accentMat, [fwBaseX - 0.42, 0.238, 0]);
    fwFlap3.rotation.z = 0.34;
    f1FrontAeroPivot.add(fwFlap3);
  }

  for (const side of [-1, 1]) {
    const endplate = MeshBuilder.createExtrude(
      makeWingEndplateShape(),
      0.018,
      secondaryMat,
      [fwBaseX - 0.20, 0.09, side * (fwSpan * 0.5 - 0.02)]
    );
    endplate.scale.set(0.72, is2026 ? 0.68 : 0.62, 1);
    f1FrontAeroPivot.add(endplate);
    // Outwash diveplane canard (2025) / inboard footplate (2026)
    f1FrontAeroPivot.add(
      MeshBuilder.createBox(0.28, 0.014, 0.032, accentMat, [fwBaseX - 0.18, 0.21, side * (fwSpan * 0.5 + (is2026 ? -0.02 : 0.004))], false)
    );
  }
  root.add(f1FrontAeroPivot);

  // 3. Constructor-Specific Sidepods & Cooling Architecture
  for (const side of [-1, 1]) {
    const zPos = side * 0.54;
    if (spec.id === "silver_arrow") {
      // Zero-pod slim vertical inlets + twin bazooka cooling cannons
      root.add(
        MeshBuilder.createBox(1.15, 0.38, 0.24, carbonMat, [0.05, 0.32, side * 0.44]),
        MeshBuilder.createBox(0.1, 0.28, 0.16, intakeMat, [0.64, 0.33, side * 0.44], false),
        MeshBuilder.createCylinder(
          0.14,
          0.11,
          1.35,
          12,
          secondaryMat,
          [-0.95, 0.52, side * 0.28],
          0
        )
      );
      const bazooka = MeshBuilder.createBox(1.3, 0.04, 0.04, accentMat, [-0.9, 0.64, side * 0.28], false);
      root.add(bazooka);
    } else if (spec.id === "apex_rb") {
      // Overbite lip + open undercut cavity + steep downwash ramp
      root.add(
        MeshBuilder.createBox(0.32, 0.07, 0.44, primaryMat, [0.64, 0.48, zPos]),
        MeshBuilder.createBox(0.16, 0.2, 0.34, intakeMat, [0.56, 0.37, zPos], false)
      );
      const ramp = MeshBuilder.createBox(1.65, 0.32, 0.44, primaryMat, [-0.3, 0.34, zPos]);
      ramp.rotation.z = 0.11;
      const rear = MeshBuilder.createBox(0.85, 0.24, 0.32, secondaryMat, [-1.25, 0.26, side * 0.4]);
      rear.rotation.y = side * 0.2;
      root.add(ramp, rear);
    } else if (spec.id === "papaya") {
      // Waterslide channel pods: tall papaya outer ridge + sunken carbon inner channel
      root.add(
        MeshBuilder.createBox(1.65, 0.42, 0.14, primaryMat, [-0.18, 0.36, side * 0.69]),
        MeshBuilder.createBox(1.55, 0.24, 0.32, secondaryMat, [-0.22, 0.27, side * 0.48]),
        MeshBuilder.createBox(0.12, 0.22, 0.34, intakeMat, [0.64, 0.35, zPos], false),
        MeshBuilder.createBox(0.8, 0.04, 0.1, accentMat, [-0.55, 0.49, side * 0.62], false)
      );
    } else if (spec.id === "emerald") {
      // Canyon gulley sidepods with sharp raised outer walls
      root.add(
        MeshBuilder.createBox(1.7, 0.4, 0.16, primaryMat, [-0.2, 0.35, side * 0.68]),
        MeshBuilder.createBox(1.6, 0.22, 0.28, secondaryMat, [-0.2, 0.25, side * 0.48]),
        MeshBuilder.createBox(0.12, 0.24, 0.32, intakeMat, [0.64, 0.35, zPos], false)
      );
    } else if (spec.id === "enstone") {
      // Stepped boxy shoulder pods + upper cooling gills
      root.add(
        MeshBuilder.createBox(1.72, 0.4, 0.48, primaryMat, [-0.18, 0.34, zPos]),
        MeshBuilder.createBox(0.65, 0.04, 0.26, secondaryMat, [-0.25, 0.55, zPos], false),
        MeshBuilder.createBox(0.12, 0.24, 0.34, intakeMat, [0.66, 0.35, zPos], false)
      );
    } else {
      // "rossa": Wide sculpted bathtub pods + dark cooling trough louvres
      root.add(
        MeshBuilder.createBox(1.68, 0.39, 0.5, primaryMat, [-0.18, 0.33, zPos]),
        MeshBuilder.createBox(0.95, 0.04, 0.24, intakeMat, [-0.32, 0.53, zPos], false),
        MeshBuilder.createBox(0.95, 0.3, 0.34, carbonMat, [-1.25, 0.28, side * 0.42]),
        MeshBuilder.createBox(0.12, 0.24, 0.34, intakeMat, [0.64, 0.35, zPos], false)
      );
    }

    // Side mirrors
    const mirrorMat = spec.id === "enstone" ? accentMat : primaryMat;
    root.add(
      MeshBuilder.createBox(0.14, 0.08, 0.18, mirrorMat, [0.62, 0.62, side * 0.52]),
      MeshBuilder.createBox(0.06, 0.12, 0.18, carbonMat, [0.6, 0.55, side * 0.44])
    );
  }

  // 4. Engine Cover, Airbox Intake, T-Cam & Shark Fin
  const airboxWidth = spec.id === "enstone" ? 0.46 : spec.id === "silver_arrow" ? 0.4 : 0.32;
  const airboxMat = spec.id === "apex_rb" ? accentMat : primaryMat;
  const airbox = MeshBuilder.createBox(0.55, 0.28, airboxWidth, airboxMat, [-0.38, 0.78, 0]);
  const airboxHole = MeshBuilder.createBox(
    0.08,
    0.18,
    airboxWidth * 0.65,
    intakeMat,
    [-0.1, 0.78, 0],
    false
  );
  const tCamMat =
    spec.id === "apex_rb" || spec.id === "emerald" ? accentMat : carbonMat;
  const sharkFin = MeshBuilder.createExtrude(
    makeSharkFinShape(spec.id === "emerald"),
    0.03,
    spec.id === "emerald" ? primaryMat : secondaryMat,
    [-0.45, 0.56, -0.015]
  );

  root.add(
    airbox,
    airboxHole,
    MeshBuilder.createBox(0.06, 0.16, 0.06, carbonMat, [-0.32, 0.98, 0]),
    MeshBuilder.createBox(0.12, 0.05, 0.36, tCamMat, [-0.32, 1.07, 0]),
    sharkFin
  );

  // Side number decals on shark fin
  for (const side of [-1, 1]) {
    const finDecal = MeshBuilder.createBox(
      0.34,
      0.24,
      0.01,
      decalMat,
      [-0.95, 0.76, side * 0.035],
      false
    );
    root.add(finDecal);
  }

  if (spec.id === "rossa") {
    // Twin "viking horn" side winglets beside the airbox
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.16, 0.14, 0.03, accentMat, [-0.32, 0.9, side * 0.22], false)
      );
    }
  }

  // 5. Cockpit, Driver Helmet & Halo
  const haloMat =
    spec.id === "papaya"
      ? primaryMat
      : spec.id === "silver_arrow" || spec.id === "emerald"
        ? accentMat
        : carbonMat;
  root.add(
    MeshBuilder.createBox(0.75, 0.12, 0.48, intakeMat, [0.22, 0.53, 0], false),
    MeshBuilder.createSphere(0.22, helmetMat, [0.16, 0.68, 0]),
    MeshBuilder.createBox(0.16, 0.09, 0.26, visorMat, [0.32, 0.7, 0], false),
    MeshBuilder.createTorus(
      0.42,
      0.042,
      8,
      20,
      Math.PI,
      haloMat,
      [0.24, 0.74, 0],
      [Math.PI / 2, 0, -Math.PI / 2]
    ),
    (() => {
      const pillar = MeshBuilder.createBox(0.06, 0.28, 0.06, haloMat, [0.64, 0.63, 0]);
      pillar.rotation.z = -0.35;
      return pillar;
    })()
  );

  // 6. Exposed Double-Wishbone Suspension Arms (2026: 3.40m / ±1.70m; 2025: 3.60m / ±1.80m)
  for (const [ax, isFront] of [
    [axleX, true],
    [-axleX, false],
  ] as const) {
    for (const side of [-1, 1]) {
      const span = isFront ? (is2026 ? 0.58 : 0.62) : (is2026 ? 0.52 : 0.56);
      const zMid = side * (isFront ? (is2026 ? 0.49 : 0.52) : (is2026 ? 0.47 : 0.50));
      const upper = MeshBuilder.createBox(0.11, 0.028, span, carbonMat, [ax, 0.42, zMid]);
      const lower = MeshBuilder.createBox(0.11, 0.028, span, carbonMat, [ax, 0.26, zMid]);
      upper.rotation.y = side * (isFront ? -0.18 : 0.12);
      lower.rotation.y = side * (isFront ? -0.14 : 0.10);
      root.add(upper, lower);
    }
  }

  // 7. FIA Rear Wing (detachable local pivot; 2026: 1.00m no beam wing; 2025: 1.06m + beam wing)
  const rwSpan = is2026 ? 1.00 : 1.06;
  const rwX = is2026 ? -2.30 : -2.42;
  const f1RearAeroPivot = new THREE.Group();
  f1RearAeroPivot.name = "DamagePivot_RearAero";
  const rwMain = MeshBuilder.createBox(0.32, 0.042, rwSpan, carbonMat, [rwX, 0.88, 0]);
  rwMain.rotation.z = 0.14;
  f1RearAeroPivot.add(rwMain);

  if (spec.id === "rossa" || spec.id === "kannapolis") {
    for (const side of [-1, 1]) {
      f1RearAeroPivot.add(MeshBuilder.createBox(0.08, 0.40, 0.04, metalMat, [rwX + 0.06, 0.68, side * 0.18]));
    }
  } else {
    f1RearAeroPivot.add(MeshBuilder.createBox(0.08, 0.40, 0.06, metalMat, [rwX + 0.06, 0.68, 0]));
  }

  // Dual beam wing only on 2025 FIA cars (banned/removed in 2026!)
  if (!is2026) {
    root.add(
      MeshBuilder.createBox(0.18, 0.028, rwSpan - 0.14, carbonMat, [rwX + 0.08, 0.48, 0]),
      MeshBuilder.createBox(0.16, 0.026, rwSpan - 0.22, secondaryMat, [rwX - 0.06, 0.56, 0])
    );
  }

  // Rear crash structure & FIA rain light
  root.add(
    MeshBuilder.createBox(0.38, 0.16, 0.22, carbonMat, [rwX + 0.06, 0.34, 0]),
    MeshBuilder.createBox(0.04, 0.10, 0.075, rainLightMat, [rwX - 0.14, 0.34, 0], false)
  );

  for (const side of [-1, 1]) {
    const rwEnd = MeshBuilder.createExtrude(
      makeWingEndplateShape(),
      0.024,
      carbonMat,
      [rwX, 0.50, side * (rwSpan * 0.5) - 0.012]
    );
    rwEnd.scale.set(0.66, 1.18, 1);
    f1RearAeroPivot.add(rwEnd);
  }

  const drsFlap = new THREE.Group();
  drsFlap.position.set(rwX - 0.14, 1.00, 0); // trailing-edge hinge
  const drsMat = new THREE.MeshStandardMaterial({
    color: spec.id === "apex_rb" || spec.id === "emerald" || spec.id === "enstone" || spec.id === "hinwil" ? accentHexEff : secondaryHexEff,
    roughness: 0.25,
    metalness: 0.35,
  });
  const drsBlade = MeshBuilder.createBox(0.24, 0.038, rwSpan - 0.04, drsMat, [0.10, -0.052, 0]);
  drsBlade.rotation.z = -0.42;
  drsFlap.add(drsBlade);
  f1RearAeroPivot.add(drsFlap);
  root.add(f1RearAeroPivot);

  const flame = MeshBuilder.createCone(
    0.16,
    0.95,
    8,
    new THREE.MeshBasicMaterial({ color: 0xffaa22 }),
    [rwX - 0.36, 0.42, 0],
    Math.PI / 2,
    false
  );
  flame.visible = false;
  root.add(flame);

  // Dedicated per-car tire compound ring material (updated dynamically on pit stop)
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.38,
    metalness: 0.16,
  });

  // 8. Rigged 18-Inch Wheels (2026: 0.352m radius, 0.28m F / 0.375m R, open rims + in-wash boards; 2025: 0.36m, 0.305/0.405m)
  const wheelR = is2026 ? 0.352 : 0.36;
  const frontW = is2026 ? 0.28 : 0.305;
  const rearW = is2026 ? 0.375 : 0.405;
  const frontZ = is2026 ? 0.77 : 0.811;
  const rearZ = is2026 ? 0.74 : 0.78;
  const addOverWheelHood25 = (steerGroup: THREE.Group, inboardSign: number) => {
    const segA = MeshBuilder.createBox(0.18, 0.014, 0.15, carbonMat, [-0.17, wheelR + 0.016, inboardSign * 0.092], false);
    segA.rotation.z = 0.28;
    const segB = MeshBuilder.createBox(0.20, 0.014, 0.15, carbonMat, [0.02, wheelR + 0.032, inboardSign * 0.068], false);
    const segC = MeshBuilder.createBox(0.18, 0.014, 0.13, carbonMat, [0.19, wheelR + 0.010, inboardSign * 0.088], false);
    segC.rotation.z = -0.32;
    const stanchion = MeshBuilder.createBox(0.08, 0.26, 0.024, carbonMat, [-0.16, 0.16, inboardSign * (frontW * 0.5 + 0.028)], false);
    steerGroup.add(segA, segB, segC, stanchion);
  };
  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(axleX, wheelR, -frontZ);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats, wheelR, frontW, false, is2026);
  frontLeftSteer.add(flWheel);
  if (is2026) {
    frontLeftSteer.add(MeshBuilder.createBox(0.24, 0.34, 0.022, carbonMat, [-0.34, 0.06, 0.12]));
  } else {
    addOverWheelHood25(frontLeftSteer, 1);
  }
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(axleX, wheelR, frontZ);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats, wheelR, frontW, false, is2026);
  frontRightSteer.add(frWheel);
  if (is2026) {
    frontRightSteer.add(MeshBuilder.createBox(0.24, 0.34, 0.022, carbonMat, [-0.34, 0.06, -0.12]));
  } else {
    addOverWheelHood25(frontRightSteer, -1);
  }
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats, wheelR, rearW, false, is2026);
  rlWheel.position.set(-axleX, wheelR, -rearZ);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats, wheelR, rearW, false, is2026);
  rrWheel.position.set(-axleX, wheelR, rearZ);
  root.add(rrWheel);

  // 8b. Legal 2025/2026 Rear Diffuser Strakes, 2026 Multi-Slat WakeBoards, Floor Tyre-Squirt Gills,
  //     Cockpit Vortex Vanes, Curved Swan-Neck Pylon & Aero-Rake Pitot Mast
  for (const side of [-1, 1]) {
    for (const dz of [-0.28, 0.0, 0.28]) {
      root.add(MeshBuilder.createBox(0.48, 0.14, 0.018, carbonMat, [-2.18, 0.16, side * 0.12 + dz * 0.55], false));
    }
    const rod = MeshBuilder.createBox(0.035, 0.035, 0.58, metalMat, [-1.58, 0.46, side * 0.44], false);
    rod.rotation.x = side * 0.48;
    root.add(rod);
    root.add(MeshBuilder.createBox(0.48, 0.045, 0.045, accentMat, [0.25, 0.58, side * 0.25], false));
    // Cockpit-shoulder vertical vortex vanes flanking Halo
    root.add(MeshBuilder.createBox(0.26, 0.13, 0.012, carbonMat, [-0.05, 0.60, side * (is2026 ? 0.34 : 0.37)], false));
    // Slotted floor-edge tyre-squirt gill bars
    for (let gi = 0; gi < 4; gi++) {
      const gill = MeshBuilder.createBox(0.11, 0.012, 0.10, carbonMat, [-0.80 - gi * 0.095, 0.092, side * (edgeZ - 0.02)], false);
      gill.rotation.y = side * 0.45;
      root.add(gill);
    }
    // 2026 4-slat horizontal inwash front wheel-wake control board assembly
    if (is2026) {
      root.add(MeshBuilder.createBox(0.36, 0.34, 0.014, carbonMat, [axleX - 0.54, 0.28, side * 0.64], false));
      for (let si = 0; si < 4; si++) {
        const slat = MeshBuilder.createBox(0.36, 0.014, 0.22, carbonMat, [axleX - 0.58, 0.15 + si * 0.068, side * 0.54], false);
        slat.rotation.y = -side * 0.48;
        root.add(slat);
      }
    }
    // Auxiliary wastegate tailpipe flanking central exhaust
    const wgPipe = MeshBuilder.createCylinder(0.022, 0.022, 0.32, 8, metalMat, [-2.50, 0.39, side * 0.072], 0, false);
    wgPipe.rotation.z = Math.PI / 2;
    root.add(wgPipe);
  }
  // Curved over-arching swan-neck rear wing pylon + teardrop actuator pod
  const swanPod = MeshBuilder.createBox(0.22, 0.052, 0.044, carbonMat, [rwX - 0.04, 0.87, 0], false);
  const swanArch = MeshBuilder.createBox(0.26, 0.028, 0.022, carbonMat, [rwX + 0.14, 0.94, 0], false);
  swanArch.rotation.z = -0.35;
  // Aero-rake pitot mast ahead of cockpit
  root.add(
    swanPod,
    swanArch,
    MeshBuilder.createCylinder(0.005, 0.004, 0.16, 6, metalMat, [1.18, 0.56, 0], 0, false),
    MeshBuilder.createBox(0.14, 0.005, 0.005, metalMat, [1.25, 0.64, 0], false),
    MeshBuilder.createBox(0.005, 0.005, 0.10, metalMat, [1.22, 0.62, 0], false)
  );
  const exhaustMesh = MeshBuilder.createCylinder(0.065, 0.08, 0.38, 12, metalMat, [-2.52, 0.43, 0], 0, false);
  exhaustMesh.rotation.z = Math.PI / 2;
  root.add(exhaustMesh);

  addF1RearKit(root, solidPrimaryMat, carbonMat, intakeMat);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    drsOpenAngle: 0.5,
    flame,
    tireRingMat,
    rainLightMat,
    damagePivots: {
      frontAero: f1FrontAeroPivot,
      rearAero: f1RearAeroPivot,
      ...proceduralWheelDamagePivots(frontLeftSteer, frontRightSteer, flWheel, frWheel, rlWheel, rrWheel),
    },
  };
}
