import { TIRE_SPECS } from "../Car";
import type {
  EngineerTelemetrySnapshot,
  FlagKind,
  TelemetryWarning,
} from "./types";

function fmtNum(val: number | null | undefined, unit = "", digits = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "unavailable";
  return `${val.toFixed(digits)}${unit}`;
}

export function normalizeFlag(raw?: string, scActive = false, vscActive = false): FlagKind {
  if (scActive) return "SC";
  if (vscActive) return "VSC";
  const u = (raw ?? "GREEN").toUpperCase();
  if (u.includes("DOUBLE") && u.includes("YELLOW")) return "DOUBLE_YELLOW";
  if (u.includes("YELLOW")) return "YELLOW";
  if (u.includes("RED")) return "RED";
  if (u.includes("BLUE")) return "BLUE";
  if (u.includes("BLACK")) return "BLACK";
  if (u.includes("CHECKER")) return "CHECKERED";
  if (u.includes("VSC")) return "VSC";
  if (u.includes("SC") || u.includes("SAFETY")) return "SC";
  return "GREEN";
}

export function validateTelemetry(
  snap: EngineerTelemetrySnapshot | null | undefined
): { valid: boolean; errors: string[] } {
  if (!snap) return { valid: false, errors: ["Telemetry snapshot is missing"] };
  const errors: string[] = [];
  if (!Number.isFinite(snap.vehicle.speedKmh) || snap.vehicle.speedKmh < 0) {
    errors.push("Invalid vehicle.speedKmh");
  }
  if (!Number.isFinite(snap.tyres.wearPct) || snap.tyres.wearPct < 0 || snap.tyres.wearPct > 100) {
    errors.push("Invalid tyres.wearPct (must be 0..100)");
  }
  if (!Number.isFinite(snap.ers.batteryPct) || snap.ers.batteryPct < 0 || snap.ers.batteryPct > 100) {
    errors.push("Invalid ers.batteryPct (must be 0..100)");
  }
  if (!(snap.tyres.compound in TIRE_SPECS)) {
    errors.push(`Unknown tyre compound: ${String(snap.tyres.compound)}`);
  }
  if (snap.race.lap < 1 || snap.race.position < 1) {
    errors.push("Invalid race lap or position");
  }
  return { valid: errors.length === 0, errors };
}

export function formatTelemetryForPrompt(snap: EngineerTelemetrySnapshot): string {
  const { vehicle: v, tyres: t, race: r, ers: e, env } = snap;
  const maxDmg = Math.max(v.frontWingDamagePct, v.rearWingDamagePct, v.suspensionDamagePct);
  return [
    `SESSION: ${r.sessionKind.toUpperCase()} | FLAG: ${snap.flag} | SC: ${snap.safetyCarActive ? "YES" : "NO"} | VSC: ${snap.vscActive ? "YES" : "NO"}`,
    `RACE: P${r.position}/${r.totalCars} | Lap ${r.lap}/${r.totalLaps} | GapLeader=${fmtNum(r.gapToLeaderSecs, "s", 1)} | GapAhead=${fmtNum(r.gapAheadSecs, "s", 1)} | GapBehind=${fmtNum(r.gapBehindSecs, "s", 1)} | LastLap=${fmtNum(r.lastLapSecs, "s", 2)} | BestLap=${fmtNum(r.bestLapSecs, "s", 2)} | Penalty=${r.penaltySecs}s | PitStops=${r.pitStopsCompleted} | PitReq=${r.pitRequested ? "YES" : "NO"}`,
    `VEHICLE: Speed=${Math.round(v.speedKmh)}km/h | Gear=${v.gear} | RPM=${fmtNum(v.rpmRatio !== null ? v.rpmRatio * 100 : null, "%")} | Thr=${fmtNum(v.throttlePct, "%")} | Brk=${fmtNum(v.brakePct, "%")} | EngTemp=${fmtNum(v.engineTempC, "C")} | BrkTemp=${fmtNum(v.brakeTempC, "C")} | Damage(FW=${Math.round(v.frontWingDamagePct)}%, RW=${Math.round(v.rearWingDamagePct)}%, Susp=${Math.round(v.suspensionDamagePct)}%, Max=${Math.round(maxDmg)}%) | Fuel=${fmtNum(v.fuelPct, "%")}`,
    `TYRES: Compound=${t.compound.toUpperCase()} | Next=${t.nextCompound.toUpperCase()} | Wear=${Math.round(t.wearPct)}% | EstLife=${fmtNum(t.estimatedLifeLaps, " laps", 1)} | Temps(FL=${fmtNum(t.flTempC, "C")}, FR=${fmtNum(t.frTempC, "C")}, RL=${fmtNum(t.rlTempC, "C")}, RR=${fmtNum(t.rrTempC, "C")}) | WearCorners(FL=${fmtNum(t.flWearPct, "%")}, FR=${fmtNum(t.frWearPct, "%")}, RL=${fmtNum(t.rlWearPct, "%")}, RR=${fmtNum(t.rrWearPct, "%")}) | Pressure=${fmtNum(t.pressurePsi, "psi", 1)}`,
    `ERS: Battery=${Math.round(e.batteryPct)}% | Mode=${e.deploymentMode} | Deploying=${e.boosting ? "YES" : "NO"} | Harvesting=${e.harvesting === null ? "unavailable" : e.harvesting ? "YES" : "NO"} | BattTemp=${fmtNum(e.batteryTempC, "C")}`,
    `ENV: Weather=${env.weather.toUpperCase()} | Air=${fmtNum(env.airTempC, "C")} | Track=${fmtNum(env.trackTempC, "C")} | Rain=${fmtNum(env.rainIntensityPct, "%")} | Grip=${fmtNum(env.trackGripPct, "%")} | Forecast=${env.forecast ?? "unavailable"} | Wind=${fmtNum(env.windSpeedKmh, "km/h")}`,
  ].join("\n");
}

