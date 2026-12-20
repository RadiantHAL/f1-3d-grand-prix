import * as THREE from "three";
import type { Track } from "../game/Track";

export interface EnvironmentCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
  floatingProps: number;
  clippingProps: number;
}

/**
 * Inspects rendered scenery props inside trackRoot for:
 * - Finite world transforms
 * - Ground contact relative to actual terrainHeightAt(x, z) (catches y=0 floating/buried trees!)
 * - Grandstand footprint collisions (catches trees clipping through grandstands)
 * - Track corridor intrusion (catches scenery spawning on asphalt)
 */
export function runEnvironmentTests(track: Track, root: THREE.Group): EnvironmentCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  root.updateMatrixWorld(true);

  const grandstands: Array<{ x: number; z: number }> = [];
  const props: Array<{ obj: THREE.Object3D; kind: string; x: number; y: number; z: number }> = [];

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();

  // Prefer explicit propKind tags, check InstancedMesh forests, plus raw primitive poles
  root.traverse((obj) => {
    const kind = obj.userData?.propKind as string | undefined;
    if (kind === "grandstand") {
      grandstands.push({ x: obj.position.x, z: obj.position.z });
      return;
    }
    if (obj instanceof THREE.InstancedMesh && obj.geometry instanceof THREE.CylinderGeometry) {
      const halfH = (obj.geometry.parameters.height ?? 0) * 0.5;
      // Only validate actual tree trunks & tyre barriers against ground contact
      if (kind !== "instanced_tree" && kind !== "tyre_barrier") return;
      for (let i = 0; i < obj.count; i++) {
        // For 3-tier stacked tyre barriers, validate the base tier sitting on track level
        if (kind === "tyre_barrier" && i % 3 !== 0) continue;
        obj.getMatrixAt(i, tmpMat);
        tmpPos.setFromMatrixPosition(tmpMat);
        const sY = new THREE.Vector3().setFromMatrixScale(tmpMat).y;
        props.push({
          obj,
          kind,
          x: tmpPos.x,
          y: tmpPos.y - halfH * sY,
          z: tmpPos.z,
        });
      }
      return;
    }
    if (kind === "tree" || kind === "building" || kind === "lamp") {
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      // Buildings are centered vertically at by + h/2, so check their base
      const baseY =
        kind === "building" && obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BoxGeometry
          ? wp.y - (obj.geometry.parameters.height ?? 0) * 0.5
          : wp.y;
      props.push({ obj, kind, x: wp.x, y: baseY, z: wp.z });
      return;
    }
    // Catch untagged scenery cylinders (tree trunks / lamp poles) placed at fixed y = 0 on elevated terrain
    if (
      !kind &&
      obj instanceof THREE.Mesh &&
      obj.geometry instanceof THREE.CylinderGeometry &&
      obj.parent === root
    ) {
      const h = obj.geometry.parameters.height ?? 0;
      if (h >= 1.8 && h <= 14.0) {
        const baseY = obj.position.y - h * 0.5;
        props.push({ obj, kind: "untagged_prop", x: obj.position.x, y: baseY, z: obj.position.z });
      }
    }
  });

  // Also check recorded grandstand anchors if stored on userData
  const gsList = root.userData?.grandstandPositions as Array<{ x: number; z: number }> | undefined;
  if (Array.isArray(gsList)) {
    for (const g of gsList) grandstands.push(g);
  }

  let floatingProps = 0;
  let clippingProps = 0;
  let roadIntrusionProps = 0;

  const getGroundY = (x: number, z: number): number => {
    if (typeof (track as unknown as { getTerrainHeight?: (x: number, z: number) => number }).getTerrainHeight === "function") {
      return (track as unknown as { getTerrainHeight: (x: number, z: number) => number }).getTerrainHeight(x, z);
    }
    return track.query(x, z).y;
  };

  for (const prop of props) {
    if (!Number.isFinite(prop.x) || !Number.isFinite(prop.y) || !Number.isFinite(prop.z)) {
      errors.push(`Non-finite scenery position detected (${prop.kind})`);
      continue;
    }

    const q = track.query(prop.x, prop.z);
    if (q.dist < track.halfWidth + 0.5) {
      roadIntrusionProps++;
    }

    const groundY =
      prop.kind === "tyre_barrier" ? track.pointAtProgress(q.progress).y : getGroundY(prop.x, prop.z);
    const delta = Math.abs(prop.y - groundY);
    if (delta > 1.8) {
      floatingProps++;
    }

    for (const gs of grandstands) {
      if (Math.hypot(prop.x - gs.x, prop.z - gs.z) < 16.5) {
        clippingProps++;
        break;
      }
    }
  }

  if (roadIntrusionProps > 0) {
    errors.push(`${roadIntrusionProps} scenery object(s) intruding onto main track asphalt`);
  }
  if (floatingProps > 0) {
    errors.push(`${floatingProps} scenery prop(s) floating or buried > 1.8 m off terrain`);
  }
  if (clippingProps > 0) {
    errors.push(`${clippingProps} scenery prop(s) clipping inside grandstand footprint`);
  }
  if (props.length === 0) {
    warnings.push("No trackside scenery props detected (Blender GLB props may not be preloaded in headless mode)");
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    floatingProps,
    clippingProps,
  };
}
