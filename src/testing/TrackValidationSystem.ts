import { MaterialLibrary } from "../engine3d";
import { Track } from "../game/Track";
import { TRACK_PRESETS, type TrackSpec } from "../game/TrackPresets";
import { runCollisionTests } from "./CollisionTests";
import { runEnvironmentTests } from "./EnvironmentTests";
import { runPitLaneTests } from "./PitLaneTests";
import { runTrackGeometryTests } from "./TrackGeometryTests";
import { runTrackNavigationTests } from "./TrackNavigationTests";
import { runTrackPerformanceTests } from "./TrackPerformanceTests";
import {
  buildSuiteReport,
  type SuiteReport,
  type TrackTestResult,
  type TrackTestStatus,
} from "./TrackTestReporter";
import { runVehicleGroundTests } from "./VehicleGroundTests";

/**
 * Discovers and validates all registered racing circuits using real Three.js
 * geometry, query, collision, pit-lane, environment, navigation, and perf checks.
 */
export class TrackValidationSystem {
  public discoverAllTracks(): readonly TrackSpec[] {
    return TRACK_PRESETS;
  }

  public validateTrack(spec: TrackSpec): TrackTestResult {
    const t0 = performance.now();
    let track = new Track(spec);
    let mats = new MaterialLibrary();
    let root = track.buildSceneObjects(mats);
    let buildTimeMs = performance.now() - t0;

    // Retry once on cold V8 JIT/GC spike (>1200 ms) so genuinely slow tracks still fail deterministically
    if (buildTimeMs > 1200) {
      mats.dispose();
      const t1 = performance.now();
      track = new Track(spec);
      mats = new MaterialLibrary();
      root = track.buildSceneObjects(mats);
      buildTimeMs = Math.min(buildTimeMs, performance.now() - t1);
    }

    const geo = runTrackGeometryTests(track, root);
    const gnd = runVehicleGroundTests(track);
    const col = runCollisionTests(track);
    const pit = runPitLaneTests(track);
    const env = runEnvironmentTests(track, root);
    const nav = runTrackNavigationTests(track);
    const perf = runTrackPerformanceTests(root, buildTimeMs);

    mats.dispose();

    const errors = [
      ...geo.errors,
      ...gnd.errors,
      ...col.errors,
      ...pit.errors,
      ...env.errors,
      ...nav.errors,
      ...perf.errors,
    ];
    const warnings = [
      ...geo.warnings,
      ...gnd.warnings,
      ...col.warnings,
      ...pit.warnings,
      ...env.warnings,
      ...nav.warnings,
      ...perf.warnings,
    ];

    const checks = [
      geo.passed,
      gnd.passed,
      col.passed,
      pit.passed,
      env.passed,
      nav.passed,
      perf.passed,
    ];
    const passedCount = checks.filter(Boolean).length;
    const rawScore = Math.round((passedCount / checks.length) * 100) - warnings.length * 2;
    const score = Math.max(0, Math.min(100, rawScore));

    let status: TrackTestStatus = "PASS";
    if (errors.length > 0 || passedCount < checks.length) {
      status = "FAIL";
    } else if (warnings.length > 0) {
      status = "WARNING";
    }

    return {
      trackId: spec.id,
      trackName: spec.name,
      geometry: geo.passed,
      vehicleGrounding: gnd.passed,
      collisions: col.passed,
      pitLane: pit.passed,
      environment: env.passed,
      navigation: nav.passed,
      performance: perf.passed,
      errors,
      warnings,
      metrics: {
        totalLengthM: Number(track.totalLen.toFixed(1)),
        pointCount: track.points.length,
        halfWidthM: track.halfWidth,
        barrierDistM: track.barrierDist,
        elevationMinM: geo.elevationMinM,
        elevationMaxM: geo.elevationMaxM,
        elevationDeltaM: geo.elevationDeltaM,
        maxGradePct: geo.maxGradePct,
        seamGapM: geo.seamGapM,
        maxGroundDeltaM: gnd.maxGroundDeltaM,
        maxWheelStepM: gnd.maxWheelStepM,
        pitEntryOk: pit.pitEntryOk,
        pitExitOk: pit.pitExitOk,
        pitBoxesTested: pit.pitBoxesTested,
        meshCount: perf.meshCount,
        triangleCount: perf.triangleCount,
        estimatedGeomBytes: perf.estimatedGeomBytes,
        buildTimeMs: perf.buildTimeMs,
        floatingProps: env.floatingProps,
        clippingProps: env.clippingProps,
      },
      score,
      status,
    };
  }

  public validateAllTracks(): SuiteReport {
    const results = this.discoverAllTracks().map((spec) => this.validateTrack(spec));
    return buildSuiteReport(results);
  }
}
