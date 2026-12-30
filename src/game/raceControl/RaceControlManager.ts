import {
  AIControlDirective,
  CarTelemetrySnapshot,
  CATEGORY_SAFETY_RULES,
  CategorySafetyRules,
  EvaluatedIncident,
  RaceControlNotification,
  RaceControlPhase,
  RaceControlSnapshot,
  RacingCategory,
  progressToSector,
} from "./types";
import { IncidentDetection, WeatherHazardSnapshot } from "./IncidentDetection";
import { IncidentSeverityEvaluator } from "./IncidentSeverityEvaluator";
import { YellowFlagManager } from "./YellowFlagManager";
import {
  VSC_NEGATIVE_RECOVERY_SECS,
  VirtualSafetyCarManager,
} from "./VirtualSafetyCarManager";
import { SafetyCarManager } from "./SafetyCarManager";
import { RedFlagManager } from "./RedFlagManager";
import { BlueFlagManager } from "./BlueFlagManager";
import { RaceRestartManager } from "./RaceRestartManager";
import { AIResponseManager } from "./AIResponseManager";
import { TrackMarshalManager, MarshalLightPanelState } from "./TrackMarshalManager";
import { MultiplayerRaceControlSync } from "./MultiplayerRaceControlSync";
import { PenaltyManager } from "./PenaltyManager";
import { rulebookForVehicleClass } from "../RulebookConfig";

export class RaceControlManager {
  public readonly incidents = new IncidentDetection();
  public readonly evaluator = new IncidentSeverityEvaluator();
  public readonly yellows = new YellowFlagManager();
  public readonly vsc = new VirtualSafetyCarManager();
  public readonly safetyCar = new SafetyCarManager();
  public readonly redFlag = new RedFlagManager();
  public readonly blueFlags = new BlueFlagManager();
  public readonly restart = new RaceRestartManager();
  public readonly ai = new AIResponseManager();
  public readonly marshals = new TrackMarshalManager();
  public readonly mpSync = new MultiplayerRaceControlSync();
  public readonly penalties = new PenaltyManager();

  public category: RacingCategory = "f1";
  public phase: RaceControlPhase = "GREEN";
  public version = 0;
  public readonly activeIncidents: EvaluatedIncident[] = [];
  public readonly recentEvents: string[] = [];

  private lastNotif: RaceControlNotification = {
    badge: "GREEN",
    title: "GREEN FLAG",
    detail: "Track clear — normal racing conditions.",
    sectorLabel: null,
    deltaText: null,
    speedLimitText: null,
    cssTone: "green",
    vscDeltaSecs: null,
    vscRecoveryTimer: null,
    vscGraceActive: false,
  };

  public getRules(): CategorySafetyRules {
    return CATEGORY_SAFETY_RULES[this.category];
  }

  public setCategory(category: RacingCategory): void {
    this.category = category;
    this.version += 1;
  }

  public reset(): void {
    this.incidents.reset();
    this.yellows.reset();
    this.vsc.reset();
    this.safetyCar.reset();
    this.redFlag.reset();
    this.blueFlags.reset();
    this.restart.reset();
    this.mpSync.reset();
    this.penalties.reset();
    this.activeIncidents.length = 0;
    this.recentEvents.length = 0;
    this.phase = "GREEN";
    this.version = 0;
    this.lastNotif = {
      badge: "GREEN",
      title: "GREEN FLAG",
      detail: "Track clear — normal racing conditions.",
      sectorLabel: null,
      deltaText: null,
      speedLimitText: null,
      cssTone: "green",
      vscDeltaSecs: null,
      vscRecoveryTimer: null,
      vscGraceActive: false,
    };
  }

  public isUnderNeutralization(): boolean {
    return this.redFlag.active || this.safetyCar.active || this.vsc.active;
  }

  public isDrsAllowed(carProgress: number, carCompletedLaps: number): boolean {
    if (!rulebookForVehicleClass(this.category).tech.allowDrs) return false;
    if (this.redFlag.active || this.vsc.active || this.safetyCar.active) return false;
    if (this.safetyCar.isDrsLockedForLap(carCompletedLaps)) return false;
    const sector = progressToSector(carProgress);
    if (this.yellows.getSectorFlag(sector) !== "GREEN") return false;
    return true;
  }

  public shouldInvalidateQualiLap(sector: 0 | 1 | 2): boolean {
    return this.yellows.getSectorFlag(sector) === "DOUBLE_YELLOW";
  }

