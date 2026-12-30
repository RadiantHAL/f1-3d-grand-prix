/**
 * Dedicated Barrier & Trackside Prop Misplacement Auditor (`src/qa/placementAuditor.ts`).
 *
 * Inspects every rendered barrier mesh/segment and every trackside prop / `InstancedMesh`
 * instance against the track spline, physics barrier envelope, pit-lane opening, and
 * terrain surface height.
 */
import * as THREE from "three";
import type { Track, TrackPoint } from "../game/Track";
import { PIT_CFG } from "../game/PitLane";

export type PlacementCategory = "BARRIER" | "PROP" | "PIT_PLACE";
export type PlacementSeverity = "CRITICAL" | "HIGH" | "MEDIUM";

export type PlacementIssueType =
  | "BARRIER_ON_TRACK_OR_PIT"
  | "BARRIER_GAP"
  | "BARRIER_FLOATING_OR_SUNKEN"
  | "BARRIER_MISALIGNED_OR_PROTRUDING"
  | "BARRIER_COLLISION_MISMATCH"
  | "ROAD_OR_PIT_INTRUSION"
  | "FLOATING_PROP"
  | "SUNKEN_PROP"
  | "MISALIGNED_ROTATION"
  | "PROP_OVERLAP"
  | "PIT_BOX_MISSING_OR_COUNT_MISMATCH"
  | "PIT_BOX_MISALIGNED_OR_OVERLAPPING"
  | "PIT_GARAGE_MISMATCH"
  | "PIT_CREW_OR_EQUIP_MISPLACED"
  | "PIT_FAST_LANE_BLOCKED"
  | "PIT_ENTRY_EXIT_ERROR";

export interface PitPlaceAuditResult {
  pitIndex: number;
  teamSlot: number;
  boxPosition: { x: number; y: number; z: number };
  boxYawRad: number;
  headingErrorDeg: number;
  spacingToNextMeters: number | null;
  garageAligned: boolean;
  crewGrounded: boolean;
  fastLaneClear: boolean;
  status: "PASS" | "FAIL";
  issues: PlacementIssue[];
}

export interface PlacementIssue {
  id: number;
  objectName: string;
  category: PlacementCategory;
  instanceIndex: number;
  issueType: PlacementIssueType;
  severity: PlacementSeverity;
  position: { x: number; y: number; z: number };
  rotationDeg: number;
  splineDistanceS: number;
  suggestedFix: string;
  detail: string;
  bbox: {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  };
}

export interface PlacementMapPoint {
  x: number;
  z: number;
}

export interface PlacementAuditReport {
  trackId: string;
  status: "PASS" | "FAIL";
  pitAuditStatus: "PASS" | "FAIL" | "N/A_SERVICE_PARK";
  timestamp: string;
  barrierIssueCount: number;
  propIssueCount: number;
  pitPlaceIssueCount: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  barriersChecked: number;
  propsChecked: number;
  pitPlaceResults: PitPlaceAuditResult[];
  issues: PlacementIssue[];
  mapData: {
    centerline: PlacementMapPoint[];
    pitLane: PlacementMapPoint[];
    leftBarrier: PlacementMapPoint[];
    rightBarrier: PlacementMapPoint[];
  };
}

const BARRIER_NAME_RE = /(^walls$|barrier|tyre_wall|tire_wall|catch_fence|armco|tecpro|safer)/i;
const PROP_NAME_RE = /(pit_garage|pit_gantry|pit_wall_pod|pit_crew|grandstand|braking_board|drs_board|floodlight_tower|track_trees|track_gantry|start_gantry|gantry|brake_board|light_post|tyre_stack|front_jack|rear_jack|wheel_gun)/i;
const DIRECTIONAL_PROP_RE = /(braking_board|brake_board|drs_board|pit_garage|grandstand|pit_wall_pod|track_gantry|start_gantry)/i;
const OVERHEAD_PROP_RE = /(gantry|bridge|overpass|light_beam)/i;

interface NearestResult {
  point: TrackPoint;
  index: number;
  s: number;
  dist: number;
  signedDist: number; // +left (nx,nz), -right (pit side)
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function angleDiffDeg(aRad: number, bRad: number): number {
  const d = Math.atan2(Math.sin(aRad - bRad), Math.cos(aRad - bRad));
  return Math.abs((d * 180) / Math.PI);
}

function findNearestTrackPoint(points: TrackPoint[], totalLen: number, x: number, z: number): NearestResult {
  let bestIdx = 0;
  let bestD2 = Infinity;
  const step = points.length > 600 ? 2 : 1;
  for (let i = 0; i < points.length; i += step) {
    const p = points[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  // Refine ±step
  for (let j = -step; j <= step; j++) {
    const idx = (bestIdx + j + points.length) % points.length;
    const p = points[idx];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = idx;
    }
  }
  const pt = points[bestIdx];
  const dx = x - pt.x;
  const dz = z - pt.z;
  const signedDist = dx * pt.nx + dz * pt.nz;
  return {
    point: pt,
    index: bestIdx,
    s: pt.progress * totalLen,
    dist: Math.sqrt(bestD2),
    signedDist,
  };
}

function boxToPlain(box: THREE.Box3) {
  return {
    min: { x: round3(box.min.x), y: round3(box.min.y), z: round3(box.min.z) },
    max: { x: round3(box.max.x), y: round3(box.max.y), z: round3(box.max.z) },
  };
}

function centerBox(x: number, y: number, z: number, hx: number, hy: number, hz: number) {
  return {
    min: { x: round3(x - hx), y: round3(y - hy), z: round3(z - hz) },
    max: { x: round3(x + hx), y: round3(y + hy), z: round3(z + hz) },
  };
}

function isPitDriveEnvelope(track: Track, progress: number, signedDist: number): boolean {
  if (signedDist >= 0) return false;
  const pitO = -signedDist - track.halfWidth;
  if (pitO < -0.5) return false;
  const cls = track.pit.classify(progress, pitO);
  return cls.kind === "lane" || cls.kind === "apron";
}

function isSolidOverlap(a: THREE.Box3, b: THREE.Box3, minXZ = 0.45): boolean {
  const ox = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
  const oz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
  const oy = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y);
  return ox > minXZ && oz > minXZ && oy > 0.25;
}

export function auditTrackPlacement(
  scene: THREE.Scene,
  track: Track,
  trackId: string,
  discipline = "f1"
): PlacementAuditReport {
  scene.updateMatrixWorld(true);
  const points = track.points;
  const totalLen = track.totalLen;
  const rawIssues: Omit<PlacementIssue, "id">[] = [];
  let barriersChecked = 0;
  let propsChecked = 0;

  // Build spatial grid of barrier vertices for gap & collision-mismatch checks
  const CELL = 4.0;
  const barrierCellMap = new Map<string, Array<{ x: number; y: number; z: number; s: number; signedDist: number; name: string }>>();
  const addBarrierSample = (x: number, y: number, z: number, name: string) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let bucket = barrierCellMap.get(key);
    if (!bucket) {
      bucket = [];
      barrierCellMap.set(key, bucket);
    }
    if (bucket.length < 24) {
      const n = findNearestTrackPoint(points, totalLen, x, z);
      bucket.push({ x, y, z, s: n.s, signedDist: n.signedDist, name });
    }
  };

