import type { VehicleClass } from "./CarCatalog";

export type DamageMode = "off" | "medium" | "realistic";
export type PartDamageStage = "intact" | "cracked" | "detached";

export type DamagePartId =
  | "frontAero"   // F1 front wing / GT+Endurance front splitter+bumper / Rally front bumper
  | "rearAero"    // F1/GT/Endurance/Rally rear wing
  | "lightPod"    // Rally quad light pod
  | "headlights"  // GT/Endurance/Rally smashable LED headlights
  | "windshield"  // Rally cracked windshield decal overlay
  | "mudflaps"    // Rally detachable mudflaps
  | "floor"       // F1/GT/Endurance floor/diffuser
  | "suspension"; // Wheel/suspension integrity

export interface PartState {
  damage: number; // 0..1
  stage: PartDamageStage;
  droopRad: number; // clamped inward/downward rotation, NEVER > 10 deg (0.1745 rad)
}

export interface DamageImpactResult {
  applied: boolean;
  detachedParts: DamagePartId[];
  drsDisabled: boolean;
  terminalDnf: boolean;
  steeringPull: number; // -1..1
}

export const MAX_DROOP_RAD_MEDIUM = (7 * Math.PI) / 180;    // 7° clamped max in MEDIUM
export const MAX_DROOP_RAD_REALISTIC = (10 * Math.PI) / 180; // 10° clamped max in REALISTIC

const STORAGE_KEY = "f1_damage_mode";

let currentDamageMode: DamageMode = "medium";
try {
  if (typeof localStorage !== "undefined") {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "off" || saved === "medium" || saved === "realistic") {
      currentDamageMode = saved;
    }
  }
} catch {
  // ignore storage errors
}

export function getDamageMode(): DamageMode {
  return currentDamageMode;
}

export function setDamageMode(mode: DamageMode): void {
  currentDamageMode = mode;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }
}

export function createInitialParts(): Record<DamagePartId, PartState> {
  const mk = (): PartState => ({ damage: 0, stage: "intact", droopRad: 0 });
  return {
    frontAero: mk(),
    rearAero: mk(),
    lightPod: mk(),
    headlights: mk(),
    windshield: mk(),
    mudflaps: mk(),
    floor: mk(),
    suspension: mk(),
  };
}

/**
 * Deterministic Zero-Noise 3-Mode Vehicle Destruction & Damage State Machine.
 * - ZERO random vertex displacement or mesh crumpling.
 * - Locked local pivots: cracked parts ONLY droop inward/downward within <= 10°.
 * - Detached parts hide cleanly (revealing underlying chassis mount) and emit
 *   lightweight pooled debris events.
 */
export class VehicleDamageState {
  public readonly parts: Record<DamagePartId, PartState> = createInitialParts();
  public steeringPull = 0;

  constructor(public vehicleClass: VehicleClass = "f1") {}

  public reset(vehicleClass?: VehicleClass): void {
    if (vehicleClass) this.vehicleClass = vehicleClass;
    this.repairAll();
  }

  public repairAll(): void {
    for (const id of Object.keys(this.parts) as DamagePartId[]) {
      this.parts[id].damage = 0;
      this.parts[id].stage = "intact";
      this.parts[id].droopRad = 0;
    }
    this.steeringPull = 0;
  }

  public repairFrontWing(): void {
    this.parts.frontAero.damage = 0;
    this.parts.frontAero.stage = "intact";
    this.parts.frontAero.droopRad = 0;
    this.parts.headlights.damage = 0;
    this.parts.headlights.stage = "intact";
    this.parts.headlights.droopRad = 0;
    if (this.vehicleClass === "rally") {
      this.parts.lightPod.damage = 0;
      this.parts.lightPod.stage = "intact";
      this.parts.lightPod.droopRad = 0;
      this.parts.windshield.damage = 0;
      this.parts.windshield.stage = "intact";
      this.parts.windshield.droopRad = 0;
    }
  }

  public isDrsDisabled(): boolean {
    return this.parts.rearAero.stage !== "intact";
  }

  public hasTerminalDnf(mode: DamageMode = getDamageMode()): boolean {
    if (mode !== "realistic") return false;
    return this.parts.suspension.damage >= 0.995;
  }