export class TelemetryAnalyzer {
  private lastFlag: FlagKind = "GREEN";
  private lastWarningAt = new Map<string, number>();

  public reset(): void {
    this.lastFlag = "GREEN";
    this.lastWarningAt.clear();
  }

  private canEmit(key: string, nowMs: number, cooldownMs: number): boolean {
    const prev = this.lastWarningAt.get(key) ?? 0;
    if (nowMs - prev < cooldownMs) return false;
    this.lastWarningAt.set(key, nowMs);
    return true;
  }

  public analyzeWarnings(snap: EngineerTelemetrySnapshot): TelemetryWarning[] {
    const now = snap.timestampMs;
    const out: TelemetryWarning[] = [];

    // 1. Flags & safety always take highest priority
    if (snap.flag !== this.lastFlag) {
      const prevFlag = this.lastFlag;
      this.lastFlag = snap.flag;
      const flagMsg = getFlagRadioMessage(snap.flag, prevFlag);
      if (flagMsg) {
        out.push({
          id: `flag-${snap.flag}-${now}`,
          kind: "flag",
          priority: "CRITICAL",
          message: flagMsg,
          timestampMs: now,
        });
      }
    }

    // 2. Severe damage
    const maxDmg = Math.max(
      snap.vehicle.frontWingDamagePct,
      snap.vehicle.rearWingDamagePct,
      snap.vehicle.suspensionDamagePct
    );
    if (maxDmg >= 35 && this.canEmit("damage_high", now, 25_000)) {
      out.push({
        id: `dmg-${now}`,
        kind: "damage",
        priority: "HIGH",
        message: `Significant damage at ${Math.round(maxDmg)} percent. Box for wing check when safe.`,
        timestampMs: now,
      });
    }

    // 3. Weather / wrong tyre mismatch
    if (snap.env.weather === "wet" && snap.tyres.compound !== "wet") {
      if (this.canEmit("weather_wet", now, 30_000)) {
        out.push({
          id: `wx-wet-${now}`,
          kind: "weather",
          priority: "HIGH",
          message: "Heavy rain across the track. Box for Full Wets right away.",
          timestampMs: now,
        });
      }
    } else if (
      snap.env.weather === "damp" &&
      snap.tyres.compound !== "inter" &&
      snap.tyres.compound !== "wet"
    ) {
      if (this.canEmit("weather_damp", now, 30_000)) {
        out.push({
          id: `wx-damp-${now}`,
          kind: "weather",
          priority: "HIGH",
          message: "Track is damp. Recommend boxing for Intermediates.",
          timestampMs: now,
        });
      }
    }

    // 4. Tyre wear warning
    if (snap.tyres.wearPct <= 30 && this.canEmit("tyre_crit", now, 28_000)) {
      const worstCorner = findWorstTyreCorner(snap);
      out.push({
        id: `wear-${now}`,
        kind: "tyre_wear",
        priority: "HIGH",
        message: `${worstCorner} is dropping off fast (${Math.round(snap.tyres.wearPct)}% left). Box, box for fresh ${TIRE_SPECS[snap.tyres.nextCompound].label}s.`,
        timestampMs: now,
      });
    } else if (snap.tyres.wearPct <= 50 && this.canEmit("tyre_mid", now, 45_000)) {
      const worstCorner = findWorstTyreCorner(snap);
      out.push({
        id: `wear-mid-${now}`,
        kind: "tyre_wear",
        priority: "NORMAL",
        message: `${worstCorner} is taking the most wear. Manage your entry speed through high-speed corners.`,
        timestampMs: now,
      });
    }

    // 5. Tyre temperature overheating
    const rearHot = Math.max(snap.tyres.rlTempC ?? 0, snap.tyres.rrTempC ?? 0);
    const frontHot = Math.max(snap.tyres.flTempC ?? 0, snap.tyres.frTempC ?? 0);
    if (rearHot >= 110 && this.canEmit("rear_temp", now, 30_000)) {
      out.push({
        id: `temp-r-${now}`,
        kind: "tyre_temp",
        priority: "HIGH",
        message: "Your rear tyres are overheating. Reduce wheelspin on corner exit.",
        timestampMs: now,
      });
    } else if (frontHot >= 112 && this.canEmit("front_temp", now, 30_000)) {
      out.push({
        id: `temp-f-${now}`,
        kind: "tyre_temp",
        priority: "NORMAL",
        message: "Front tyres are getting hot. Ease turn-in and stay off the kerbs.",
        timestampMs: now,
      });
    }

    // 6. Engine temperature
    if ((snap.vehicle.engineTempC ?? 0) >= 118 && this.canEmit("eng_temp", now, 35_000)) {
      out.push({
        id: `eng-${now}`,
        kind: "engine_temp",
        priority: "HIGH",
        message: `Engine running hot at ${Math.round(snap.vehicle.engineTempC ?? 0)} degrees. Lift and coast into the braking zones.`,
        timestampMs: now,
      });
    }

    // 7. Low ERS
    if (snap.ers.batteryPct <= 25 && this.canEmit("ers_low", now, 40_000)) {
      out.push({
        id: `ers-${now}`,
        kind: "ers_low",
        priority: "NORMAL",
        message: `Battery at ${Math.round(snap.ers.batteryPct)} percent. Save energy through the next sector.`,
        timestampMs: now,
      });
    }

    // 8. Low fuel
    if (
      snap.vehicle.fuelPct !== null &&
      snap.vehicle.fuelPct <= 15 &&
      snap.race.sessionKind === "race" &&
      this.canEmit("fuel_low", now, 35_000)
    ) {
      out.push({
        id: `fuel-${now}`,
        kind: "fuel_low",
        priority: "HIGH",
        message: `Fuel critical at ${Math.round(snap.vehicle.fuelPct)} percent. Switch to Lean mix and lift and coast.`,
        timestampMs: now,
      });
    }

    // 9. Final lap
    if (
      snap.race.sessionKind === "race" &&
      snap.race.totalLaps > 1 &&
      snap.race.lap === snap.race.totalLaps &&
      this.canEmit("final_lap", now, 180_000)
    ) {
      out.push({
        id: `lastlap-${now}`,
        kind: "final_lap",
        priority: "HIGH",
        message: "Last lap. Everything you've got. Bring it home.",
        timestampMs: now,
      });
    }

    return out.sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));
  }
}