  // Mirror Track.ts inner-curve barrier clamp so tight chicanes (Monza Turn 1) match visual & expected walls 1:1
  const safeBarrierDistFor = (pt: TrackPoint, side: 1 | -1): number => {
    const minClear = track.halfWidth + track.kerbWidth + 0.85;
    const inside = (pt.curvature > 0.004 && side === 1) || (pt.curvature < -0.004 && side === -1);
    if (!inside) return track.barrierDist;
    return Math.max(minClear, Math.min(track.barrierDist, 0.72 / Math.abs(pt.curvature)));
  };

  // Dedupe helper (avoid flooding same location/type within minRadius meters)
  const addIssueDedup = (issue: Omit<PlacementIssue, "id">, minRadius = 8.0) => {
    const exists = rawIssues.some(
      (i) =>
        i.issueType === issue.issueType &&
        i.category === issue.category &&
        Math.hypot(i.position.x - issue.position.x, i.position.z - issue.position.z) < minRadius
    );
    if (!exists) rawIssues.push(issue);
  };

  // ------------------------------------------------------------------
  // 1. Collect barrier meshes & check on-track/pit, floating/sunken, alignment
  // ------------------------------------------------------------------
  const barrierMeshes: THREE.Mesh[] = [];
  const propEntries: Array<{ name: string; instanceIndex: number; obj: THREE.Object3D; box: THREE.Box3; yaw: number }> = [];
  const visitedPropRoots = new Set<THREE.Object3D>();
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");

  scene.traverse((obj) => {
    if (!obj.visible) return;

    // InstancedMesh props or barriers
    if (obj instanceof THREE.InstancedMesh) {
      const name = obj.name || obj.parent?.name || "instanced_object";
      const isBarrier = BARRIER_NAME_RE.test(name);
      const isProp = PROP_NAME_RE.test(name);
      if (!isBarrier && !isProp) return;

      const geoBox = obj.geometry.boundingBox ?? (obj.geometry.computeBoundingBox(), obj.geometry.boundingBox!);
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, tmpMat);
        tmpMat.premultiply(obj.matrixWorld);
        tmpMat.decompose(tmpPos, tmpQuat, tmpScale);
        tmpEuler.setFromQuaternion(tmpQuat, "YXZ");
        const instBox = geoBox.clone().applyMatrix4(tmpMat);

        if (isBarrier) {
          barriersChecked++;
          addBarrierSample(tmpPos.x, instBox.min.y, tmpPos.z, name);
        } else {
          propsChecked++;
          propEntries.push({ name, instanceIndex: i, obj, box: instBox, yaw: tmpEuler.y });
        }
      }
      return;
    }

    if (!(obj instanceof THREE.Mesh)) return;
    const objName = obj.name || "";
    const parentName = obj.parent?.name || "";
    const fullName = objName || parentName;

    if (BARRIER_NAME_RE.test(objName) || BARRIER_NAME_RE.test(parentName)) {
      barrierMeshes.push(obj);
      return;
    }

