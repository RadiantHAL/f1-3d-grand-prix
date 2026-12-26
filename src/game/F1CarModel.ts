import * as THREE from "three";
import { MaterialLibrary, MeshBuilder } from "../engine3d";
import { buildBlenderCarRig, getF1RegYear } from "./BlenderAssets";
import { f1LiveryTexture, getF1PaintFinish } from "./F1Livery";
import { gtLiveryTexture } from "./GtLivery";
import { isGtRoster } from "./GtRoster";
import { type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";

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

  wheelGroup.add(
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

  // 2026 FIA open-spoke rims vs 2025 mandatory closed aero wheel cover
  if (openRim2026) {
    wheelGroup.add(
      MeshBuilder.createCylinder(rimR * 0.92, rimR * 0.92, 0.03, 18, mats.standard(0x2d3139, 0.42, 0.72), [0, 0, sideSign * (width * 0.2)], Math.PI / 2, false),
      MeshBuilder.createTorus(radius * 0.72, 0.018, 8, 24, Math.PI * 2, rimAccentMat, [0, 0, coverZ + sideSign * 0.008], [0, 0, 0], false),
      MeshBuilder.createCylinder(0.052, 0.052, 0.028, 8, mats.standard(0xfacc15, 0.25, 0.72), [0, 0, coverZ + sideSign * 0.018], Math.PI / 2, false)
    );
    for (let s = 0; s < 5; s++) {
      const sp = MeshBuilder.createBox(rimR * 1.88, 0.03, 0.018, silverMat, [0, 0, coverZ + sideSign * 0.004], false);
      sp.rotation.z = (s / 5) * Math.PI * 2;
      wheelGroup.add(sp);
    }
    return wheelGroup;
  }

  // 2025 FIA 18-inch F1 wheel with mandatory aero wheel cover + compound sidewall ring
  wheelGroup.add(
    MeshBuilder.createCylinder(
      rimR,
      rimR,
      0.018,
      20,
      coverMat,
      [0, 0, coverZ],
      Math.PI / 2,
      false
    ),
    MeshBuilder.createTorus(
      radius * 0.72,
      0.02,
      8,
      24,
      Math.PI * 2,
      rimAccentMat,
      [0, 0, coverZ + sideSign * 0.008],
      [0, 0, 0],
      false
    )
  );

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

function buildLoftedCarMesh(
  stations: CarStation[],
  mat: THREE.Material,
  subdivPerSeg = 3,
  uvMode: LoftUvMode = "none",
  xSpanOverride?: [number, number]
): THREE.Mesh {
  // Interpolate stations smoothly along X
  const dense: CarStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    for (let s = 0; s < subdivPerSeg; s++) {
      const t = s / subdivPerSeg;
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
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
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

    const baseStations = dim.layout === "front" ? GT_FRONT_BODY : GT_MID_BODY;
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

    // Carbon front splitter, hood louvres, side skirts, diveplanes, diffuser fins & LED lights
    root.add(
      MeshBuilder.createBox(dim.length + 0.06, 0.05, dim.width - 0.02, carbonMat, [0.06, 0.10, 0]),
      MeshBuilder.createBox(0.26, 0.03, dim.width + 0.02, carbonMat, [halfL + 0.04, 0.11, 0]), // front splitter lip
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
        // Widebody fender arches + twin front diveplanes + aero mirrors
        MeshBuilder.createCylinder(0.40, 0.40, 0.20, 18, primaryMat, [halfWb, 0.35, side * (halfW - 0.10)], Math.PI / 2),
        MeshBuilder.createCylinder(0.41, 0.41, 0.22, 18, primaryMat, [-halfWb, 0.36, side * (halfW - 0.10)], Math.PI / 2),
        MeshBuilder.createBox(0.32, 0.022, 0.14, carbonMat, [halfL - 0.22, 0.34, side * (halfW - 0.01)], false),
        MeshBuilder.createBox(0.24, 0.022, 0.12, carbonMat, [halfL - 0.32, 0.44, side * (halfW - 0.01)], false),
        MeshBuilder.createBox(0.16, 0.08, 0.22, carbonMat, [0.44 + cabinShift, 0.78, side * (halfW - 0.02)], false),
        MeshBuilder.createBox(0.12, 0.075, 0.38, headlightMat, [halfL - 0.10, 0.42, side * 0.64 * sz], false),
        MeshBuilder.createBox(0.07, 0.08, 0.46, tailMat, [-halfL + 0.02, 0.56, side * 0.62 * sz], false)
      );
    }

    // Swan-neck GT3 rear wing + endplates
    const wingX = -halfL + 0.04;
    const wingY = 1.08;
    const wingZ = dim.width - 0.08;
    root.add(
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
    root.add(drsFlap);

    const flame = MeshBuilder.createCone(0.18, 0.95, 8, new THREE.MeshBasicMaterial({ color: 0xffaa22 }), [-halfL - 0.25, 0.28, 0], Math.PI / 2, false);
    flame.visible = false;
    root.add(flame);

    const tireRingMat = new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.85, metalness: 0.05 });
    const frontZ = halfW - 0.15;
    const frontLeftSteer = new THREE.Group();
    frontLeftSteer.position.set(halfWb, 0.34, -frontZ);
    const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats, 0.34, 0.32, true);
    frontLeftSteer.add(flWheel);
    root.add(frontLeftSteer);

    const frontRightSteer = new THREE.Group();
    frontRightSteer.position.set(halfWb, 0.34, frontZ);
    const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats, 0.34, 0.32, true);
    frontRightSteer.add(frWheel);
    root.add(frontRightSteer);

    const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats, 0.345, 0.34, true);
    rlWheel.position.set(-halfWb, 0.345, -frontZ);
    root.add(rlWheel);

    const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats, 0.345, 0.34, true);
    rrWheel.position.set(-halfWb, 0.345, frontZ);
    root.add(rrWheel);

    return { frontLeftSteer, frontRightSteer, wheels: [flWheel, frWheel, rlWheel, rrWheel], drsFlap, flame, tireRingMat };
  }

  // Rally WRC procedural model
  const bodyStations = isSedanRally ? RALLY_SEDAN_BODY : RALLY_HATCH_BODY;
  root.add(buildLoftedCarMesh(bodyStations, primaryMat, 3));

  // Beveled WRC widebody hatchback with flared arches, roof scoop, light pod & mudflaps
  root.add(
    MeshBuilder.createBox(4.06, 0.12, 1.88, carbonMat, [0, 0.20, 0]),
    MeshBuilder.createBox(1.58, 0.34, 1.56, glassMat, [-0.14, 1.00, 0], false),
    MeshBuilder.createBox(0.56, 0.14, 0.36, accentMat, [-0.14, 1.35, 0]), // roof scoop
    MeshBuilder.createBox(3.75, 0.07, 0.28, accentMat, [0.05, 0.72, 0], false), // center stripe
    MeshBuilder.createBox(0.42, 0.015, 0.42, decalMat, [1.22, 0.74, 0], false)
  );
  for (const side of [-1, 1]) {
    root.add(
      MeshBuilder.createCylinder(0.46, 0.46, 0.22, 16, secondaryMat, [1.42, 0.42, side * 0.90], Math.PI / 2),
      MeshBuilder.createCylinder(0.48, 0.48, 0.22, 16, secondaryMat, [-1.38, 0.44, side * 0.90], Math.PI / 2),
      MeshBuilder.createBox(0.06, 0.32, 0.40, accentMat, [-1.86, 0.24, side * 0.92], false),
      MeshBuilder.createBox(2.05, 0.12, 0.04, secondaryMat, [0.0, 0.48, side * 0.92], false),
      MeshBuilder.createBox(2.05, 0.04, 0.045, accentMat, [0.0, 0.56, side * 0.92], false),
      MeshBuilder.createBox(0.14, 0.11, 0.22, secondaryMat, [0.48, 0.88, side * 0.96], false)
    );
  }
  for (const z of [-0.52, -0.18, 0.18, 0.52]) {
    root.add(
      MeshBuilder.createCylinder(0.10, 0.10, 0.08, 12, headlightMat, [2.04, 0.52, z], Math.PI / 2, false)
    );
  }
  for (const side of [-1, 1]) {
    root.add(MeshBuilder.createBox(0.08, 0.14, 0.34, tailMat, [-2.02, 0.72, side * 0.62], false));
  }

  // Rear Rally wing + endplates
  const wingZ = 1.72;
  const wingY = 1.38;
  const wingX = -1.86;
  root.add(
    MeshBuilder.createBox(0.32, 0.055, wingZ, carbonMat, [wingX, wingY, 0]),
    MeshBuilder.createBox(0.08, 0.38, 0.05, carbonMat, [wingX, wingY - 0.19, -0.50]),
    MeshBuilder.createBox(0.08, 0.38, 0.05, carbonMat, [wingX, wingY - 0.19, 0.50]),
    MeshBuilder.createBox(0.46, 0.30, 0.035, secondaryMat, [wingX, wingY - 0.02, -wingZ * 0.5], false),
    MeshBuilder.createBox(0.46, 0.30, 0.035, secondaryMat, [wingX, wingY - 0.02, wingZ * 0.5], false)
  );
  const drsFlap = new THREE.Group();
  drsFlap.position.set(wingX - 0.08, wingY + 0.08, 0);
  const drsBlade = MeshBuilder.createBox(0.22, 0.045, wingZ - 0.08, accentMat, [0, 0, 0]);
  drsBlade.rotation.z = 0.35;
  drsFlap.add(drsBlade);
  root.add(drsFlap);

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

  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(1.42, 0.38, -0.96);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats);
  frontLeftSteer.add(flWheel);
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(1.42, 0.38, 0.96);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats);
  frontRightSteer.add(frWheel);
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats);
  rlWheel.position.set(-1.38, 0.4, -0.96);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats);
  rrWheel.position.set(-1.38, 0.4, 0.96);
  root.add(rrWheel);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    flame,
    tireRingMat,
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

