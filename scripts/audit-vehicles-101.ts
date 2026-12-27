import fs from "node:fs";
import path from "node:path";

interface VehicleSpec {
  id: string;
  display_name: string;
  category: "f1" | "endurance" | "gt" | "rally";
  spec_class: string;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  ride_height?: number;
}

interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
  matrix?: number[];
}

interface GltfJson {
  nodes?: GltfNode[];
  meshes?: Array<{ primitives: Array<{ attributes: { POSITION?: number } }> }>;
  accessors?: Array<{
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
    min?: number[];
    max?: number[];
  }>;
  bufferViews?: Array<{
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
  }>;
  scenes?: Array<{ nodes?: number[] }>;
  scene?: number;
}

type Mat4 = Float64Array;

function mat4Identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function mat4Mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function nodeLocalMat(n: GltfNode): Mat4 {
  if (n.matrix && n.matrix.length === 16) {
    return Float64Array.from(n.matrix);
  }
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];

  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;

  const m = new Float64Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;
  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;
  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;
  m[12] = tx;
  m[13] = ty;
  m[14] = tz;
  m[15] = 1;
  return m;
}

function transformPoint(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function parseGlb(filePath: string): { json: GltfJson; bin: Buffer } {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error(`Invalid GLB magic in ${filePath}`);
  const totalLen = buf.readUInt32LE(8);
  let offset = 12;
  let json: GltfJson | null = null;
  let bin: Buffer = Buffer.alloc(0);
  while (offset < totalLen) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(chunkData.toString("utf8"));
    } else if (chunkType === 0x004e4942) {
      bin = chunkData;
    }
    offset += 8 + chunkLen;
  }
  if (!json) throw new Error(`Missing JSON chunk in ${filePath}`);
  return { json, bin };
}

const REQUIRED_RIG_NODES = [
  "Chassis_Root",
  "Wheel_FL",
  "Wheel_FR",
  "Wheel_RL",
  "Wheel_RR",
  "Steer_FL",
  "Steer_FR",
  "DRS_Flap",
];

const specFiles = ["f1.json", "endurance.json", "gt.json", "rally.json"];
const rootDir = process.cwd();
const specsDir = path.join(rootDir, "blender", "specs");
const modelsDir = path.join(rootDir, "public", "models", "vehicles");

const allSpecs: VehicleSpec[] = [];
for (const f of specFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(specsDir, f), "utf8"));
  for (const v of raw.vehicles as VehicleSpec[]) {
    allSpecs.push(v);
  }
}

interface AuditIssue {
  id: string;
  category: string;
  specClass: string;
  lenErrPct: number;
  widErrPct: number;
  hgtErrPct: number;
  bodyLen: number;
  bodyWid: number;
  bodyHgt: number;
  rawHgt: number;
  minY: number;
  issues: string[];
}

const failures: AuditIssue[] = [];
const allResults: AuditIssue[] = [];
let maxLenErr = 0;
let maxWidErr = 0;
let maxHgtErr = 0;
let maxAbsMinY = 0;