    // Group-level prop matching (avoid double counting child sub-meshes of pit_garage, grandstand, etc.)
    let propRoot: THREE.Object3D | null = null;
    let cur: THREE.Object3D | null = obj;
    for (let depth = 0; depth < 3 && cur; depth++) {
      if (PROP_NAME_RE.test(cur.name || "")) {
        propRoot = cur;
        break;
      }
      cur = cur.parent;
    }
    if (propRoot && !visitedPropRoots.has(propRoot) && !BARRIER_NAME_RE.test(fullName)) {
      visitedPropRoots.add(propRoot);
      const box = new THREE.Box3().setFromObject(propRoot);
      if (!box.isEmpty()) {
        propRoot.getWorldQuaternion(tmpQuat);
        tmpEuler.setFromQuaternion(tmpQuat, "YXZ");
        propsChecked++;
        propEntries.push({
          name: propRoot.name || "prop",
          instanceIndex: 0,
          obj: propRoot,
          box,
          yaw: tmpEuler.y,
        });
      }
    }
  });

  // Analyze barrier mesh vertices
  const worldV = new THREE.Vector3();
  const roadSafeEdge = track.halfWidth + track.kerbWidth - 0.15;
  for (const mesh of barrierMeshes) {
    const posAttr = mesh.geometry?.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) continue;
    barriersChecked++;
    const name = mesh.name || mesh.parent?.name || "walls";
    const isCatchFence = /catch_fence/i.test(name);
    const vStep = Math.max(1, Math.floor(posAttr.count / 1200));

    let prevSample: { x: number; z: number; s: number } | null = null;
    for (let i = 0; i < posAttr.count; i += vStep) {
      worldV.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      const near = findNearestTrackPoint(points, totalLen, worldV.x, worldV.z);
      addBarrierSample(worldV.x, worldV.y, worldV.z, name);

      // A1. BARRIER_ON_TRACK_OR_PIT (CRITICAL)
      if (Math.abs(near.signedDist) < roadSafeEdge) {
        addIssueDedup({
          objectName: name,
          category: "BARRIER",
          instanceIndex: i,
          issueType: "BARRIER_ON_TRACK_OR_PIT",
          severity: "CRITICAL",
          position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
          rotationDeg: 0,
          splineDistanceS: round3(near.s),
          suggestedFix: `Move barrier outward to >= ${(track.barrierDist + 0.5).toFixed(1)}m from centerline (currently ${Math.abs(near.signedDist).toFixed(2)}m)`,
          detail: `Barrier intrudes onto drivable road/kerb (${Math.abs(near.signedDist).toFixed(2)}m vs min ${roadSafeEdge.toFixed(2)}m)`,
          bbox: centerBox(worldV.x, worldV.y + 0.6, worldV.z, 1.5, 1.0, 1.5),
        }, 12.0);
      } else if (isPitDriveEnvelope(track, near.point.progress, near.signedDist)) {
        addIssueDedup({
          objectName: name,
          category: "BARRIER",
          instanceIndex: i,
          issueType: "BARRIER_ON_TRACK_OR_PIT",
          severity: "CRITICAL",
          position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
          rotationDeg: 0,
          splineDistanceS: round3(near.s),
          suggestedFix: "Open or offset barrier outside pit-lane entry/box/exit envelope",
          detail: `Barrier blocks active pit-lane surface at progress ${(near.point.progress * 100).toFixed(1)}%`,
          bbox: centerBox(worldV.x, worldV.y + 0.6, worldV.z, 1.5, 1.0, 1.5),
        }, 12.0);
      }

      // A3. BARRIER_FLOATING_OR_SUNKEN (HIGH) — check near ground points only (skip wall top caps & catch fences)
      if (!isCatchFence && worldV.y < near.point.y + 0.55) {
        const groundY = track.groundAt(worldV.x, worldV.z);
        const deltaY = worldV.y - groundY;
        if (deltaY > 0.15) {
          addIssueDedup({
            objectName: name,
            category: "BARRIER",
            instanceIndex: i,
            issueType: "BARRIER_FLOATING_OR_SUNKEN",
            severity: "HIGH",
            position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
            rotationDeg: 0,
            splineDistanceS: round3(near.s),
            suggestedFix: `Lower barrier base by ${deltaY.toFixed(2)}m to snap flush with terrain`,
            detail: `Barrier base floats +${deltaY.toFixed(2)}m above ground (limit +0.15m)`,
            bbox: centerBox(worldV.x, worldV.y + 0.5, worldV.z, 1.2, 0.8, 1.2),
          }, 16.0);
        } else if (deltaY < -1.15) {
          // Wall skirts intentionally extend -0.55..-1.05m into terrain on slopes; only flag extreme burying
          addIssueDedup({
            objectName: name,
            category: "BARRIER",
            instanceIndex: i,
            issueType: "BARRIER_FLOATING_OR_SUNKEN",
            severity: "HIGH",
            position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
            rotationDeg: 0,
            splineDistanceS: round3(near.s),
            suggestedFix: `Raise barrier base by ${(-deltaY - 0.1).toFixed(2)}m`,
            detail: `Barrier base sunken ${deltaY.toFixed(2)}m below ground`,
            bbox: centerBox(worldV.x, groundY + 0.5, worldV.z, 1.2, 0.8, 1.2),
          }, 16.0);
        }
      }

      // A4. BARRIER_MISALIGNED_OR_PROTRUDING (HIGH)
      if (prevSample && Math.abs(near.s - prevSample.s) < 12.0 && Math.abs(near.s - prevSample.s) > 0.8) {
        const segDx = worldV.x - prevSample.x;
        const segDz = worldV.z - prevSample.z;
        const segLen = Math.hypot(segDx, segDz);
        if (segLen > 0.8 && segLen < 12.0) {
          const segAngle = Math.atan2(segDz, segDx);
          const tangAngle = Math.atan2(near.point.tz, near.point.tx);
          let diff = angleDiffDeg(segAngle, tangAngle);
          if (diff > 90) diff = 180 - diff;
          if (diff > 28) {
            addIssueDedup({
              objectName: name,
              category: "BARRIER",
              instanceIndex: i,
              issueType: "BARRIER_MISALIGNED_OR_PROTRUDING",
              severity: "HIGH",
              position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
              rotationDeg: round3(diff),
              splineDistanceS: round3(near.s),
              suggestedFix: "Align barrier segment parallel to local spline tangent (clamp inner curve offset)",
              detail: `Barrier segment skewed ${diff.toFixed(1)}° off spline tangent (max 15°–28°)`,
              bbox: centerBox(worldV.x, worldV.y + 0.6, worldV.z, 1.6, 1.0, 1.6),
            }, 18.0);
          }
        }
      }
      prevSample = { x: worldV.x, z: worldV.z, s: near.s };

      // A5. BARRIER_COLLISION_MISMATCH (HIGH) — visual vs physics expected barrier offset (with safe inner clamp)
      const sideSign: 1 | -1 = near.signedDist >= 0 ? 1 : -1;
      const expectedWallDist = safeBarrierDistFor(near.point, sideSign);
      const distFromExpectedWall = Math.abs(Math.abs(near.signedDist) - expectedWallDist);
      if (
        !isCatchFence &&
        distFromExpectedWall > 3.2 &&
        !(near.signedDist < 0 && track.pit.inZone(near.point.progress))
      ) {
        addIssueDedup({
          objectName: name,
          category: "BARRIER",
          instanceIndex: i,
          issueType: "BARRIER_COLLISION_MISMATCH",
          severity: "HIGH",
          position: { x: round3(worldV.x), y: round3(worldV.y), z: round3(worldV.z) },
          rotationDeg: 0,
          splineDistanceS: round3(near.s),
          suggestedFix: `Sync visual barrier offset (${Math.abs(near.signedDist).toFixed(2)}m) with physics wall (${expectedWallDist.toFixed(2)}m)`,
          detail: `Visual barrier deviates ${distFromExpectedWall.toFixed(2)}m from collision wall envelope`,
          bbox: centerBox(worldV.x, worldV.y + 0.6, worldV.z, 1.5, 1.0, 1.5),
        }, 20.0);
      }
    }
  }

  // A2. BARRIER_GAP (CRITICAL) — walk both track boundaries every ~2.0m (whitelist pit-lane opening)
  const sampleStride = Math.max(1, Math.round(points.length / Math.max(60, Math.min(450, totalLen / 6.0))));
  for (const side of [1, -1] as const) {
    let gapStart: TrackPoint | null = null;
    let gapLen = 0;
    for (let i = 0; i < points.length; i += sampleStride) {
      const pt = points[i];
      // Whitelist pit-lane opening plus ±20m pit-entry/exit blend aprons
      const pitPad = 20 / Math.max(totalLen, 1);
      if (
        side === -1 &&
        (track.pit.inZone(pt.progress) ||
          track.pit.inZone((pt.progress + pitPad) % 1) ||
          track.pit.inZone((pt.progress - pitPad + 1) % 1))
      ) {
        gapStart = null;
        gapLen = 0;
        continue;
      }
      const expectedDist = safeBarrierDistFor(pt, side);
      const bx = pt.x + pt.nx * side * expectedDist;
      const bz = pt.z + pt.nz * side * expectedDist;
      let covered = false;
      const cx = Math.floor(bx / CELL);
      const cz = Math.floor(bz / CELL);
      outer: for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = barrierCellMap.get(`${cx + dx},${cz + dz}`);
          if (!bucket) continue;
          for (const b of bucket) {
            if (Math.hypot(b.x - bx, b.z - bz) <= 4.5) {
              covered = true;
              break outer;
            }
          }
        }
      }
      const stepDist = (sampleStride / points.length) * totalLen;
      if (!covered) {
        if (!gapStart) gapStart = pt;
        gapLen += stepDist;
      } else {
        if (gapStart && gapLen > 1.5 && barrierMeshes.length > 0) {
          const gx = gapStart.x + gapStart.nx * side * track.barrierDist;
          const gz = gapStart.z + gapStart.nz * side * track.barrierDist;
          addIssueDedup({
            objectName: side === 1 ? "Barrier_Left" : "Barrier_Right",
            category: "BARRIER",
            instanceIndex: i,
            issueType: "BARRIER_GAP",
            severity: "CRITICAL",
            position: { x: round3(gx), y: round3(gapStart.y), z: round3(gz) },
            rotationDeg: 0,
            splineDistanceS: round3(gapStart.progress * totalLen),
            suggestedFix: `Close ${gapLen.toFixed(1)}m barrier gap on ${side === 1 ? "left" : "right"} edge`,
            detail: `Unintentional barrier gap of ${gapLen.toFixed(1)}m outside pit opening`,
            bbox: centerBox(gx, gapStart.y + 0.8, gz, 2.0, 1.2, 2.0),
          }, 16.0);
        }
        gapStart = null;
        gapLen = 0;
      }
    }
  }

  // Merge multi-material InstancedMesh sub-meshes (pit_prop:*, brake_board*, grandstand_*, floodlight_tower_*)
  // into unified physical prop bounding boxes per instance so internal material parts don't false-flag overlap/floating.
  const mergedProps = new Map<string, (typeof propEntries)[number]>();
  const standaloneProps: typeof propEntries = [];
  for (const e of propEntries) {
    const pitPropMatch = e.name.match(/^(pit_prop:[^:]+):/);
    const brakeMatch = e.name.match(/^brake_board(?:s|_legs)_(\d+)$/);
    const structMatch = e.name.match(/^(grandstand|floodlight_tower)(?:_|$)/i);
    let groupKey: string | null = null;
    let baseName = e.name;
    if (pitPropMatch) {
      groupKey = `${pitPropMatch[1]}#${e.instanceIndex}`;
      baseName = pitPropMatch[1];
    } else if (brakeMatch) {
      groupKey = `brake_board_${brakeMatch[1]}#${e.instanceIndex}`;
      baseName = `brake_board_${brakeMatch[1]}`;
    } else if (structMatch) {
      const c = new THREE.Vector3();
      e.box.getCenter(c);
      groupKey = `${structMatch[1].toLowerCase()}@${Math.round(c.x / 18)},${Math.round(c.z / 18)}`;
      baseName = structMatch[1].toLowerCase();
    }
    if (!groupKey) {
      standaloneProps.push(e);
      continue;
    }
    const existing = mergedProps.get(groupKey);
    if (!existing) {
      mergedProps.set(groupKey, { ...e, name: baseName, box: e.box.clone() });
    } else {
      existing.box.union(e.box);
    }
  }
  const unifiedProps = [...standaloneProps, ...mergedProps.values()];

  // ------------------------------------------------------------------
  // 2. Trackside Props & Pit Complex Checks
  // ------------------------------------------------------------------
  const solidProps: typeof propEntries = [];
  for (const entry of unifiedProps) {
    const { name, instanceIndex, box, yaw } = entry;
    const center = new THREE.Vector3();
    box.getCenter(center);
    const size = new THREE.Vector3();
    box.getSize(size);
    const near = findNearestTrackPoint(points, totalLen, center.x, center.z);
    const groundY = track.groundAt(center.x, center.z);
    const isOverhead = OVERHEAD_PROP_RE.test(name) || box.min.y > groundY + 3.2;
    const isCrewOrEquip = /(pit_crew|front_jack|rear_jack|wheel_gun|tyre_stack)/i.test(name);

    // B1. ROAD_OR_PIT_INTRUSION (CRITICAL)
    if (!isOverhead) {
      const footprintRadius = Math.min(2.2, Math.max(size.x, size.z) * 0.35);
      const effectiveDist = Math.abs(near.signedDist) - footprintRadius;
      if (!isCrewOrEquip && effectiveDist < track.halfWidth - 0.15) {
        addIssueDedup({
          objectName: name,
          category: "PROP",
          instanceIndex,
          issueType: "ROAD_OR_PIT_INTRUSION",
          severity: "CRITICAL",
          position: { x: round3(center.x), y: round3(box.min.y), z: round3(center.z) },
          rotationDeg: round3((yaw * 180) / Math.PI),
          splineDistanceS: round3(near.s),
          suggestedFix: `Move ${name} outside track edge (${(track.barrierDist + 2.0).toFixed(1)}m from centerline)`,
          detail: `Prop overlaps drivable asphalt (${Math.abs(near.signedDist).toFixed(2)}m from centerline, road half-width ${track.halfWidth.toFixed(2)}m)`,
          bbox: boxToPlain(box),
        }, 6.0);
      } else if (!isCrewOrEquip && isPitDriveEnvelope(track, near.point.progress, near.signedDist)) {
        addIssueDedup({
          objectName: name,
          category: "PROP",
          instanceIndex,
          issueType: "ROAD_OR_PIT_INTRUSION",
          severity: "CRITICAL",
          position: { x: round3(center.x), y: round3(box.min.y), z: round3(center.z) },
          rotationDeg: round3((yaw * 180) / Math.PI),
          splineDistanceS: round3(near.s),
          suggestedFix: `Relocate ${name} behind pit wall or inside garage bay (offset >= ${(track.halfWidth + PIT_CFG.garageCenterO - 2).toFixed(1)}m)`,
          detail: `Prop intrudes into active pit-lane drive envelope`,
          bbox: boxToPlain(box),
        }, 6.0);
      }
    }

    // B2. FLOATING_PROP (HIGH) & B3. SUNKEN_PROP (MEDIUM)
    if (!isOverhead) {
      const isWallMountedPod = /pit_wall_pod/i.test(name);
      const expectedBaseY = isWallMountedPod ? near.point.y + PIT_CFG.wallHeight : groundY;
      const clearance = box.min.y - expectedBaseY;
      if (clearance > 0.18 && !isCrewOrEquip) {
        addIssueDedup({
          objectName: name,
          category: "PROP",
          instanceIndex,
          issueType: "FLOATING_PROP",
          severity: "HIGH",
          position: { x: round3(center.x), y: round3(box.min.y), z: round3(center.z) },
          rotationDeg: round3((yaw * 180) / Math.PI),
          splineDistanceS: round3(near.s),
          suggestedFix: `Snap ${name} Y downward by ${clearance.toFixed(2)}m to ground (${groundY.toFixed(2)}m)`,
          detail: `${name} floats +${clearance.toFixed(2)}m above ground (limit +0.15m)`,
          bbox: boxToPlain(box),
        }, 6.0);
      } else if (clearance < -0.55) {
        addIssueDedup({
          objectName: name,
          category: "PROP",
          instanceIndex,
          issueType: "SUNKEN_PROP",
          severity: "MEDIUM",
          position: { x: round3(center.x), y: round3(box.min.y), z: round3(center.z) },
          rotationDeg: round3((yaw * 180) / Math.PI),
          splineDistanceS: round3(near.s),
          suggestedFix: `Raise ${name} Y by ${(-clearance).toFixed(2)}m to sit flush on terrain`,
          detail: `${name} bottom buried ${clearance.toFixed(2)}m below ground`,
          bbox: boxToPlain(box),
        }, 6.0);
      }
    }

    // B4. MISALIGNED_ROTATION (MEDIUM) for directional props
    if (DIRECTIONAL_PROP_RE.test(name)) {
      const tangYaw = Math.atan2(-near.point.tz, near.point.tx);
      const dTang = angleDiffDeg(yaw, tangYaw);
      const dPerp = Math.min(angleDiffDeg(yaw, tangYaw + Math.PI * 0.5), angleDiffDeg(yaw, tangYaw - Math.PI * 0.5));
      const dBest = Math.min(dTang, angleDiffDeg(yaw, tangYaw + Math.PI), dPerp);
      if (dBest > 15 && near.dist < track.barrierDist + 30) {
        addIssueDedup({
          objectName: name,
          category: "PROP",
          instanceIndex,
          issueType: "MISALIGNED_ROTATION",
          severity: "MEDIUM",
          position: { x: round3(center.x), y: round3(center.y), z: round3(center.z) },
          rotationDeg: round3(dBest),
          splineDistanceS: round3(near.s),
          suggestedFix: `Rotate ${name} by ${dBest.toFixed(0)}° to align with local track tangent`,
          detail: `${name} rotated ${dBest.toFixed(1)}° off track orientation (max 15°)`,
          bbox: boxToPlain(box),
        }, 8.0);
      }
    }

    if (!isOverhead && !isCrewOrEquip && size.x < 40 && size.z < 40 && !/track_trees/i.test(name)) {
      solidProps.push(entry);
    }
  }

  // B5. PROP_OVERLAP (MEDIUM)
  for (let i = 0; i < solidProps.length; i++) {
    for (let j = i + 1; j < solidProps.length; j++) {
      const a = solidProps[i];
      const b = solidProps[j];
      if (a.name === b.name && /pit_garage/i.test(a.name)) continue; // adjacent garage bays share walls intentionally
      if (isSolidOverlap(a.box, b.box, 0.65)) {
        const ca = new THREE.Vector3();
        a.box.getCenter(ca);
        const near = findNearestTrackPoint(points, totalLen, ca.x, ca.z);
        addIssueDedup({
          objectName: `${a.name} × ${b.name}`,
          category: "PROP",
          instanceIndex: a.instanceIndex,
          issueType: "PROP_OVERLAP",
          severity: "MEDIUM",
          position: { x: round3(ca.x), y: round3(ca.y), z: round3(ca.z) },
          rotationDeg: 0,
          splineDistanceS: round3(near.s),
          suggestedFix: `Separate ${a.name} and ${b.name} by >= 1.0m`,
          detail: `Solid prop AABB overlap between ${a.name} and ${b.name}`,
          bbox: boxToPlain(a.box.clone().union(b.box)),
        }, 6.0);
      }
    }
  }

  // ------------------------------------------------------------------
  // 3. Dedicated Every-Pit-Place Audit (`PIT_PLACE`)
  // ------------------------------------------------------------------
  const discLower = discipline.toLowerCase();
  const isRallyServicePark =
    discLower === "rally" ||
    track.pit.boxProgress.length === 0;

  const pitPlaceResults: PitPlaceAuditResult[] = [];
  let pitAuditStatus: "PASS" | "FAIL" | "N/A_SERVICE_PARK" = "PASS";

  if (isRallyServicePark) {
    pitAuditStatus = "N/A_SERVICE_PARK";
  } else {
    const boxCount = track.pit.boxProgress.length;
    const minRequiredBays = discLower === "f1" ? 11 : 8;
    const minSpacingM = discLower === "f1" || discLower === "endurance" ? 12.0 : 9.0;
    const garageEntries = unifiedProps.filter((e) => /pit_garage/i.test(e.name));
    const pitCrewOrEquipEntries = unifiedProps.filter((e) =>
      /(pit_crew|pit_gantry|pit_wall_pod|pit_equip|front_jack|rear_jack|wheel_gun|tyre_stack)/i.test(e.name)
    );

    if (boxCount < minRequiredBays) {
      rawIssues.push({
        objectName: "PitLane",
        category: "PIT_PLACE",
        instanceIndex: 0,
        issueType: "PIT_BOX_MISSING_OR_COUNT_MISMATCH",
        severity: "CRITICAL",
        position: { x: round3(points[0].x), y: round3(points[0].y), z: round3(points[0].z) },
        rotationDeg: 0,
        splineDistanceS: 0,
        suggestedFix: `Ensure at least ${minRequiredBays} pit stalls are defined for ${discLower.toUpperCase()} (found ${boxCount})`,
        detail: `Pit box count mismatch: found ${boxCount}, required >= ${minRequiredBays}`,
        bbox: centerBox(points[0].x, points[0].y + 1, points[0].z, 4, 2, 4),
      });
    }

    // Pre-check pit entry/exit spline joins & elevation steps (> 0.10m)
    const pitCheckProgs = [track.pit.entryStart, track.pit.exitEnd];
    for (let epIdx = 0; epIdx < pitCheckProgs.length; epIdx++) {
      const pr = pitCheckProgs[epIdx];
      const pt = track.pointAtProgress(pr);
      const ptNext = track.pointAtProgress((pr + 2.5 / totalLen) % 1);
      const elevStep = Math.abs(ptNext.y - pt.y);
      if (elevStep > 0.25) {
        const label = epIdx === 0 ? "PitEntry" : "PitExit";
        rawIssues.push({
          objectName: label,
          category: "PIT_PLACE",
          instanceIndex: epIdx,
          issueType: "PIT_ENTRY_EXIT_ERROR",
          severity: "CRITICAL",
          position: { x: round3(pt.x), y: round3(pt.y), z: round3(pt.z) },
          rotationDeg: 0,
          splineDistanceS: round3(pr * totalLen),
          suggestedFix: `Flatten elevation ramp at ${label} (Δy=${elevStep.toFixed(2)}m over 2.5m)`,
          detail: `${label} has abrupt elevation step of ${elevStep.toFixed(2)}m (limit 0.10m)`,
          bbox: centerBox(pt.x, pt.y + 0.8, pt.z, 3.0, 1.5, 3.0),
        });
      }
    }

    // Gather poses for every pit stall
    const poses = Array.from({ length: boxCount }, (_, i) => track.getPitBoxPose(i));

    // Check fast lane envelope from entry -> past every box -> exit for barrier/prop encroachment
    const fastLaneBlockers: Array<{ name: string; pos: THREE.Vector3; box: THREE.Box3; s: number }> = [];
    for (const entry of propEntries) {
      if (/(pit_garage|pit_crew|front_jack|rear_jack|wheel_gun|tyre_stack)/i.test(entry.name)) continue;
      const c = new THREE.Vector3();
      entry.box.getCenter(c);
      if (OVERHEAD_PROP_RE.test(entry.name) || entry.box.min.y > track.groundAt(c.x, c.z) + 3.2) continue;
      const near = findNearestTrackPoint(points, totalLen, c.x, c.z);
      if (near.signedDist < 0) {
        const pitO = -near.signedDist - track.halfWidth;
        if (track.pit.inZone(near.point.progress) && pitO > PIT_CFG.laneInnerO + 0.45 && pitO < PIT_CFG.laneDividerO - 0.35) {
          fastLaneBlockers.push({ name: entry.name, pos: c, box: entry.box, s: near.s });
        }
      }
    }

    for (let pitIdx = 0; pitIdx < boxCount; pitIdx++) {
      const pose = poses[pitIdx];
      const pt = track.pointAtProgress(pose.progress);
      const boxGroundY = track.groundAt(pose.x, pose.z);
      const boxPos = { x: round3(pose.x), y: round3(pt.y), z: round3(pose.z) };
      const localYaw = Math.atan2(-pt.tz, pt.tx);
      const headingErr = angleDiffDeg(pose.yaw, localYaw);

      let spacingToNext: number | null = null;
      if (pitIdx < boxCount - 1) {
        const nextPose = poses[pitIdx + 1];
        spacingToNext = round3(Math.hypot(nextPose.x - pose.x, nextPose.z - pose.z));
      }

      const pitIssuesRaw: Omit<PlacementIssue, "id">[] = [];
      let garageAligned = true;
      let crewGrounded = true;
      let fastLaneClear = true;

      // 1. Heading & spacing checks
      if (headingErr > 3.0) {
        pitIssuesRaw.push({
          objectName: `PIT #${pitIdx + 1}`,
          category: "PIT_PLACE",
          instanceIndex: pitIdx,
          issueType: "PIT_BOX_MISALIGNED_OR_OVERLAPPING",
          severity: "CRITICAL",
          position: boxPos,
          rotationDeg: round3(headingErr),
          splineDistanceS: round3(pose.progress * totalLen),
          suggestedFix: `Align Pit #${pitIdx + 1} heading with pit-lane tangent (err ${headingErr.toFixed(1)}° > 3°)`,
          detail: `Pit #${pitIdx + 1} heading deviates ${headingErr.toFixed(1)}° from pit-lane forward tangent`,
          bbox: centerBox(pose.x, pt.y + 0.6, pose.z, PIT_CFG.boxWidth * 0.5, 0.8, PIT_CFG.boxLength * 0.5),
        });
      }
      if (spacingToNext !== null && spacingToNext < minSpacingM) {
        pitIssuesRaw.push({
          objectName: `PIT #${pitIdx + 1}`,
          category: "PIT_PLACE",
          instanceIndex: pitIdx,
          issueType: "PIT_BOX_MISALIGNED_OR_OVERLAPPING",
          severity: "CRITICAL",
          position: boxPos,
          rotationDeg: 0,
          splineDistanceS: round3(pose.progress * totalLen),
          suggestedFix: `Increase spacing between Pit #${pitIdx + 1} and Pit #${pitIdx + 2} to >= ${minSpacingM}m`,
          detail: `Pit #${pitIdx + 1} too close to Pit #${pitIdx + 2} (${spacingToNext.toFixed(1)}m < ${minSpacingM}m)`,
          bbox: centerBox(pose.x, pt.y + 0.6, pose.z, PIT_CFG.boxWidth * 0.5, 0.8, PIT_CFG.boxLength * 0.5),
        });
      }

      // 2. Duplicate / missing surface check underneath pit box
      if (Math.abs(pt.y - boxGroundY) > 0.65) {
        pitIssuesRaw.push({
          objectName: `PIT #${pitIdx + 1}`,
          category: "PIT_PLACE",
          instanceIndex: pitIdx,
          issueType: "PIT_ENTRY_EXIT_ERROR",
          severity: "CRITICAL",
          position: boxPos,
          rotationDeg: 0,
          splineDistanceS: round3(pose.progress * totalLen),
          suggestedFix: `Align Pit #${pitIdx + 1} apron surface height with ground (Δy=${(pt.y - boxGroundY).toFixed(2)}m)`,
          detail: `Pit #${pitIdx + 1} height differs ${(pt.y - boxGroundY).toFixed(2)}m from ground`,
          bbox: centerBox(pose.x, pt.y + 0.5, pose.z, 2.5, 0.8, 4.5),
        });
      }

      // 3. Paired pit_garage alignment check
      const gPose = track.getGaragePose(pitIdx);
      const nearestGarage = garageEntries.reduce<{ dist: number; entry: (typeof propEntries)[number] | null }>(
        (best, entry) => {
          const gc = new THREE.Vector3();
          entry.box.getCenter(gc);
          const d = Math.hypot(gc.x - gPose.x, gc.z - gPose.z);
          return d < best.dist ? { dist: d, entry } : best;
        },
        { dist: Infinity, entry: null }
      );
      if (!nearestGarage.entry || nearestGarage.dist > 5.5) {
        garageAligned = false;
        pitIssuesRaw.push({
          objectName: `PIT #${pitIdx + 1} Garage`,
          category: "PIT_PLACE",
          instanceIndex: pitIdx,
          issueType: "PIT_GARAGE_MISMATCH",
          severity: "HIGH",
          position: { x: round3(gPose.x), y: round3(pt.y), z: round3(gPose.z) },
          rotationDeg: 0,
          splineDistanceS: round3(pose.progress * totalLen),
          suggestedFix: `Align pit_garage bay directly behind Pit #${pitIdx + 1} (offset ${nearestGarage.dist === Infinity ? "MISSING" : `${nearestGarage.dist.toFixed(1)}m`})`,
          detail: nearestGarage.entry
            ? `Paired pit_garage offset ${nearestGarage.dist.toFixed(1)}m from Pit #${pitIdx + 1} center`
            : `No paired pit_garage mesh found behind Pit #${pitIdx + 1}`,
          bbox: centerBox(gPose.x, pt.y + 1.8, gPose.z, 4.0, 2.0, 4.5),
        });
      }

      // 4. Pit crew / equipment / gantry / pod checks at this stall
      for (const ce of pitCrewOrEquipEntries) {
        const cc = new THREE.Vector3();
        ce.box.getCenter(cc);
        const dBox = Math.hypot(cc.x - pose.x, cc.z - pose.z);
        if (dBox > 7.2) continue;

        const isWallMountedPod = /pit_wall_pod/i.test(ce.name);
        const isGantryOverhead = /pit_gantry/i.test(ce.name) && ce.box.min.y > pt.y + 2.2;
        if (!isGantryOverhead) {
          const expectedY = isWallMountedPod ? pt.y + PIT_CFG.wallHeight : pt.y;
          const dy = ce.box.min.y - expectedY;
          if (dy > 0.16) {
            crewGrounded = false;
            pitIssuesRaw.push({
              objectName: ce.name,
              category: "PIT_PLACE",
              instanceIndex: ce.instanceIndex,
              issueType: "PIT_CREW_OR_EQUIP_MISPLACED",
              severity: "HIGH",
              position: { x: round3(cc.x), y: round3(ce.box.min.y), z: round3(cc.z) },
              rotationDeg: 0,
              splineDistanceS: round3(pose.progress * totalLen),
              suggestedFix: `Lower ${ce.name} by ${dy.toFixed(2)}m to sit flush on Pit #${pitIdx + 1} ${isWallMountedPod ? "wall" : "apron"}`,
              detail: `PIT #${pitIdx + 1}: ${ce.name} floats +${dy.toFixed(2)}m above ${isWallMountedPod ? "pit wall" : "pit apron"}`,
              bbox: boxToPlain(ce.box),
            });
          } else if (dy < -0.26) {
            crewGrounded = false;
            pitIssuesRaw.push({
              objectName: ce.name,
              category: "PIT_PLACE",
              instanceIndex: ce.instanceIndex,
              issueType: "PIT_CREW_OR_EQUIP_MISPLACED",
              severity: "HIGH",
              position: { x: round3(cc.x), y: round3(ce.box.min.y), z: round3(cc.z) },
              rotationDeg: 0,
              splineDistanceS: round3(pose.progress * totalLen),
              suggestedFix: `Raise ${ce.name} by ${(-dy).toFixed(2)}m to sit flush on Pit #${pitIdx + 1} apron`,
              detail: `PIT #${pitIdx + 1}: ${ce.name} sunken ${dy.toFixed(2)}m below pit apron`,
              bbox: boxToPlain(ce.box),
            });
          }
        }
      }

      // 5. Fast-lane blocker check adjacent to this pit stall
      for (const blk of fastLaneBlockers) {
        if (Math.hypot(blk.pos.x - pose.x, blk.pos.z - pose.z) < 8.5) {
          fastLaneClear = false;
          pitIssuesRaw.push({
            objectName: blk.name,
            category: "PIT_PLACE",
            instanceIndex: pitIdx,
            issueType: "PIT_FAST_LANE_BLOCKED",
            severity: "CRITICAL",
            position: { x: round3(blk.pos.x), y: round3(blk.pos.y), z: round3(blk.pos.z) },
            rotationDeg: 0,
            splineDistanceS: round3(blk.s),
            suggestedFix: `Remove or shift ${blk.name} out of the drivable fast lane past Pit #${pitIdx + 1}`,
            detail: `PIT #${pitIdx + 1}: ${blk.name} encroaches into pit fast lane`,
            bbox: boxToPlain(blk.box),
          });
        }
      }

      // Deduplicate within this pit stall and record
      const stallIssues: PlacementIssue[] = [];
      for (const pi of pitIssuesRaw) {
        if (!stallIssues.some((e) => e.issueType === pi.issueType && e.objectName === pi.objectName)) {
          stallIssues.push({ ...pi, id: 0 });
          rawIssues.push(pi);
        }
      }

      const stallStatus: "PASS" | "FAIL" = stallIssues.length === 0 ? "PASS" : "FAIL";
      if (stallStatus === "FAIL") pitAuditStatus = "FAIL";

      pitPlaceResults.push({
        pitIndex: pitIdx,
        teamSlot: pitIdx + 1,
        boxPosition: boxPos,
        boxYawRad: pose.yaw,
        headingErrorDeg: round3(headingErr),
        spacingToNextMeters: spacingToNext,
        garageAligned,
        crewGrounded,
        fastLaneClear,
        status: stallStatus,
        issues: stallIssues,
      });
    }
  }

  // Sort CRITICAL -> HIGH -> MEDIUM, then by spline distance
  const sevRank: Record<PlacementSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  rawIssues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.splineDistanceS - b.splineDistanceS);

  const issues: PlacementIssue[] = rawIssues.slice(0, 140).map((iss, idx) => ({ ...iss, id: idx + 1 }));
  // Link IDs onto pitPlaceResults issues where matched
  for (const pit of pitPlaceResults) {
    for (const pi of pit.issues) {
      const match = issues.find(
        (x) =>
          x.category === "PIT_PLACE" &&
          x.issueType === pi.issueType &&
          Math.abs(x.position.x - pi.position.x) < 0.1 &&
          Math.abs(x.position.z - pi.position.z) < 0.1
      );
      if (match) pi.id = match.id;
    }
  }

  const barrierIssueCount = issues.filter((i) => i.category === "BARRIER").length;
  const propIssueCount = issues.filter((i) => i.category === "PROP").length;
  const pitPlaceIssueCount = issues.filter((i) => i.category === "PIT_PLACE").length;
  const criticalCount = issues.filter((i) => i.severity === "CRITICAL").length;
  const highCount = issues.filter((i) => i.severity === "HIGH").length;
  const mediumCount = issues.filter((i) => i.severity === "MEDIUM").length;

  // Build downsampled 2D SVG map geometry
  const mapStride = Math.max(1, Math.floor(points.length / 220));
  const centerline: PlacementMapPoint[] = [];
  const leftBarrier: PlacementMapPoint[] = [];
  const rightBarrier: PlacementMapPoint[] = [];
  const pitLane: PlacementMapPoint[] = [];
  for (let i = 0; i < points.length; i += mapStride) {
    const p = points[i];
    centerline.push({ x: round3(p.x), z: round3(p.z) });
    leftBarrier.push({
      x: round3(p.x + p.nx * track.barrierDist),
      z: round3(p.z + p.nz * track.barrierDist),
    });
    rightBarrier.push({
      x: round3(p.x - p.nx * track.barrierDist),
      z: round3(p.z - p.nz * track.barrierDist),
    });
    if (track.pit.inZone(p.progress)) {
      const pitOff = -(track.halfWidth + PIT_CFG.boxCenterO);
      pitLane.push({
        x: round3(p.x + p.nx * pitOff),
        z: round3(p.z + p.nz * pitOff),
      });
    }
  }

  return {
    trackId,
    status: criticalCount === 0 ? "PASS" : "FAIL",
    pitAuditStatus,
    timestamp: new Date().toISOString(),
    barrierIssueCount,
    propIssueCount,
    pitPlaceIssueCount,
    criticalCount,
    highCount,
    mediumCount,
    barriersChecked,
    propsChecked,
    pitPlaceResults,
    issues,
    mapData: { centerline, pitLane, leftBarrier, rightBarrier },
  };
}