export function buildF1CarModel(
  root: THREE.Group,
  spec: CarTeamSpec,
  isPlayer: boolean,
  mats: MaterialLibrary,
  vehicleClass: VehicleClass = "f1"
): F1CarRig {
  const blenderRig = buildBlenderCarRig(root, vehicleClass, spec, isPlayer);
  if (blenderRig) {
    return blenderRig;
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

  // FIA Front Wing (2026: 1.80m narrower 3-element active wing; 2025: 2.00m 4-element wing)
  const fwSpan = is2026 ? 1.80 : 2.00;
  const fwBaseX = is2026 ? 2.74 : 2.88;
  const fwMain = MeshBuilder.createBox(0.24, 0.028, fwSpan - 0.04, carbonMat, [fwBaseX, 0.105, 0]);
  const fwFlap1 = MeshBuilder.createBox(0.20, 0.026, fwSpan - 0.06, solidPrimaryMat, [fwBaseX - 0.16, 0.148, 0]);
  fwFlap1.rotation.z = 0.18;
  const fwFlap2 = MeshBuilder.createBox(0.18, 0.024, fwSpan - 0.08, is2026 ? accentMat : carbonMat, [fwBaseX - 0.30, 0.192, 0]);
  fwFlap2.rotation.z = 0.26;
  root.add(fwMain, fwFlap1, fwFlap2);
  if (!is2026) {
    const fwFlap3 = MeshBuilder.createBox(0.15, 0.022, fwSpan - 0.10, accentMat, [fwBaseX - 0.42, 0.238, 0]);
    fwFlap3.rotation.z = 0.34;
    root.add(fwFlap3);
  }

  for (const side of [-1, 1]) {
    const endplate = MeshBuilder.createExtrude(
      makeWingEndplateShape(),
      0.018,
      secondaryMat,
      [fwBaseX - 0.20, 0.09, side * (fwSpan * 0.5 - 0.02)]
    );
    endplate.scale.set(0.72, is2026 ? 0.68 : 0.62, 1);
    root.add(endplate);
    // Outwash diveplane canard (2025) / inboard footplate (2026)
    root.add(
      MeshBuilder.createBox(0.28, 0.014, 0.032, accentMat, [fwBaseX - 0.18, 0.21, side * (fwSpan * 0.5 + (is2026 ? -0.02 : 0.004))], false)
    );
  }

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

  // 7. FIA Rear Wing (2026: 1.00m 3-element active wing, NO beam wing; 2025: 1.06m + 2-element beam wing)
  const rwSpan = is2026 ? 1.00 : 1.06;
  const rwX = is2026 ? -2.30 : -2.42;
  const rwMain = MeshBuilder.createBox(0.32, 0.042, rwSpan, carbonMat, [rwX, 0.88, 0]);
  rwMain.rotation.z = 0.14;
  root.add(rwMain);

  if (spec.id === "rossa" || spec.id === "kannapolis") {
    for (const side of [-1, 1]) {
      root.add(MeshBuilder.createBox(0.08, 0.40, 0.04, metalMat, [rwX + 0.06, 0.68, side * 0.18]));
    }
  } else {
    root.add(MeshBuilder.createBox(0.08, 0.40, 0.06, metalMat, [rwX + 0.06, 0.68, 0]));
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
    root.add(rwEnd);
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
  root.add(drsFlap);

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
  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(axleX, wheelR, -frontZ);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats, wheelR, frontW, false, is2026);
  frontLeftSteer.add(
    flWheel,
    MeshBuilder.createBox(is2026 ? 0.24 : 0.30, is2026 ? 0.34 : 0.26, 0.022, carbonMat, [is2026 ? -0.34 : 0.04, is2026 ? 0.06 : 0.28, is2026 ? 0.12 : 0.19])
  );
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(axleX, wheelR, frontZ);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats, wheelR, frontW, false, is2026);
  frontRightSteer.add(
    frWheel,
    MeshBuilder.createBox(is2026 ? 0.24 : 0.30, is2026 ? 0.34 : 0.26, 0.022, carbonMat, [is2026 ? -0.34 : 0.04, is2026 ? 0.06 : 0.28, is2026 ? -0.12 : -0.19])
  );
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats, wheelR, rearW, false, is2026);
  rlWheel.position.set(-axleX, wheelR, -rearZ);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats, wheelR, rearW, false, is2026);
  rrWheel.position.set(-axleX, wheelR, rearZ);
  root.add(rrWheel);

  // 8b. Legal 2025 Rear Diffuser Strakes, Exhaust & Pushrod Fairings (NO pre-2022 banned bargeboards!)
  for (const side of [-1, 1]) {
    for (const dz of [-0.28, 0.0, 0.28]) {
      root.add(MeshBuilder.createBox(0.48, 0.14, 0.018, carbonMat, [-2.18, 0.16, side * 0.12 + dz * 0.55], false));
    }
    const rod = MeshBuilder.createBox(0.035, 0.035, 0.58, metalMat, [-1.58, 0.46, side * 0.44], false);
    rod.rotation.x = side * 0.48;
    root.add(rod);
    root.add(MeshBuilder.createBox(0.48, 0.045, 0.045, accentMat, [0.25, 0.58, side * 0.25], false));
  }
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
  };
}
