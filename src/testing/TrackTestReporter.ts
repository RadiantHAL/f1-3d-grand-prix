export type TrackTestStatus = "PASS" | "FAIL" | "WARNING";

export interface TrackMetrics {
  totalLengthM: number;
  pointCount: number;
  halfWidthM: number;
  barrierDistM: number;
  elevationMinM: number;
  elevationMaxM: number;
  elevationDeltaM: number;
  maxGradePct: number;
  seamGapM: number;
  maxGroundDeltaM: number;
  maxWheelStepM: number;
  pitEntryOk: boolean;
  pitExitOk: boolean;
  pitBoxesTested: number;
  meshCount: number;
  triangleCount: number;
  estimatedGeomBytes: number;
  buildTimeMs: number;
  floatingProps: number;
  clippingProps: number;
}

export interface TrackTestResult {
  trackId: string;
  trackName: string;
  geometry: boolean;
  vehicleGrounding: boolean;
  collisions: boolean;
  pitLane: boolean;
  environment: boolean;
  navigation: boolean;
  performance: boolean;
  errors: string[];
  warnings: string[];
  metrics: TrackMetrics;
  score: number;
  status: TrackTestStatus;
}

export interface SuiteReport {
  timestamp: string;
  totalMaps: number;
  testedMaps: number;
  passedMaps: number;
  warningMaps: number;
  failedMaps: number;
  validationPct: number;
  results: TrackTestResult[];
}

export function buildSuiteReport(results: TrackTestResult[]): SuiteReport {
  const totalMaps = results.length;
  const passedMaps = results.filter((r) => r.status === "PASS").length;
  const warningMaps = results.filter((r) => r.status === "WARNING").length;
  const failedMaps = results.filter((r) => r.status === "FAIL").length;
  const validationPct =
    totalMaps === 0 ? 0 : Math.round(((passedMaps + warningMaps) / totalMaps) * 100);

  return {
    timestamp: new Date().toISOString(),
    totalMaps,
    testedMaps: totalMaps,
    passedMaps,
    warningMaps,
    failedMaps,
    validationPct,
    results,
  };
}

export function formatConsoleReport(report: SuiteReport): string {
  const lines: string[] = [];
  lines.push(
    `=== TRACK VALIDATION REPORT (${report.testedMaps}/${report.totalMaps} maps | PASS ${report.passedMaps} | WARN ${report.warningMaps} | FAIL ${report.failedMaps} | ${report.validationPct}%) ===`
  );
  lines.push(
    `${"TRACK".padEnd(28)} ${"GEO"} ${"GND"} ${"COL"} ${"PIT"} ${"ENV"} ${"NAV"} ${"PRF"} ${"SCORE".padStart(5)}  STATUS`
  );
  const b = (ok: boolean) => (ok ? " OK" : "ERR");
  for (const r of report.results) {
    lines.push(
      `${r.trackName.slice(0, 28).padEnd(28)} ${b(r.geometry)} ${b(r.vehicleGrounding)} ${b(r.collisions)} ${b(r.pitLane)} ${b(r.environment)} ${b(r.navigation)} ${b(r.performance)} ${String(r.score).padStart(5)}  ${r.status}`
    );
    for (const err of r.errors) {
      lines.push(`   [ERROR] ${err}`);
    }
    for (const warn of r.warnings) {
      lines.push(`   [WARN]  ${warn}`);
    }
  }
  return lines.join("\n");
}

export function exportReportAsJson(report: SuiteReport): string {
  return JSON.stringify(report, null, 2);
}
