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
import { VirtualSafetyCarManager } from "./VirtualSafetyCarManager";
import { SafetyCarManager } from "./SafetyCarManager";
import { RedFlagManager } from "./RedFlagManager";
import { BlueFlagManager } from "./BlueFlagManager";
import { RaceRestartManager } from "./RaceRestartManager";
import { AIResponseManager } from "./AIResponseManager";
import { TrackMarshalManager, MarshalLightPanelState } from "./TrackMarshalManager";
import { MultiplayerRaceControlSync } from "./MultiplayerRaceControlSync";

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
    };
  }

  // Manual Race Director interventions
  public triggerYellow(sector: 0 | 1 | 2, isDouble = false, durationSecs = 7): void {
    this.yellows.triggerSector(sector, isDouble, durationSecs);
    this.version += 1;
  }

  public triggerVsc(durationSecs = 16): boolean {
    if (!this.getRules().allowVsc || this.redFlag.active || this.safetyCar.active) return false;
    const deployed = this.vsc.deploy(durationSecs);
    if (deployed) {
      this.yellows.triggerAll(false, durationSecs);
      this.phase = "VSC_DEPLOYED";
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

  public triggerRedFlag(currentRaceTime: number, reason: string, holdSecs = 18): boolean {
    if (!this.getRules().allowRedFlag || this.redFlag.active) return false;
    this.vsc.endNow();
    this.safetyCar.recall();
    this.yellows.triggerAll(true, holdSecs);
    const deployed = this.redFlag.deploy(currentRaceTime, reason, holdSecs);
    if (deployed) {
      this.phase = "RED_FLAG";
      this.logEvent(`RED FLAG: ${reason}`);
      this.version += 1;
    }
    return deployed;
  }

  public resumeFromRedFlag(): number | null {
    const frozen = this.redFlag.resume();
    this.yellows.clearAll();
    this.restart.begin(this.getRules().restartStyle, 3.0);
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
    isTimedSession: boolean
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

    // 1. Detect & evaluate new incidents (skip automated flags in timed solo/quali except local yellows)
    if (!this.redFlag.active) {
      const detected = this.incidents.detect(cars, weather, raceTime, isTimedSession);
      for (const inc of detected) {
        const evaluated = this.evaluator.evaluate(inc, rules);
        this.activeIncidents.unshift(evaluated);
        if (this.activeIncidents.length > 10) this.activeIncidents.length = 10;

        if (isTimedSession) {
          if (evaluated.response === "DOUBLE_YELLOW" || evaluated.response === "SINGLE_YELLOW") {
            this.yellows.triggerSector(evaluated.sector, evaluated.response === "DOUBLE_YELLOW", 4.5);
          }
          continue;
        }

        if (evaluated.response === "RED_FLAG") {
          if (this.triggerRedFlag(raceTime, evaluated.reason)) {
            newEvents.push(`RED FLAG — ${evaluated.reason}`);
          }
        } else if (evaluated.response === "SAFETY_CAR") {
          const leaderProg = Math.max(0, ...cars.map((c) => c.totalProgress));
          if (this.triggerSafetyCar(leaderProg, 26)) {
            newEvents.push(`SAFETY CAR DEPLOYED — ${evaluated.reason}`);
          }
        } else if (evaluated.response === "VSC") {
          if (this.triggerVsc(16)) {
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
    if (vscRes.justStartedEnding) newEvents.push("VSC ENDING — PREPARE FOR GREEN FLAG");
    if (vscRes.justCleared) {
      this.yellows.clearAll();
      newEvents.push("GREEN FLAG — VSC ENDED");
    }

    const wasRestartActive = this.restart.active;
    const leaderProg = Math.max(0, ...cars.map((c) => c.totalProgress));
    const scRes = this.safetyCar.update(dt, trackTotalLen, leaderProg, rules, cars);
    if (scRes.justInThisLap) newEvents.push("SC IN THIS LAP — PREPARE FOR RESTART");
    if (scRes.justRecalled) {
      this.yellows.clearAll();
      this.restart.begin(rules.restartStyle, 2.5);
      newEvents.push("SAFETY CAR IN — GREEN FLAG RESTART");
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

    // 3. Resolve overall phase (single source of truth)
    if (player && player.finished && !isTimedSession) {
      this.phase = "CHEQUERED";
    } else if (this.redFlag.active) {
      this.phase = "RED_FLAG";
    } else if (this.safetyCar.active) {
      this.phase = this.safetyCar.inThisLap ? "SC_IN_THIS_LAP" : "SC_ACTIVE";
    } else if (this.vsc.active) {
      this.phase = this.vsc.ending ? "VSC_ENDING" : "VSC_DEPLOYED";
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

    this.lastNotif = this.buildNotification(
      sectorFlags,
      playerSector,
      isPlayerBlue,
      rules
    );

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
    return this.ai.getDirective(this.phase, sectorFlag, isBlue, this.getRules());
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
      scActive: this.safetyCar.active,
      scInThisLap: this.safetyCar.inThisLap,
      scProgress: this.safetyCar.progress,
      scSpeed: this.safetyCar.speed,
      redFlagActive: this.redFlag.active,
      redFlagFrozenTime: this.redFlag.frozenRaceTime,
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
    this.safetyCar.active = snapshot.scActive;
    this.safetyCar.inThisLap = snapshot.scInThisLap;
    this.safetyCar.progress = snapshot.scProgress;
    this.safetyCar.speed = snapshot.scSpeed;
    this.redFlag.active = snapshot.redFlagActive;
    this.redFlag.frozenRaceTime = snapshot.redFlagFrozenTime;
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
    const sectorLabel = activeYellowSectors.length ? activeYellowSectors.join(" • ") : `S${playerSector + 1}`;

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
        detail: "Safety Car returning to pits — prepare for restart.",
        sectorLabel: "ALL SECTORS",
        deltaText: null,
        speedLimitText: `${Math.round(rules.scTargetSpeedMs * 3.6)} km/h`,
        cssTone: "sc",
      };
    }
    if (this.phase === "SC_ACTIVE" || this.phase === "SC_DEPLOYED") {
      return {
        badge: "SC",
        title: this.phase === "SC_DEPLOYED" ? "SAFETY CAR DEPLOYED" : "FOLLOW SAFETY CAR",
        detail: "No overtaking — maintain controlled gap.",
        sectorLabel: "ALL SECTORS",
        deltaText: null,
        speedLimitText: `${Math.round(rules.scTargetSpeedMs * 3.6)} km/h`,
        cssTone: "sc",
      };
    }
    if (this.phase === "VSC_ENDING") {
      return {
        badge: "VSC",
        title: "VSC ENDING",
        detail: "Prepare to resume racing on green light.",
        sectorLabel: "ALL SECTORS",
        deltaText: `${this.vsc.playerDeltaSecs >= 0 ? "+" : ""}${this.vsc.playerDeltaSecs.toFixed(2)}s`,
        speedLimitText: `${Math.round(rules.vscSpeedCapMs * 3.6)} km/h`,
        cssTone: "vsc",
      };
    }
    if (this.phase === "VSC_DEPLOYED") {
      return {
        badge: "VSC",
        title: "VSC DEPLOYED",
        detail: this.vsc.playerSpeeding ? "SLOW DOWN — ABOVE DELTA!" : "Maintain positive delta.",
        sectorLabel: "ALL SECTORS",
        deltaText: `${this.vsc.playerDeltaSecs >= 0 ? "+" : ""}${this.vsc.playerDeltaSecs.toFixed(2)}s`,
        speedLimitText: `${Math.round(rules.vscSpeedCapMs * 3.6)} km/h`,
        cssTone: "vsc",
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
    };
  }

  private logEvent(msg: string): void {
    this.recentEvents.unshift(msg);
    if (this.recentEvents.length > 20) this.recentEvents.length = 20;
  }
}
