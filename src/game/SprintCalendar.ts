import { type TrackId } from "./TrackPresets";

/** 4 rounds: 1 sprint, 6 or 8: 2, 10: 3. Under 3 rounds: none. */
export function pickSprintRounds(
  calendar: readonly TrackId[],
  fromRound = 0,
  rng: () => number = Math.random
): TrackId[] {
  const count = calendar.length < 3 ? 0 : Math.round(calendar.length * 0.25);
  const pool = calendar.slice(fromRound);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