for (const spec of allSpecs) {
  const glbPath = path.join(modelsDir, spec.category, `${spec.id}_lod0.glb`);
  if (!fs.existsSync(glbPath)) {
    failures.push({
      id: spec.id,
      category: spec.category,
      specClass: spec.spec_class ?? spec.category,
      lenErrPct: 999,
      widErrPct: 999,
      hgtErrPct: 999,
      bodyLen: 0,
      bodyWid: 0,
      bodyHgt: 0,
      rawHgt: 0,
      minY: 999,
      issues: ["missing_glb"],
    });
    continue;
  }

  const { json, bin } = parseGlb(glbPath);
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const accessors = json.accessors ?? [];
  const bufferViews = json.bufferViews ?? [];

  const presentNames = new Set<string>();
  const negScaleNodes: string[] = [];
  for (const n of nodes) {
    if (n.name) presentNames.add(n.name);
    if (n.scale && (n.scale[0] < 0 || n.scale[1] < 0 || n.scale[2] < 0)) {
      negScaleNodes.push(n.name ?? "unnamed");
    }
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let bMinX = Infinity, bMinY = Infinity, bMinZ = Infinity;
  let bMaxX = -Infinity, bMaxY = -Infinity, bMaxZ = -Infinity;

  const updateBounds = (wx: number, wy: number, wz: number, isBody: boolean) => {
    if (wx < minX) minX = wx;
    if (wy < minY) minY = wy;
    if (wz < minZ) minZ = wz;
    if (wx > maxX) maxX = wx;
    if (wy > maxY) maxY = wy;
    if (wz > maxZ) maxZ = wz;
    if (isBody) {
      if (wx < bMinX) bMinX = wx;
      if (wy < bMinY) bMinY = wy;
      if (wz < bMinZ) bMinZ = wz;
      if (wx > bMaxX) bMaxX = wx;
      if (wy > bMaxY) bMaxY = wy;
      if (wz > bMaxZ) bMaxZ = wz;
    }
  };

  const visit = (nodeIdx: number, parentMat: Mat4) => {
    const n = nodes[nodeIdx];
    const world = mat4Mul(parentMat, nodeLocalMat(n));
    const isBody = n.name === "Body_Shell";
    if (n.mesh !== undefined) {
      const mesh = meshes[n.mesh];
      for (const prim of mesh.primitives) {
        const posIdx = prim.attributes.POSITION;
        if (posIdx === undefined) continue;
        const acc = accessors[posIdx];
        if (!acc) continue;
        if (acc.bufferView !== undefined) {
          const bv = bufferViews[acc.bufferView];
          const baseOff = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
          const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : 12;

          if (acc.componentType === 5126 && bin.length >= baseOff + Math.max(0, acc.count - 1) * stride + 12) {
            for (let i = 0; i < acc.count; i++) {
              const o = baseOff + i * stride;
              const vx = bin.readFloatLE(o);
              const vy = bin.readFloatLE(o + 4);
              const vz = bin.readFloatLE(o + 8);
              const [wx, wy, wz] = transformPoint(world, vx, vy, vz);
              updateBounds(wx, wy, wz, isBody);
            }
            continue;
          }
        }
        // Fallback for Draco-compressed meshes: use accessor min/max corners
        if (acc.min && acc.max) {
          for (const x of [acc.min[0], acc.max[0]]) {
            for (const y of [acc.min[1], acc.max[1]]) {
              for (const z of [acc.min[2], acc.max[2]]) {
                const [wx, wy, wz] = transformPoint(world, x, y, z);
                updateBounds(wx, wy, wz, isBody);
              }
            }
          }
        }
      }
    }
    if (n.children) {
      for (const c of n.children) visit(c, world);
    }
  };

  const sceneIdx = json.scene ?? 0;
  const rootNodes = json.scenes?.[sceneIdx]?.nodes ?? [];
  for (const r of rootNodes) visit(r, mat4Identity());

  const dx = maxX - minX;
  const dy = maxY - minY;
  const dz = maxZ - minZ;
  const actualLength = Math.max(dx, dz);
  const actualWidth = Math.min(dx, dz);
  const actualHeight = dy;

  const bdx = Number.isFinite(bMaxX) ? bMaxX - bMinX : actualLength;
  const bdy = Number.isFinite(bMaxY) ? bMaxY - bMinY : actualHeight;
  const bdz = Number.isFinite(bMaxZ) ? bMaxZ - bMinZ : actualWidth;
  const bodyLen = Math.max(bdx, bdz);
  const bodyWid = Math.min(bdx, bdz);
  const bodyHgt = bdy;

  const targetHgt = spec.category === "f1" ? spec.height + 0.095 : spec.height;
  const lenErrPct = ((actualLength - spec.length) / spec.length) * 100;
  const widErrPct = ((actualWidth - spec.width) / spec.width) * 100;
  const hgtErrPct = ((actualHeight - targetHgt) / targetHgt) * 100;

  maxLenErr = Math.max(maxLenErr, Math.abs(lenErrPct));
  maxWidErr = Math.max(maxWidErr, Math.abs(widErrPct));
  maxHgtErr = Math.max(maxHgtErr, Math.abs(hgtErrPct));
  maxAbsMinY = Math.max(maxAbsMinY, Math.abs(minY));

  const issues: string[] = [];
  if (Math.abs(lenErrPct) > 2.0) {
    issues.push(`len ${actualLength.toFixed(3)}m vs ${spec.length.toFixed(3)}m (${lenErrPct >= 0 ? "+" : ""}${lenErrPct.toFixed(2)}%) [body ${bodyLen.toFixed(3)}m]`);
  }
  if (Math.abs(widErrPct) > 2.0) {
    issues.push(`wid ${actualWidth.toFixed(3)}m vs ${spec.width.toFixed(3)}m (${widErrPct >= 0 ? "+" : ""}${widErrPct.toFixed(2)}%) [body ${bodyWid.toFixed(3)}m]`);
  }
  if (Math.abs(hgtErrPct) > 2.0) {
    issues.push(`hgt ${actualHeight.toFixed(3)}m vs ${targetHgt.toFixed(3)}m (${hgtErrPct >= 0 ? "+" : ""}${hgtErrPct.toFixed(2)}%) [body ${bodyHgt.toFixed(3)}m]`);
  }
  if (Math.abs(minY) > 0.005) {
    issues.push(`minY=${minY.toFixed(4)}m`);
  }
  if (negScaleNodes.length > 0) {
    issues.push(`negScale:${negScaleNodes.slice(0, 3).join(",")}`);
  }
  const missingNodes = REQUIRED_RIG_NODES.filter((rn) => !presentNames.has(rn));
  if (missingNodes.length > 0) {
    issues.push(`missingNodes:${missingNodes.join(",")}`);
  }

  const row: AuditIssue = {
    id: spec.id,
    category: spec.category,
    specClass: spec.spec_class ?? (spec.category === "f1" ? "F1" : spec.category),
    lenErrPct,
    widErrPct,
    hgtErrPct,
    bodyLen,
    bodyWid,
    bodyHgt,
    rawHgt: actualHeight,
    minY,
    issues,
  };
  allResults.push(row);
  if (issues.length > 0) failures.push(row);
}

console.log(`=== 101-VEHICLE STRICT GLB GUARDRAIL AUDIT (±2% dims, ±5mm ground, rig nodes) ===`);
console.log(`Note: F1 height compared against roll-hoop spec + 0.095m FIA T-cam pod.`);
console.log(`Total specs: ${allSpecs.length} | Passed: ${allSpecs.length - failures.length} | Failed: ${failures.length}`);
console.log(`Max abs error -> len: ${maxLenErr.toFixed(2)}% | wid: ${maxWidErr.toFixed(2)}% | hgt: ${maxHgtErr.toFixed(2)}% | |minY|: ${(maxAbsMinY * 1000).toFixed(2)}mm`);

const byCat = new Map<string, { total: number; fail: number }>();
for (const r of allResults) {
  const cur = byCat.get(r.category) ?? { total: 0, fail: 0 };
  cur.total++;
  if (r.issues.length > 0) cur.fail++;
  byCat.set(r.category, cur);
}
for (const [cat, st] of byCat) {
  console.log(`  ${cat}: ${st.total - st.fail}/${st.total} pass (${st.fail} fail)`);
}

if (failures.length > 0) {
  console.log(`\nFailures (${failures.length}):`);
  for (const f of failures) {
    console.log(`  [${f.category}/${f.specClass}] ${f.id}: ${f.issues.join(" | ")}`);
  }
  process.exit(1);
}