  // Manual Race Director interventions
  public triggerYellow(sector: 0 | 1 | 2, isDouble = false, durationSecs = 7): void {
    this.yellows.triggerSector(sector, isDouble, durationSecs);
    this.version += 1;
  }

  public triggerVsc(durationSecs = 28, endingSecs?: number): boolean {
    if (!this.getRules().allowVsc || this.redFlag.active || this.safetyCar.active) return false;
    const deployed = this.vsc.deploy(durationSecs, endingSecs);
    if (deployed) {
      this.yellows.triggerAll(false, this.vsc.remainingSecs);
      this.phase = "VSC_DEPLOYING";
      this.logEvent("VSC DEPLOYED");
      this.version += 1;
    }
    return deployed;
  }

  public triggerSafetyCar(leaderProgress: number, durationSecs = 26): boolean {
    if (!this.getRules().allowSafetyCar || this.redFlag.active || this.safetyCar.active) return false;
    if (this.vsc.active) this.vsc.endNow();
    const deployed = this.safetyCar.deploy(leaderProgress, durationSecs);
    if (deployed) {
      this.yellows.triggerAll(true, durationSecs);
      this.phase = "SC_DEPLOYED";
      this.logEvent("SAFETY CAR DEPLOYED");
      this.version += 1;
    }
    return deployed;
  }

  public triggerRedFlag(
    currentRaceTime: number,
    reason: string,
    holdSecs = 18,
    options?: {
      force?: boolean;
      totalLaps?: number;
      leaderCompletedLaps?: number;
      physicallyUnpassable?: boolean;
      restartStyle?: "standing" | "rolling";
    }
  ): boolean {
    if (!this.getRules().allowRedFlag || this.redFlag.active) return false;
    if (!options?.force && options?.totalLaps !== undefined && options?.leaderCompletedLaps !== undefined) {
      if (
        !this.redFlag.canDeploy(
          options.totalLaps,
          options.leaderCompletedLaps,
          options.physicallyUnpassable ?? false
        )
      ) {
        return false;
      }
    }
    this.vsc.endNow();
    this.safetyCar.recall();
    this.yellows.triggerAll(true, holdSecs);
    const deployed = this.redFlag.deploy(
      currentRaceTime,
      reason,
      holdSecs,
      options?.restartStyle ?? "standing"
    );
    if (deployed) {
      this.phase = "RED_FLAG";
      this.logEvent(`RED FLAG: ${reason}`);
      this.version += 1;
    }
    return deployed;
  }

  public resumeFromRedFlag(overrideStyle?: "standing" | "rolling"): number | null {
    const style = overrideStyle ?? this.redFlag.restartStyle;
    const frozen = this.redFlag.resume();
    this.yellows.clearAll();
    this.restart.begin(style, 3.0);
    this.phase = "RESTART";
    this.logEvent("RESTART AUTHORIZED");
    this.version += 1;
    return frozen;
  }

