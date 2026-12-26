# Weekend weather

`timeline.ts` turns a seed, circuit, model (realistic / chaos) and forecast accuracy into Friday,
Saturday and Sunday: showers, the radar's view of them, and a minute-by-minute sky that only moves
one step along Clear - Light Cloud - Overcast - Light Rain - Heavy Rain.

`trackState.ts` turns the sky into wetness, a drying line, standing water, temperatures and DRS.
`grip.ts` holds the tyre numbers, `strategy.ts` the AI pit calls, `climate.ts` the circuit profiles.
`WeekendWeather.ts` is the only thing the game talks to.

Time: each session stands for a full-length F1 session (a race is 95 weather-minutes), scaled to
however long it lasts on screen. All "minutes" in forecasts and radio calls are weather-minutes.

Debugging: `?wxseed=139` replays a weekend, `?wxdebug=1` shows live telemetry,
and `window.f1Weather.snapshot()`, `.weekend()`, `.replay(seed)` work from the console.

Tests: `npm run test:weather`.