  public applyImpact(
    zone: "front" | "rear" | "side",
    rawIntensity: number, // 0..1
    mode: DamageMode = getDamageMode()
  ): DamageImpactResult {
    if (mode === "off" || rawIntensity <= 0.02) {
      return {
        applied: false,
        detachedParts: [],
        drsDisabled: this.isDrsDisabled(),
        terminalDnf: false,
        steeringPull: this.steeringPull,
      };
    }

    const scale = mode === "medium" ? 0.55 : 1.0;
    const maxDmg = mode === "medium" ? 0.88 : 1.0;
    const maxDroop = mode === "medium" ? MAX_DROOP_RAD_MEDIUM : MAX_DROOP_RAD_REALISTIC;
    const crackThresh = mode === "medium" ? 0.45 : 0.30;
    const detachThresh = mode === "medium" ? 0.92 : 0.72;
    const dmg = Math.min(1, rawIntensity * scale);

    const touched: DamagePartId[] = [];
    if (zone === "front") {
      touched.push("frontAero", "suspension");
      if (this.vehicleClass === "gt" || this.vehicleClass === "endurance") {
        touched.push("headlights");
      }
      if (this.vehicleClass === "rally") {
        touched.push("lightPod", "headlights", "windshield");
      }
    } else if (zone === "rear") {
      touched.push("rearAero", "floor", "suspension");
      if (this.vehicleClass === "rally") touched.push("mudflaps");
    } else {
      touched.push("floor", "suspension");
      if (this.vehicleClass === "rally") touched.push("mudflaps", "windshield");
    }

    const detachedParts: DamagePartId[] = [];
    for (const partId of touched) {
      const ps = this.parts[partId];
      const weight = partId === "suspension" ? 0.65 : partId === "windshield" ? 0.85 : 1.0;
      const cap = partId === "suspension" && mode === "medium" ? 0.82 : maxDmg;
      ps.damage = Math.min(cap, ps.damage + dmg * weight);

      const prevStage = ps.stage;
      const canDetach =
        partId === "frontAero" ||
        partId === "rearAero" ||
        partId === "lightPod" ||
        partId === "mudflaps";

      if (canDetach && ps.damage >= detachThresh && (mode === "realistic" || ps.damage >= 0.92)) {
        ps.stage = "detached";
        ps.droopRad = 0;
        if (prevStage !== "detached") detachedParts.push(partId);
      } else if (ps.damage >= crackThresh) {
        ps.stage = "cracked";
        const u = Math.min(1, (ps.damage - crackThresh) / Math.max(0.1, detachThresh - crackThresh));
        // STRICT ZERO-NOISE CLAMP: inward/downward tilt ONLY, never > 7° (MED) or 10° (REALISTIC)
        ps.droopRad = Math.min(maxDroop, u * maxDroop);
      } else {
        ps.stage = "intact";
        ps.droopRad = 0;
      }
    }

    // Subtle deterministic steering pull in REALISTIC mode if suspension is damaged
    if (mode === "realistic" && this.parts.suspension.damage >= 0.35) {
      const sign = zone === "side" ? 1 : -1;
      this.steeringPull = sign * Math.min(0.14, (this.parts.suspension.damage - 0.35) * 0.22);
    } else if (mode === "medium") {
      this.steeringPull = 0;
    }

    return {
      applied: true,
      detachedParts,
      drsDisabled: this.isDrsDisabled(),
      terminalDnf: this.hasTerminalDnf(mode),
      steeringPull: this.steeringPull,
    };
  }

  public syncFromLegacy(
    frontWingDmg: number,
    rearWingDmg: number,
    suspDmg: number,
    mode: DamageMode = getDamageMode()
  ): void {
    if (mode === "off") {
      this.repairAll();
      return;
    }
    const maxDroop = mode === "medium" ? MAX_DROOP_RAD_MEDIUM : MAX_DROOP_RAD_REALISTIC;
    const crackThresh = mode === "medium" ? 0.45 : 0.30;
    const detachThresh = mode === "medium" ? 0.92 : 0.72;

    const applyLegacy = (partId: DamagePartId, val: number, canDetach: boolean) => {
      const ps = this.parts[partId];
      ps.damage = Math.max(0, Math.min(mode === "medium" ? 0.88 : 1, val));
      if (canDetach && ps.damage >= detachThresh) {
        ps.stage = "detached";
        ps.droopRad = 0;
      } else if (ps.damage >= crackThresh) {
        ps.stage = "cracked";
        const u = Math.min(1, (ps.damage - crackThresh) / Math.max(0.1, detachThresh - crackThresh));
        ps.droopRad = Math.min(maxDroop, u * maxDroop);
      } else {
        ps.stage = "intact";
        ps.droopRad = 0;
      }
    };

    applyLegacy("frontAero", frontWingDmg, true);
    applyLegacy("rearAero", rearWingDmg, true);
    applyLegacy("suspension", suspDmg, false);
    if (this.vehicleClass === "gt" || this.vehicleClass === "endurance") {
      applyLegacy("headlights", frontWingDmg, false);
    }
    if (this.vehicleClass === "rally") {
      applyLegacy("lightPod", frontWingDmg, true);
      applyLegacy("headlights", frontWingDmg, false);
      applyLegacy("windshield", Math.max(frontWingDmg, suspDmg * 0.8), false);
      applyLegacy("mudflaps", Math.max(rearWingDmg, suspDmg * 0.7), true);
    }
  }
}