  public update(
    dt: number,
    raceTime: number,
    trackTotalLen: number,
    cars: readonly CarTelemetrySnapshot[],
    weather: WeatherHazardSnapshot,
    playerIdx: number,
    isTimedSession: boolean,
    totalLaps = 20,
    leaderCompletedLaps?: number
  ): {
    notification: RaceControlNotification;
    vscPenaltySecs: number;
    blueFlagPenalties: Array<{ carIndex: number; code: string; seconds: number }>;
    newEvents: string[];
    waveByIndices: number[];
    panels: [MarshalLightPanelState, MarshalLightPanelState, MarshalLightPanelState];
  } {
    const rules = this.getRules();
    const newEvents: string[] = [];
    const prevPhase = this.phase;

    this.yellows.update(dt);
    const player = cars[playerIdx] ?? null;
    const maxCompletedLaps =
      leaderCompletedLaps ?? Math.max(0, ...cars.map((c) => c.completedLaps));

    // 1. Detect & evaluate new incidents (skip automated flags in timed solo/quali except local yellows)
    if (!this.redFlag.active) {
      const detected = this.incidents.detect(cars, weather, raceTime, isTimedSession, dt);
      for (const inc of detected) {
        const evaluated = this.evaluator.evaluate(inc, rules);
        this.activeIncidents.unshift(evaluated);
        if (this.activeIncidents.length > 10) this.activeIncidents.length = 10;

        if (isTimedSession) {
          if (evaluated.response === "DOUBLE_YELLOW" || evaluated.response === "SINGLE_YELLOW") {
            this.yellows.triggerSector(
              evaluated.sector,
              evaluated.response === "DOUBLE_YELLOW",
              4.5
            );
          }
          continue;
        }

        if (evaluated.response === "RED_FLAG") {
          const physicallyUnpassable =
            evaluated.kind === "blocking_line" && evaluated.carIndices.length >= 3;
          const restartStyle: "standing" | "rolling" =
            weather.weather === "wet" && weather.rainIntensity >= 0.8 ? "rolling" : "standing";
          if (
            this.redFlag.canDeploy(totalLaps, maxCompletedLaps, physicallyUnpassable) &&
            this.triggerRedFlag(raceTime, evaluated.reason, 18, {
              force: true,
              restartStyle,
            })
          ) {
            newEvents.push(`RED FLAG — ${evaluated.reason}`);
          } else if (
            !this.safetyCar.active &&
            rules.allowSafetyCar &&
            this.redFlag.redFlagsThisRace >= 1
          ) {
            // Fallback to Safety Car when Red Flag cap is reached
            const leaderProg = Math.max(0, ...cars.map((c) => c.totalProgress));
            if (this.triggerSafetyCar(leaderProg, 26)) {
              newEvents.push(`SAFETY CAR DEPLOYED — ${evaluated.reason}`);
            }
          }
        } else if (evaluated.response === "SAFETY_CAR") {
          const leaderProg = Math.max(0, ...cars.map((c) => c.totalProgress));
          if (this.triggerSafetyCar(leaderProg, 26)) {
            newEvents.push(`SAFETY CAR DEPLOYED — ${evaluated.reason}`);
          }
        } else if (evaluated.response === "VSC") {
          if (this.triggerVsc(28)) {
            newEvents.push(`VSC DEPLOYED — ${evaluated.reason}`);
          }
        } else if (evaluated.response === "DOUBLE_YELLOW") {
          this.yellows.triggerSector(evaluated.sector, true, 6.5);
        } else if (evaluated.response === "SINGLE_YELLOW") {
          this.yellows.triggerSector(evaluated.sector, false, 5.5);
        }
      }
    }

    // 2. Update active procedures
    const vscRes = this.vsc.update(dt, rules, player);
    if (vscRes.justStartedActive) {
      newEvents.push("VSC ACTIVE — MAINTAIN POSITIVE DELTA");
    }
    if (vscRes.justStartedEnding) {
      newEvents.push("VSC ENDING — PREPARE FOR GREEN FLAG");
    }
    if (vscRes.justCleared) {
      this.yellows.clearAll();
      newEvents.push("GREEN FLAG — VSC ENDED");
    }
    if (vscRes.penaltySecs > 0 && player) {
      this.penalties.issuePenalty(
        player.index,
        player.code,
        "TIME_5S",
        "VSC delta violation",
        raceTime,
        player.lap ?? player.completedLaps + 1
      );
      newEvents.push(`+5s PENALTY — ${player.code} VSC DELTA VIOLATION`);
    }

    const wasRestartActive = this.restart.active;
    const leaderProg = Math.max(0, ...cars.map((c) => c.totalProgress));
    const scRes = this.safetyCar.update(
      dt,
      trackTotalLen,
      leaderProg,
      rules,
      cars,
      maxCompletedLaps
    );
    if (scRes.waveByIndices.length > 0) {
      newEvents.push("LAPPED CARS MAY NOW OVERTAKE");
    }
    if (scRes.justInThisLap) {
      newEvents.push("SC IN THIS LAP — PREPARE FOR RESTART");
    }
    if (scRes.justRecalled) {
      this.yellows.clearAll();
      this.restart.begin(rules.restartStyle, 2.5);
      newEvents.push("SAFETY CAR IN — GREEN FLAG AT CONTROL LINE");
    }

    const rfRes = this.redFlag.update(dt);
    if (rfRes.readyToResume && this.redFlag.active) {
      // Wait for explicit resumeFromRedFlag() call or keep active until director clears
    }

    const rstRes = wasRestartActive ? this.restart.update(dt) : { justWentGreen: false };
    if (rstRes.justWentGreen) newEvents.push("GREEN FLAG — NORMAL RACING RESUMED");

    const bfRes = this.blueFlags.update(
      dt,
      cars,
      rules,
      isTimedSession,
      this.redFlag.active,
      this.safetyCar.active
    );
    for (const bp of bfRes.penaltyEvents) {
      this.penalties.issuePenalty(
        bp.carIndex,
        bp.code,
        "TIME_5S",
        "Ignoring blue flags",
        raceTime,
        (cars[bp.carIndex]?.lap ?? (cars[bp.carIndex]?.completedLaps ?? 0) + 1)
      );
    }

    // 3. Resolve overall phase (single source of truth)
    if (player && player.finished && !isTimedSession) {
      this.phase = "CHEQUERED";
    } else if (this.redFlag.active) {
      this.phase = "RED_FLAG";
    } else if (this.safetyCar.active) {
      this.phase = this.safetyCar.inThisLap ? "SC_IN_THIS_LAP" : "SC_ACTIVE";
    } else if (this.vsc.active) {
      if (this.vsc.phase === "VSC_DEPLOYING") {
        this.phase = "VSC_DEPLOYING";
      } else if (this.vsc.ending || this.vsc.phase === "VSC_ENDING") {
        this.phase = "VSC_ENDING";
      } else {
        this.phase = "VSC_ACTIVE";
      }
    } else if (this.restart.active) {
      this.phase = "RESTART";
    } else if (this.yellows.anyDoubleYellow()) {
      this.phase = "DOUBLE_YELLOW";
    } else if (this.yellows.anyYellow()) {
      this.phase = "YELLOW";
    } else {
      this.phase = "GREEN";
    }

    if (this.phase !== prevPhase) {
      this.version += 1;
    }

    // 4. Build notification payload
    const sectorFlags = this.yellows.getSectorFlags();
    const playerSector = player ? progressToSector(player.totalProgress) : 0;
    const isPlayerBlue = player ? this.blueFlags.activeCarIndices.has(player.index) : false;

    this.lastNotif = this.buildNotification(sectorFlags, playerSector, isPlayerBlue, rules);

    const panels = this.marshals.getPanels(this.phase, sectorFlags, raceTime);

    return {
      notification: this.lastNotif,
      vscPenaltySecs: vscRes.penaltySecs,
      blueFlagPenalties: bfRes.penaltyEvents,
      newEvents,
      waveByIndices: scRes.waveByIndices,
      panels,
    };
  }