export function findWorstTyreCorner(snap: EngineerTelemetrySnapshot): string {
  const corners: Array<[string, number | null]> = [
    ["Front-left", snap.tyres.flWearPct],
    ["Front-right", snap.tyres.frWearPct],
    ["Rear-left", snap.tyres.rlWearPct],
    ["Rear-right", snap.tyres.rrWearPct],
  ];
  let worstName = "Tyres";
  let worstVal = 101;
  for (const [label, val] of corners) {
    if (val !== null && val < worstVal) {
      worstVal = val;
      worstName = label;
    }
  }
  return worstName;
}

export function getFlagRadioMessage(flag: FlagKind, prev: FlagKind): string | null {
  switch (flag) {
    case "YELLOW":
      return "Yellow flag ahead. Slow down, no overtaking in the affected sector.";
    case "DOUBLE_YELLOW":
      return "Double yellow flags. Significant hazard ahead — be prepared to stop.";
    case "RED":
      return "Red flag, session suspended. Return slowly to the pit lane.";
    case "BLUE":
      return "Blue flag. Faster car approaching behind — let them through safely.";
    case "BLACK":
      return "Black flag shown. Box immediately — session disqualified.";
    case "SC":
      return "Safety Car deployed. Maintain position and prepare for a possible pit window.";
    case "VSC":
      return "Virtual Safety Car active. Hold your target delta time, no overtaking.";
    case "CHECKERED":
      return "Checkered flag. Cool down lap, bring it back to the pits cleanly.";
    case "GREEN":
      return prev !== "GREEN" ? "Green flag. Track is clear, back to racing speed." : null;
  }
}

export function priorityRank(p: TelemetryWarning["priority"]): number {
  switch (p) {
    case "CRITICAL":
      return 4;
    case "HIGH":
      return 3;
    case "NORMAL":
      return 2;
    case "LOW":
      return 1;
  }
}
