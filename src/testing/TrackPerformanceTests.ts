import * as THREE from "three";

export interface PerformanceCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
  meshCount: number;
  triangleCount: number;
  estimatedGeomBytes: number;
  buildTimeMs: number;
}

export function runTrackPerformanceTests(
  root: THREE.Group,
  buildTimeMs: number
): PerformanceCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  let meshCount = 0;
  let triangleCount = 0;
  let estimatedGeomBytes = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    const geo = obj.geometry;
    const idx = geo.getIndex();
    const pos = geo.getAttribute("position");
    if (idx) {
      triangleCount += Math.floor(idx.count / 3);
      estimatedGeomBytes += idx.array.byteLength;
    } else if (pos) {
      triangleCount += Math.floor(pos.count / 3);
    }
    for (const attr of Object.values(geo.attributes)) {
      const ba = attr as THREE.BufferAttribute;
      if (ba?.array) estimatedGeomBytes += ba.array.byteLength;
    }
  });

  if (triangleCount > 350_000) {
    errors.push(`Triangle budget exceeded (${triangleCount.toLocaleString()} > 350,000)`);
  } else if (triangleCount > 220_000) {
    warnings.push(`High triangle count (${triangleCount.toLocaleString()})`);
  }

  if (meshCount > 900) {
    errors.push(`Excessive draw calls / mesh count (${meshCount} > 900)`);
  } else if (meshCount > 450) {
    warnings.push(`Elevated mesh count (${meshCount}); consider instancing`);
  }

  if (buildTimeMs > 6000) {
    errors.push(`Slow track build time (${buildTimeMs.toFixed(1)} ms > 6000 ms)`);
  } else if (buildTimeMs > 1200) {
    warnings.push(`Slow track build time (${buildTimeMs.toFixed(1)} ms)`);
  } else if (buildTimeMs > 500) {
    warnings.push(`Moderate track build time (${buildTimeMs.toFixed(1)} ms)`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    meshCount,
    triangleCount,
    estimatedGeomBytes,
    buildTimeMs: Number(buildTimeMs.toFixed(1)),
  };
}