  public getAIDirectiveForCar(car: CarTelemetrySnapshot): AIControlDirective {
    const sector = progressToSector(car.totalProgress);
    const sectorFlag = this.yellows.getSectorFlag(sector);
    const isBlue = this.blueFlags.activeCarIndices.has(car.index);
    const dir = this.ai.getDirective(this.phase, sectorFlag, isBlue, this.getRules());
    const rb = rulebookForVehicleClass(this.category);
    // Endurance localized Slow Zones: 80 km/h (22.2 m/s) cap inside yellow-flagged sectors
    if (rb.caution.allowSlowZones && sectorFlag !== "GREEN") {
      const capMs = rb.caution.slowZoneSpeedLimitKmh / 3.6;
      return {
        ...dir,
        maxSpeedMs: dir.maxSpeedMs !== null ? Math.min(dir.maxSpeedMs, capMs) : capMs,
        allowOvertake: false,
      };
    }
    return dir;
  }

  public getNotification(): RaceControlNotification {
    return this.lastNotif;
  }

  public getSnapshot(raceTime: number): RaceControlSnapshot {
    return {
      version: this.version,
      timestamp: raceTime,
      category: this.category,
      phase: this.phase,
      sectorFlags: this.yellows.getSectorFlags(),
      vscActive: this.vsc.active,
      vscEnding: this.vsc.ending,
      vscRemainingSecs: this.vsc.remainingSecs,
      vscGraceRemaining: this.vsc.graceRemaining,
      scActive: this.safetyCar.active,
      scInThisLap: this.safetyCar.inThisLap,
      scProgress: this.safetyCar.progress,
      scSpeed: this.safetyCar.speed,
      redFlagActive: this.redFlag.active,
      redFlagFrozenTime: this.redFlag.frozenRaceTime,
      redFlagsTriggered: this.redFlag.redFlagsThisRace,
      drsEnabledAfterLap: this.safetyCar.drsEnabledAfterLap,
      restartCountdownSecs: this.restart.countdownSecs,
      blueFlagCarIndices: Array.from(this.blueFlags.activeCarIndices),
      notification: this.lastNotif,
      activeIncidentIds: this.activeIncidents.map((x) => x.id),
    };
  }

