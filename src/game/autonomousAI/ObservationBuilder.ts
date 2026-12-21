import { AUTONOMOUS_OBS_DIM, type AutonomousObservationInput } from "./types";

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function buildObservationVector(
  input: AutonomousObservationInput
): { obs: Float32Array; valid: boolean; reason: string | null } {
  const obs = new Float32Array(AUTONOMOUS_OBS_DIM);
  const maxV = Math.max(10, input.maxSpeedMs);
  const hw = Math.max(1, input.trackHalfWidthM);
  const weatherGrip =
    input.weather === "wet" ? 0.6 : input.weather === "damp" ? 0.78 : 1.0;
  const rain =
    input.weather === "wet" ? 0.9 : input.weather === "damp" ? 0.45 : 0.0;

  obs[0] = input.speedMs / maxV;
  obs[1] = (input.speedMs - input.prevSpeedMs) / (Math.max(0.01, input.dt) * 25);
  obs[2] = input.steer;
  obs[3] = input.brake;
  obs[4] = input.throttle;
  obs[5] = input.gear / 8;
  obs[6] = Math.min(1, (input.speedMs / maxV) * 1.1);
  obs[7] = Math.sin(input.headingErrRad);
  obs[8] = Math.cos(input.headingErrRad);
  obs[9] = input.lateralOffsetM / hw;
  obs[10] = (hw - Math.abs(input.lateralOffsetM)) / hw;
  obs[11] = ((input.progress % 1) + 1) % 1;
  obs[12] = input.curvatures[0] * 25;
  obs[13] = input.curvatures[1] * 25;
  obs[14] = input.curvatures[2] * 25;
  obs[15] = input.curvatures[3] * 25;
  obs[16] = input.elevDeltaM / 10;
  obs[17] = input.onAsphalt ? 1 : 0;
  obs[18] = input.onKerb ? 1 : 0;
  obs[19] = weatherGrip;
  obs[20] = clamp((input.tyreTempsC[0] - 40) / 90, 0, 1.5);
  obs[21] = clamp((input.tyreTempsC[1] - 40) / 90, 0, 1.5);
  obs[22] = clamp((input.tyreTempsC[2] - 40) / 90, 0, 1.5);
  obs[23] = clamp((input.tyreTempsC[3] - 40) / 90, 0, 1.5);
  obs[24] = input.tyreWear01;
  obs[25] = 0.72;
  obs[26] = input.tyreWear01 * weatherGrip;
  obs[27] = 1 - input.tyreWear01;
  obs[28] = 0.5;
  obs[29] = input.gapAheadNorm;
  obs[30] = input.latAheadNorm;
  obs[31] = input.gapBehindNorm;
  obs[32] = input.lap / Math.max(1, input.totalLaps);
  obs[33] = Math.min(1, input.lapTimeSecs / 120);
  obs[34] = Math.max(0, 1 - (input.lap - 1 + obs[11]) / Math.max(1, input.totalLaps));
  obs[35] = rain;
  obs[36] = input.weather === "wet" ? 1 : input.weather === "damp" ? 0.5 : 0;
  obs[37] = (36 - 15 * rain) / 50;
  obs[38] = input.fuel01;
  obs[39] = input.ers01;
  obs[40] = (input.engineTempC - 70) / 60;
  obs[41] = input.damage01;

  for (let i = 0; i < obs.length; i++) {
    if (!Number.isFinite(obs[i])) {
      return {
        obs,
        valid: false,
        reason: `Non-finite observation at index ${i}`,
      };
    }
    obs[i] = clamp(obs[i], -5, 5);
  }
  return { obs, valid: true, reason: null };
}
