import { RaceControlPhase, SectorFlag } from "./types";

export interface MarshalLightPanelState {
  sector: 0 | 1 | 2;
  colorHex: number;
  label: "GREEN" | "YELLOW" | "DBL YEL" | "VSC" | "SC" | "RED";
  flashing: boolean;
}

export class TrackMarshalManager {
  public getPanels(
    phase: RaceControlPhase,
    sectorFlags: [SectorFlag, SectorFlag, SectorFlag],
    elapsedTime: number
  ): [MarshalLightPanelState, MarshalLightPanelState, MarshalLightPanelState] {
    const blink = Math.floor(elapsedTime * 5.0) % 2 === 0;
    const makePanel = (sector: 0 | 1 | 2): MarshalLightPanelState => {
      if (phase === "RED_FLAG") {
        return { sector, colorHex: 0xef4444, label: "RED", flashing: blink };
      }
      if (phase === "SC_DEPLOYED" || phase === "SC_ACTIVE" || phase === "SC_IN_THIS_LAP") {
        return {
          sector,
          colorHex: phase === "SC_IN_THIS_LAP" ? 0x22c55e : 0xfbbf24,
          label: "SC",
          flashing: blink,
        };
      }
      if (
        phase === "VSC_DEPLOYING" ||
        phase === "VSC_ACTIVE" ||
        phase === "VSC_DEPLOYED" ||
        phase === "VSC_ENDING"
      ) {
        return {
          sector,
          colorHex: phase === "VSC_ENDING" ? 0x22c55e : 0xf59e0b,
          label: "VSC",
          flashing: blink,
        };
      }
      const sf = sectorFlags[sector];
      if (sf === "DOUBLE_YELLOW") {
        return { sector, colorHex: 0xfacc15, label: "DBL YEL", flashing: blink };
      }
      if (sf === "YELLOW") {
        return { sector, colorHex: 0xfacc15, label: "YELLOW", flashing: false };
      }
      return { sector, colorHex: 0x22c55e, label: "GREEN", flashing: false };
    };

    return [makePanel(0), makePanel(1), makePanel(2)];
  }
}