  public applyRemoteSnapshot(snapshot: RaceControlSnapshot, isLateJoin = false): boolean {
    if (!this.mpSync.shouldApply(snapshot, isLateJoin)) return false;
    this.version = snapshot.version;
    this.category = snapshot.category;
    this.phase = snapshot.phase;
    this.vsc.active = snapshot.vscActive;
    this.vsc.ending = snapshot.vscEnding;
    this.vsc.remainingSecs = snapshot.vscRemainingSecs;
    this.vsc.graceRemaining = snapshot.vscGraceRemaining ?? 0;
    this.vsc.phase = !snapshot.vscActive
      ? "INACTIVE"
      : snapshot.vscEnding
        ? "VSC_ENDING"
        : (snapshot.vscGraceRemaining ?? 0) > 0
          ? "VSC_DEPLOYING"
          : "VSC_ACTIVE";
    this.safetyCar.active = snapshot.scActive;
    this.safetyCar.inThisLap = snapshot.scInThisLap;
    this.safetyCar.progress = snapshot.scProgress;
    this.safetyCar.speed = snapshot.scSpeed;
    if (snapshot.drsEnabledAfterLap !== undefined) {
      this.safetyCar.drsEnabledAfterLap = snapshot.drsEnabledAfterLap;
    }
    this.redFlag.active = snapshot.redFlagActive;
    this.redFlag.frozenRaceTime = snapshot.redFlagFrozenTime;
    if (snapshot.redFlagsTriggered !== undefined) {
      this.redFlag.redFlagsThisRace = snapshot.redFlagsTriggered;
    }
    this.restart.countdownSecs = snapshot.restartCountdownSecs;
    this.lastNotif = snapshot.notification;
    this.blueFlags.activeCarIndices.clear();
    for (const idx of snapshot.blueFlagCarIndices) {
      this.blueFlags.activeCarIndices.add(idx);
    }
    return true;
  }

