import * as THREE from "three";
import { MaterialLibrary, MeshBuilder } from "../engine3d";
import { buildBlenderCarRig } from "./BlenderAssets";
import { type CarTeamSpec, type VehicleClass } from "./CarCatalog";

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

function getNumberDecalMaterial(spec: CarTeamSpec): THREE.MeshBasicMaterial {
  const key = `${spec.id}_${spec.carNumber}`;
  let mat = decalMatCache.get(key);
  if (mat) return mat;

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = `#${spec.primaryHex.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = `#${spec.accentHex.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 102, 128, 16);

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#0b0e14";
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
  mats: MaterialLibrary
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const radius = isFront ? 0.38 : 0.41;
  const width = isFront ? 0.34 : 0.44;

  const rubberMat = mats.standard(0x16171b, 0.88, 0.05);
  const coverMat = mats.standard(0x20232a, 0.45, 0.35);
  const teamAccentMat = mats.standard(spec.accentHex, 0.3, 0.4);
  const silverMat = mats.standard(0xe2e8f0, 0.25, 0.75);

  wheelGroup.add(
    MeshBuilder.createCylinder(
      radius,
      radius,
      width,
      20,
      rubberMat,
      [0, 0, 0],
      Math.PI / 2
    )
  );

  const sideSign = isLeft ? -1 : 1;
  const coverZ = sideSign * (width * 0.5 + 0.006);
  wheelGroup.add(
    MeshBuilder.createCylinder(
      radius * 0.66,
      radius * 0.66,
      0.02,
      16,
      coverMat,
      [0, 0, coverZ],
      Math.PI / 2,
      false
    ),
    MeshBuilder.createTorus(
      radius * 0.72,
      0.022,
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
        radius * 1.18,
        0.045,
        0.015,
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
        radius * 1.14,
        0.03,
        0.015,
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
        0.075,
        0.075,
        0.025,
        12,
        teamAccentMat,
        [0, 0, coverZ + sideSign * 0.012],
        Math.PI / 2,
        false
      )
    );
  }

  // Wheel nuts + bolt ring on the aero cover
  const nutMat = mats.standard(0xfacc15, 0.25, 0.7);
  wheelGroup.add(
    MeshBuilder.createCylinder(0.055, 0.055, 0.03, 8, nutMat, [0, 0, coverZ + sideSign * 0.02], Math.PI / 2, false)
  );
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2;
    wheelGroup.add(
      MeshBuilder.createCylinder(
        0.014,
        0.014,
        0.02,
        6,
        silverMat,
        [Math.cos(ang) * radius * 0.5, Math.sin(ang) * radius * 0.5, coverZ + sideSign * 0.014],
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

function buildLoftedCarMesh(
  stations: CarStation[],
  mat: THREE.Material,
  subdivPerSeg = 3
): THREE.Mesh {
  // Interpolate stations smoothly along X
  const dense: CarStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    const steps = i === stations.length - 2 ? subdivPerSeg : subdivPerSeg;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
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

  // Build rounded cross-section ring per station (14 points around perimeter, CCW looking from +X)
  const ringLen = 14;
  const positions: number[] = [];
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
    for (const [z, y] of ring) {
      positions.push(st.x, y, z);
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

const PROTO_BODY: CarStation[] = [
  { x: -2.36, y0: 0.18, yB: 0.54, yT: 0.62, w0: 0.84, wB: 0.98, wT: 0.86, crown: 0.02 },
  { x: -1.45, y0: 0.12, yB: 0.64, yT: 0.72, w0: 0.94, wB: 1.01, wT: 0.88, crown: 0.02 },
  { x: -0.50, y0: 0.11, yB: 0.56, yT: 0.64, w0: 0.92, wB: 0.98, wT: 0.80, crown: 0.02 },
  { x: 0.55, y0: 0.11, yB: 0.56, yT: 0.62, w0: 0.92, wB: 0.99, wT: 0.82, crown: 0.02 },
  { x: 1.48, y0: 0.12, yB: 0.58, yT: 0.64, w0: 0.92, wB: 1.00, wT: 0.82, crown: 0.02 },
  { x: 2.15, y0: 0.13, yB: 0.38, yT: 0.42, w0: 0.82, wB: 0.90, wT: 0.72, crown: 0.01 },
  { x: 2.40, y0: 0.15, yB: 0.28, yT: 0.31, w0: 0.56, wB: 0.64, wT: 0.48, crown: 0.01 },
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

const CABIN_GLASS_PROTO: CarStation[] = [
  { x: -1.02, y0: 0.62, yB: 0.86, yT: 0.92, w0: 0.62, wB: 0.52, wT: 0.36, crown: 0.04 },
  { x: -0.15, y0: 0.60, yB: 0.98, yT: 1.06, w0: 0.66, wB: 0.54, wT: 0.38, crown: 0.05 },
  { x: 0.45, y0: 0.58, yB: 0.90, yT: 0.96, w0: 0.62, wB: 0.50, wT: 0.34, crown: 0.04 },
  { x: 0.92, y0: 0.56, yB: 0.66, yT: 0.70, w0: 0.54, wB: 0.44, wT: 0.30, crown: 0.02 },
];

function getCarPaintMat(
  spec: CarTeamSpec,
  mats: MaterialLibrary
): THREE.MeshStandardMaterial {
  const finish: Record<string, { color: number; rough: number; metal: number }> = {
    rossa: { color: 0xd40000, rough: 0.16, metal: 0.24 },
    apex_rb: { color: 0x0c173d, rough: 0.54, metal: 0.16 },
    silver_arrow: { color: 0xc8d2dc, rough: 0.18, metal: 0.78 },
    papaya: { color: 0xff7b00, rough: 0.22, metal: 0.20 },
    emerald: { color: 0x00685b, rough: 0.20, metal: 0.58 },
    enstone: { color: 0x0088f0, rough: 0.20, metal: 0.45 },
    grove: { color: 0x0052e8, rough: 0.20, metal: 0.42 },
    faenza: { color: 0xeef2f7, rough: 0.18, metal: 0.18 },
    kannapolis: { color: 0xeceff4, rough: 0.22, metal: 0.15 },
    hinwil: { color: 0x00e018, rough: 0.22, metal: 0.26 },
    detroit: { color: 0xcfa01e, rough: 0.22, metal: 0.64 },
  };
  const f = finish[spec.id] ?? { color: spec.primaryHex, rough: 0.24, metal: 0.36 };
  return mats.standard(f.color, f.rough, f.metal);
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
  const carbonMat = mats.standard(0x161920, 0.46, 0.24);
  const glassMat = mats.standard(0x0b1220, 0.06, 0.92);
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
  const decalMat = getNumberDecalMaterial(spec);

  const isFrontEngineGt =
    !isRally && (spec.id === "silver_arrow" || spec.id === "emerald" || spec.id === "kannapolis" || spec.id === "enstone");
  const isSedanRally =
    isRally &&
    (spec.id === "grove" ||
      spec.id === "kannapolis" ||
      spec.id === "hinwil" ||
      spec.id === "detroit" ||
      spec.id === "silver_arrow");
  const isPrototypeGt =
    !isRally &&
    (spec.id === "detroit" || spec.id === "hinwil" || spec.id === "apex_rb");

  const bodyStations = isRally
    ? isSedanRally
      ? RALLY_SEDAN_BODY
      : RALLY_HATCH_BODY
    : isPrototypeGt
      ? PROTO_BODY
      : isFrontEngineGt
        ? GT_FRONT_BODY
        : GT_MID_BODY;

  root.add(buildLoftedCarMesh(bodyStations, primaryMat, 3));

  if (isPrototypeGt) {
    // Sculpted teardrop canopy + tall endurance dorsal shark fin
    root.add(buildLoftedCarMesh(CABIN_GLASS_PROTO, glassMat, 3));
    const fin = MeshBuilder.createBox(1.42, 0.36, 0.045, secondaryMat, [-1.34, 0.86, 0]);
    root.add(fin, MeshBuilder.createBox(1.38, 0.04, 0.052, accentMat, [-1.34, 1.02, 0], false));
  } else if (!isRally) {
    // Sculpted curved GT greenhouse canopy sitting flush on the beltline
    root.add(buildLoftedCarMesh(CABIN_GLASS_GT, glassMat, 3));
  }

  if (isRally) {
    // Beveled WRC widebody hatchback with flared arches, roof scoop, light pod & mudflaps
    root.add(
      MeshBuilder.createBox(4.06, 0.12, 1.88, carbonMat, [0, 0.20, 0]),
      MeshBuilder.createBox(1.58, 0.34, 1.56, glassMat, [-0.14, 1.00, 0], false),
      MeshBuilder.createBox(0.56, 0.14, 0.36, accentMat, [-0.14, 1.35, 0]), // roof scoop
      MeshBuilder.createBox(3.75, 0.07, 0.28, accentMat, [0.05, 0.72, 0], false), // center stripe
      MeshBuilder.createBox(0.42, 0.015, 0.42, decalMat, [1.22, 0.74, 0], false)
    );
    for (const side of [-1, 1]) {
      // Flared wheel arches + mudflaps + side mirror + side livery sweep
      root.add(
        MeshBuilder.createCylinder(0.46, 0.46, 0.22, 16, secondaryMat, [1.42, 0.42, side * 0.90], Math.PI / 2),
        MeshBuilder.createCylinder(0.48, 0.48, 0.22, 16, secondaryMat, [-1.38, 0.44, side * 0.90], Math.PI / 2),
        MeshBuilder.createBox(0.06, 0.32, 0.40, accentMat, [-1.86, 0.24, side * 0.92], false),
        MeshBuilder.createBox(2.05, 0.12, 0.04, secondaryMat, [0.0, 0.48, side * 0.92], false),
        MeshBuilder.createBox(2.05, 0.04, 0.045, accentMat, [0.0, 0.56, side * 0.92], false),
        MeshBuilder.createBox(0.14, 0.11, 0.22, secondaryMat, [0.48, 0.88, side * 0.96], false)
      );
    }
    // 4-lamp rally auxiliary light pod + tail lights
    for (const z of [-0.52, -0.18, 0.18, 0.52]) {
      root.add(
        MeshBuilder.createCylinder(0.10, 0.10, 0.08, 12, headlightMat, [2.04, 0.52, z], Math.PI / 2, false)
      );
    }
    for (const side of [-1, 1]) {
      root.add(MeshBuilder.createBox(0.08, 0.14, 0.34, tailMat, [-2.02, 0.72, side * 0.62], false));
    }
  } else {
    // Sculpted GT3 coupe: splitter, recessed cabin glazing, wide fenders, diffuser fins, LED lights
    root.add(
      MeshBuilder.createBox(4.58, 0.06, 2.02, carbonMat, [0.06, 0.13, 0]),
      MeshBuilder.createBox(1.86, 0.36, 1.54, glassMat, [-0.14, 0.88, 0], false),
      MeshBuilder.createBox(0.62, 0.035, 1.18, carbonMat, [1.22, 0.64, 0], false), // hood vent
      MeshBuilder.createBox(4.02, 0.05, 0.24, accentMat, [-0.04, 0.66, 0], false), // center stripe
      MeshBuilder.createBox(0.42, 0.015, 0.42, decalMat, [1.46, 0.62, 0], false)
    );
    // Rear diffuser fins + twin exhausts
    for (const dz of [-0.52, -0.26, 0, 0.26, 0.52]) {
      root.add(MeshBuilder.createBox(0.42, 0.18, 0.03, carbonMat, [-2.12, 0.22, dz], false));
    }
    for (const ez of [-0.34, 0.34]) {
      root.add(MeshBuilder.createCylinder(0.055, 0.055, 0.16, 10, mats.standard(0x94a3b8, 0.25, 0.85), [-2.26, 0.30, ez], Math.PI / 2, false));
    }
    for (const side of [-1, 1]) {
      root.add(
        // Wide front/rear fender haunches + aero skirts + side mirrors + livery slash
        MeshBuilder.createCylinder(0.44, 0.44, 0.24, 16, primaryMat, [1.42, 0.38, side * 0.90], Math.PI / 2),
        MeshBuilder.createCylinder(0.46, 0.46, 0.26, 16, primaryMat, [-1.38, 0.40, side * 0.92], Math.PI / 2),
        MeshBuilder.createBox(2.25, 0.09, 0.05, secondaryMat, [0.0, 0.38, side * 0.98], false),
        MeshBuilder.createBox(2.15, 0.035, 0.055, accentMat, [0.0, 0.45, side * 0.98], false),
        MeshBuilder.createBox(0.16, 0.09, 0.24, carbonMat, [0.46, 0.78, side * 0.98], false),
        MeshBuilder.createBox(0.14, 0.08, 0.40, headlightMat, [2.18, 0.42, side * 0.66], false),
        MeshBuilder.createBox(0.08, 0.09, 0.46, tailMat, [-2.28, 0.56, side * 0.62], false)
      );
    }
  }

  // Rear GT / Rally wing + curved endplates + DRS flap
  const wingZ = isRally ? 1.72 : 1.94;
  const wingY = isRally ? 1.38 : 1.06;
  const wingX = isRally ? -1.86 : -2.14;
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
    [isRally ? -2.3 : -2.55, 0.35, 0],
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

export function createBrakeGlowMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xff5a1f,
    emissiveIntensity: 0,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/** Sculpted cover, louvres, rear aero and brake rings, shared by the code-built and GLB F1 cars. */
export function addF1RearKit(
  root: THREE.Object3D,
  coverMat: THREE.Material,
  carbonMat: THREE.Material,
  intakeMat: THREE.Material,
  wheels: THREE.Object3D[],
  brakeGlowMat: THREE.Material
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

  // 10. Carbon brake glow rings; additive, so invisible when cold
  const ringGeo = new THREE.TorusGeometry(0.17, 0.022, 6, 24);
  wheels.forEach((wheel, n) => {
    const ring = new THREE.Mesh(ringGeo, brakeGlowMat);
    ring.position.z = (n % 2 === 0 ? -1 : 1) * ((n < 2 ? 0.17 : 0.22) + 0.04);
    wheel.add(ring);
  });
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
  const primaryMat = getCarPaintMat(spec, mats);
  const secondaryMat = mats.standard(spec.secondaryHex, 0.35, 0.35);
  const accentMat = mats.standard(spec.accentHex, 0.28, 0.35);
  const carbonMat = mats.standard(0x1b1e24, 0.55, 0.25);
  const intakeMat = mats.standard(0x0b0c10, 0.9, 0.05);
  const metalMat = mats.standard(0x94a3b8, 0.3, 0.8);
  const helmetMat = mats.standard(
    isPlayer ? 0xfacc15 : spec.helmetHex,
    0.18,
    0.25
  );
  const visorMat = mats.standard(0x0f172a, 0.1, 0.9);
  const rainLightMat = new THREE.MeshStandardMaterial({ color: 0x3a0505, emissive: 0xff1e1e, emissiveIntensity: 0.5 });
  const decalMat = getNumberDecalMaterial(spec);

  // 1. Carbon-fiber ground-effect floor & diffuser
  const floorWidth = spec.id === "silver_arrow" ? 1.88 : 1.72;
  root.add(
    MeshBuilder.createBox(3.55, 0.06, floorWidth, carbonMat, [-0.15, 0.09, 0]),
    MeshBuilder.createBox(2.4, 0.1, 0.05, carbonMat, [-0.1, 0.13, -floorWidth * 0.5]),
    MeshBuilder.createBox(2.4, 0.1, 0.05, carbonMat, [-0.1, 0.13, floorWidth * 0.5]),
    MeshBuilder.createBox(0.55, 0.18, 0.92, carbonMat, [-2.05, 0.16, 0])
  );

  if (spec.id === "silver_arrow") {
    // 3 vertical floor-edge aero vanes per side
    for (const side of [-1, 1]) {
      for (const vx of [0.25, -0.35, -0.95]) {
        root.add(
          MeshBuilder.createBox(0.28, 0.14, 0.03, accentMat, [vx, 0.17, side * 0.9], false)
        );
      }
    }
  } else if (spec.id === "emerald") {
    // Lime-volt floor-edge pinstripe
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(2.3, 0.025, 0.04, accentMat, [-0.1, 0.18, side * 0.85], false)
      );
    }
  }

  // 2. Sculpted 3D Lofted Monocoque Tub & Nosecone
  root.add(
    buildLoftedCarMesh(
      [
        { x: -1.15, y0: 0.14, yB: 0.44, yT: 0.54, w0: 0.34, wB: 0.38, wT: 0.28, crown: 0.03 },
        { x: -0.25, y0: 0.14, yB: 0.48, yT: 0.58, w0: 0.36, wB: 0.39, wT: 0.30, crown: 0.03 },
        { x: 0.85, y0: 0.14, yB: 0.46, yT: 0.54, w0: 0.34, wB: 0.36, wT: 0.28, crown: 0.02 },
        { x: 1.55, y0: 0.18, yB: 0.38, yT: 0.44, w0: 0.26, wB: 0.28, wT: 0.20, crown: 0.02 },
        { x: 2.25, y0: 0.15, yB: 0.28, yT: 0.33, w0: 0.19, wB: 0.21, wT: 0.15, crown: 0.02 },
        { x: 2.72, y0: 0.13, yB: 0.19, yT: 0.22, w0: 0.13, wB: 0.15, wT: 0.10, crown: 0.01 },
      ],
      primaryMat,
      3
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

  // Nose number decal plane
  const noseDecal = MeshBuilder.createBox(0.42, 0.015, 0.28, decalMat, [1.98, 0.4, 0], false);
  noseDecal.rotation.z = -0.09;
  root.add(noseDecal);

  // Front Wing + Endplates
  const fwMain = MeshBuilder.createBox(0.55, 0.05, 2.15, carbonMat, [2.68, 0.11, 0]);
  const flap1Mat =
    spec.id === "emerald" || spec.id === "silver_arrow" ? accentMat : primaryMat;
  const fwFlap1 = MeshBuilder.createBox(0.28, 0.04, 2.05, flap1Mat, [2.52, 0.17, 0]);
  fwFlap1.rotation.z = 0.22;
  root.add(fwMain, fwFlap1);

  if (spec.id !== "enstone") {
    const fwFlap2 = MeshBuilder.createBox(
      0.22,
      0.04,
      1.98,
      primaryMat,
      [2.36, 0.22, 0]
    );
    fwFlap2.rotation.z = 0.32;
    root.add(fwFlap2);
  }

  for (const side of [-1, 1]) {
    const endplate = MeshBuilder.createExtrude(
      makeWingEndplateShape(),
      0.04,
      carbonMat,
      [2.58, 0.08, side * 1.07 - 0.02]
    );
    const xScale = spec.id === "apex_rb" ? 0.9 : 0.75;
    const yScale = spec.id === "apex_rb" ? 0.85 : 0.68;
    endplate.scale.set(xScale, yScale, 1);
    root.add(endplate);

    if (spec.id === "rossa") {
      root.add(
        MeshBuilder.createBox(0.22, 0.03, 0.14, accentMat, [2.48, 0.2, side * 0.75], false)
      );
    } else if (spec.id === "silver_arrow") {
      root.add(
        MeshBuilder.createBox(0.24, 0.03, 0.12, accentMat, [2.54, 0.23, side * 1.11], false)
      );
    }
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
  const coverMat = spec.id === "silver_arrow" || spec.id === "rossa" ? carbonMat : primaryMat;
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

  // 6. Exposed Double-Wishbone Suspension Arms
  for (const [ax, isFront] of [
    [1.65, true],
    [-1.45, false],
  ] as const) {
    for (const side of [-1, 1]) {
      const span = isFront ? 0.68 : 0.62;
      const zMid = side * (isFront ? 0.56 : 0.54);
      const upper = MeshBuilder.createBox(0.14, 0.035, span, carbonMat, [ax, 0.44, zMid]);
      const lower = MeshBuilder.createBox(0.14, 0.035, span, carbonMat, [ax, 0.28, zMid]);
      upper.rotation.y = side * (isFront ? -0.18 : 0.12);
      lower.rotation.y = side * (isFront ? -0.14 : 0.1);
      root.add(upper, lower);
    }
  }

  // 7. Constructor-Specific Rear Wing + Rigged DRS Flap + Rain Light
  const rwSpan = spec.id === "enstone" ? 1.38 : 1.56;
  const rwMain = MeshBuilder.createBox(0.42, 0.06, rwSpan, carbonMat, [-2.22, 0.92, 0]);
  rwMain.rotation.z = 0.14;
  root.add(rwMain);

  if (spec.id === "rossa") {
    // Twin-pylon swan-neck mounts
    for (const side of [-1, 1]) {
      root.add(
        MeshBuilder.createBox(0.09, 0.42, 0.05, metalMat, [-2.18, 0.72, side * 0.2])
      );
    }
  } else {
    root.add(MeshBuilder.createBox(0.1, 0.42, 0.08, metalMat, [-2.18, 0.72, 0]));
  }

  if (spec.id === "papaya") {
    // Dual beam-wing element
    root.add(MeshBuilder.createBox(0.24, 0.04, 1.3, secondaryMat, [-2.18, 0.55, 0]));
  }

  root.add(
    MeshBuilder.createBox(0.4, 0.18, 0.24, carbonMat, [-2.18, 0.34, 0]),
    MeshBuilder.createBox(0.04, 0.1, 0.08, rainLightMat, [-2.39, 0.34, 0], false)
  );

  for (const side of [-1, 1]) {
    const rwEnd = MeshBuilder.createExtrude(
      makeWingEndplateShape(),
      0.04,
      carbonMat,
      [-2.22, 0.56, side * (rwSpan * 0.5) - 0.02]
    );
    rwEnd.scale.set(0.75, spec.id === "silver_arrow" ? 1.34 : 1.25, 1);
    root.add(rwEnd);
    if (spec.id === "silver_arrow") {
      root.add(
        MeshBuilder.createBox(0.06, 0.44, 0.05, accentMat, [-2.22, 0.85, side * (rwSpan * 0.5 + 0.01)], false)
      );
    }
  }

  const drsFlap = new THREE.Group();
  drsFlap.position.set(-2.43, 1.1, 0); // trailing-edge hinge
  // Black carbon-fiber DRS wing blade that visibly opens flat when DRS activates
  const drsBlackMat = mats.standard(0x111318, 0.32, 0.45);
  const drsBlade = MeshBuilder.createBox(
    spec.id === "emerald" ? 0.34 : 0.28,
    0.055,
    rwSpan - 0.06,
    drsBlackMat,
    [0.12, -0.066, 0]
  );
  drsBlade.rotation.z = -0.5;
  drsFlap.add(drsBlade);
  root.add(drsFlap);

  const flame = MeshBuilder.createCone(
    0.2,
    1.1,
    8,
    new THREE.MeshBasicMaterial({ color: 0xffaa22 }),
    [-2.68, 0.42, 0],
    Math.PI / 2,
    false
  );
  flame.visible = false;
  root.add(flame);

  // Dedicated per-car tire compound ring material (updated dynamically on pit stop)
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.35,
    metalness: 0.2,
  });

  // 8. Rigged Wheels & Aero Deflectors
  const frontLeftSteer = new THREE.Group();
  frontLeftSteer.position.set(1.65, 0.38, -0.96);
  const flWheel = buildWheelAssembly(spec, true, true, tireRingMat, mats);
  frontLeftSteer.add(
    flWheel,
    MeshBuilder.createBox(0.32, 0.28, 0.04, carbonMat, [0.05, 0.24, 0.22])
  );
  root.add(frontLeftSteer);

  const frontRightSteer = new THREE.Group();
  frontRightSteer.position.set(1.65, 0.38, 0.96);
  const frWheel = buildWheelAssembly(spec, true, false, tireRingMat, mats);
  frontRightSteer.add(
    frWheel,
    MeshBuilder.createBox(0.32, 0.28, 0.04, carbonMat, [0.05, 0.24, -0.22])
  );
  root.add(frontRightSteer);

  const rlWheel = buildWheelAssembly(spec, false, true, tireRingMat, mats);
  rlWheel.position.set(-1.45, 0.41, -0.96);
  root.add(rlWheel);

  const rrWheel = buildWheelAssembly(spec, false, false, tireRingMat, mats);
  rrWheel.position.set(-1.45, 0.41, 0.96);
  root.add(rrWheel);

  // 8b. Detail pass: bargeboards, cascade winglets, livery stripes, exhaust, diffuser fins
  const whiteMat = mats.standard(0xf8fafc, 0.35, 0.2);
  const bargeAngle = [-0.12, 0.0, 0.12];
  for (const side of [-1, 1]) {
    // Turning vanes / bargeboards ahead of the sidepods
    [0.82, 0.98, 1.14].forEach((vx, i) => {
      const vane = MeshBuilder.createBox(0.26, 0.3 - i * 0.04, 0.025, carbonMat, [vx, 0.24, side * (0.7 + i * 0.05)], false);
      vane.rotation.y = side * bargeAngle[i] * 2.2;
      root.add(vane);
    });
    // Front wing cascade winglets
    for (const zz of [0.5, 0.78]) {
      const casc = MeshBuilder.createBox(0.2, 0.025, 0.2, accentMat, [2.56, 0.27 + zz * 0.06, side * zz], false);
      casc.rotation.z = 0.28;
      root.add(casc);
    }
    // Sidepod livery stripe + sponsor blocks
    root.add(
      MeshBuilder.createBox(1.2, 0.045, 0.015, accentMat, [-0.25, 0.4, side * 0.78], false),
      MeshBuilder.createBox(0.34, 0.1, 0.012, whiteMat, [0.1, 0.3, side * 0.785], false),
      MeshBuilder.createBox(0.3, 0.1, 0.012, whiteMat, [-0.45, 0.3, side * 0.785], false)
    );
    // Rear diffuser strakes
    for (const dz of [-0.28, 0.0, 0.28]) {
      root.add(MeshBuilder.createBox(0.5, 0.14, 0.02, carbonMat, [-2.05, 0.17, side * 0.12 + dz * 0.6], false));
    }
    // Rear suspension pushrod fairing
    const rod = MeshBuilder.createBox(0.04, 0.04, 0.62, metalMat, [-1.35, 0.5, side * 0.5], false);
    rod.rotation.x = side * 0.5;
    root.add(rod);
    // Driver shoulder / cockpit rim padding
    root.add(MeshBuilder.createBox(0.5, 0.05, 0.05, accentMat, [0.25, 0.6, side * 0.26], false));
  }
  // Engine cover spine stripe, rear-facing exhaust pipe and beam wing
  const spineStripe = MeshBuilder.createBox(1.3, 0.02, 0.08, accentMat, [-1.0, 0.76, 0], false);
  spineStripe.rotation.z = 0.12;
  const exhaustMesh = MeshBuilder.createCylinder(0.07, 0.085, 0.4, 10, metalMat, [-2.42, 0.45, 0], 0, false);
  exhaustMesh.rotation.z = Math.PI / 2;
  root.add(
    spineStripe,
    exhaustMesh,
    MeshBuilder.createBox(0.34, 0.12, 0.2, carbonMat, [-0.2, 0.69, 0], false),
    MeshBuilder.createBox(0.12, 0.1, 0.1, whiteMat, [0.38, 0.66, 0], false)
  );
  if (spec.id !== "papaya") {
    root.add(MeshBuilder.createBox(0.22, 0.035, rwSpan - 0.3, secondaryMat, [-2.14, 0.56, 0], false));
  }

  const brakeGlowMat = createBrakeGlowMat();
  addF1RearKit(root, coverMat, carbonMat, intakeMat, [flWheel, frWheel, rlWheel, rrWheel], brakeGlowMat);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    drsOpenAngle: 0.5,
    flame,
    tireRingMat,
    rainLightMat,
    brakeGlowMat,
  };
}