  private buildNotification(
    sectorFlags: [string, string, string],
    playerSector: 0 | 1 | 2,
    isPlayerBlue: boolean,
    rules: CategorySafetyRules
  ): RaceControlNotification {
    const activeYellowSectors = sectorFlags
      .map((f, i) => (f !== "GREEN" ? `S${i + 1}` : null))
      .filter((s): s is string => s !== null);
    const sectorLabel = activeYellowSectors.length
      ? activeYellowSectors.join(" • ")
      : `S${playerSector + 1}`;

    if (this.phase === "CHEQUERED") {
      return {
        badge: "CHQ",
        title: "CHEQUERED FLAG",
        detail: "Session complete.",
        sectorLabel: null,
        deltaText: null,
        speedLimitText: null,
        cssTone: "cheq",
      };
    }
    if (this.phase === "RED_FLAG") {
      return {
        badge: "RED",
        title: "RED FLAG",
        detail: this.redFlag.reason || "Race suspended — return to pit lane.",
        sectorLabel: "ALL SECTORS",
        deltaText: null,
        speedLimitText: "60 km/h",
        cssTone: "red",
      };
    }
    if (this.phase === "SC_IN_THIS_LAP") {
      return {
        badge: "SC IN",
        title: "SC IN THIS LAP",
        detail: "Safety Car returning to pits — hold position to control line.",
        sectorLabel: "ALL SECTORS",
        deltaText: null,
        speedLimitText: `${Math.round(rules.scTargetSpeedMs * 3.6)} km/h`,
        cssTone: "sc",
      };
    }
    if (this.phase === "SC_ACTIVE" || this.phase === "SC_DEPLOYED") {
      const rb = rulebookForVehicleClass(this.category);
      const isNascar = rb.id === "NASCAR";
      const statusDetail = this.safetyCar.playerInQueue
        ? isNascar
          ? "In Pace Car line — hold position, Lucky Dog active."
          : "In SC queue — no overtaking, hold gap."
        : this.safetyCar.graceRemaining > 0
          ? `Slow down safely (${this.safetyCar.graceRemaining.toFixed(1)}s grace).`
          : isNascar
            ? "Catch the Pace Car — stay in double-file order."
            : "Catch the Safety Car queue — no overtaking.";
      return {
        badge: isNascar ? "CAUTION" : "SC",
        title: isNascar
          ? this.phase === "SC_DEPLOYED"
            ? "CAUTION — PACE CAR"
            : "FULL-COURSE CAUTION"
          : this.phase === "SC_DEPLOYED"
            ? "SAFETY CAR DEPLOYED"
            : "SAFETY CAR",
        detail: statusDetail,
        sectorLabel: "ALL SECTORS",
        deltaText: null,
        speedLimitText: `${Math.round(rules.scTargetSpeedMs * 3.6)} km/h`,
        cssTone: "sc",
      };
    }
    if (
      this.phase === "VSC_DEPLOYING" ||
      this.phase === "VSC_ACTIVE" ||
      this.phase === "VSC_DEPLOYED" ||
      this.phase === "VSC_ENDING"
    ) {
      const rb = rulebookForVehicleClass(this.category);
      const isFcy = rb.caution.allowFcy;
      const d = this.vsc.playerDeltaSecs;
      const sign = d >= 0 ? "+" : "";
      const deltaText = isFcy ? `${rb.caution.fcySpeedLimitKmh} km/h` : `${sign}${d.toFixed(2)}s`;
      const isGrace = this.phase === "VSC_DEPLOYING";
      const recLeft = this.vsc.playerSpeeding
        ? Math.max(0, VSC_NEGATIVE_RECOVERY_SECS - this.vsc.negativeDeltaTimer)
        : null;
      const title = isFcy
        ? this.phase === "VSC_ENDING"
          ? "FCY ENDING"
          : `FCY — ${rb.caution.fcySpeedLimitKmh} KM/H LIMITER`
        : this.phase === "VSC_ENDING"
          ? "VSC ENDING"
          : isGrace
            ? "VSC DEPLOYED"
            : "VIRTUAL SAFETY CAR";
      const detail = isFcy
        ? isGrace
          ? `Engage FCY limiter (${this.vsc.graceRemaining.toFixed(1)}s grace).`
          : `Hold ${rb.caution.fcySpeedLimitKmh} km/h — no overtaking.`
        : isGrace
          ? `Slow down to positive delta (${this.vsc.graceRemaining.toFixed(1)}s grace).`
          : this.vsc.playerSpeeding && recLeft !== null
            ? `NEGATIVE DELTA — SLOW DOWN (${recLeft.toFixed(1)}s)`
            : this.phase === "VSC_ENDING"
              ? "Maintain positive delta until green light."
              : "Maintain positive delta — no overtaking.";
      return {
        badge: isFcy ? "FCY" : "VSC",
        title,
        detail,
        sectorLabel: "ALL SECTORS",
        deltaText,
        speedLimitText: isFcy
          ? `${rb.caution.fcySpeedLimitKmh} km/h`
          : `${Math.round(rules.vscSpeedCapMs * 3.6)} km/h`,
        cssTone: "vsc",
        vscDeltaSecs: d,
        vscRecoveryTimer: recLeft,
        vscGraceActive: isGrace,
      };
    }
    if (this.phase === "DOUBLE_YELLOW") {
      return {
        badge: "DBL YEL",
        title: "DOUBLE YELLOW",
        detail: "Slow down — no overtaking, prepare to stop.",
        sectorLabel,
        deltaText: null,
        speedLimitText: null,
        cssTone: "yellow",
      };
    }
    if (this.phase === "YELLOW") {
      return {
        badge: "YELLOW",
        title: "YELLOW FLAG",
        detail: "Caution — no overtaking in affected sector.",
        sectorLabel,
        deltaText: null,
        speedLimitText: null,
        cssTone: "yellow",
      };
    }
    if (isPlayerBlue) {
      return {
        badge: "BLUE",
        title: "BLUE FLAG",
        detail: "Faster car approaching — yield safely.",
        sectorLabel: `S${playerSector + 1}`,
        deltaText: null,
        speedLimitText: null,
        cssTone: "blue",
      };
    }
    return {
      badge: "GREEN",
      title: "GREEN FLAG",
      detail: "Track clear — normal racing.",
      sectorLabel: null,
      deltaText: null,
      speedLimitText: null,
      cssTone: "green",
      vscDeltaSecs: null,
      vscRecoveryTimer: null,
      vscGraceActive: false,
    };
  }

  private logEvent(msg: string): void {
    this.recentEvents.unshift(msg);
    if (this.recentEvents.length > 20) this.recentEvents.length = 20;
  }
}
