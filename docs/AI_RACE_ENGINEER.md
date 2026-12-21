# AI Race Engineer (Ollama + Qwen3:8B)

Integrated cleanly into the existing Vite + TypeScript + Three.js architecture under `src/game/raceEngineer/` with **zero breaking changes** to physics, vehicle models, voice commands, or multiplayer.

> **Architecture note:** This repository does **not** use a NestJS backend; it is a Vite + Three.js frontend with Cloudflare Pages Functions (`functions/api/`). The `RaceEngineerService` connects directly to local Ollama (`http://localhost:11434`) for single-player / local sessions, and exposes an optional `connectWebSocket(url)` client matching the `race:*` / `engineer:*` event contract if you run a separate backend gateway.

## Modules

| File | Responsibility |
| --- | --- |
| `src/game/raceEngineer/types.ts` | Telemetry, warning, strategy, radio & WebSocket DTO types (nullable for unavailable values). |
| `src/game/raceEngineer/TelemetryAnalyzer.ts` | Validates telemetry, outputs `"unavailable"` for missing values (never fabricates), detects flag/tyre/engine/damage/ERS/fuel/final-lap warnings. |
| `src/game/raceEngineer/RaceStrategyEngine.ts` | Deterministic numerical strategy engine (1/2-stop, pit window, compound, undercut/overcut, fuel/ERS, SC/VSC). |
| `src/game/raceEngineer/OllamaEngineerClient.ts` | Streaming `POST /api/chat` client for `qwen3:8b` (`temperature: 0.4`, `num_ctx: 4096`, `think: false`), timeouts, stale-request cancellation, and caching. |
| `src/game/raceEngineer/RadioQueueManager.ts` | Priority queue (`CRITICAL > HIGH > NORMAL > LOW`), mute/volume controls, duplicate suppression, and radio start/end beeps. |
| `src/game/raceEngineer/RaceEngineerService.ts` | Orchestrates analyzer, strategy engine, Ollama client, radio queue, and event bus (`race:*` → `engineer:*`). |

## Local Ollama Setup

```bash
# 1. Confirm qwen3:8b is installed
ollama list

# 2. Allow browser requests from Vite / localhost (CORS)
OLLAMA_ORIGINS="http://localhost:5173,http://127.0.0.1:5173" ollama serve
```

When Ollama is running and `qwen3:8b` is available, the **RADIO** tab status pill turns green (`QWEN3:8B`).
When Ollama is unreachable (e.g. Cloudflare Pages, mobile, or offline), the pill shows `LOCAL` and every question/command falls back instantaneously to the deterministic `RaceEngineerAI` engine.

## Automated Tests

```bash
npm run test:engineer
```

Covers all 13 checks: Ollama probe, Qwen3:8B config & `<think>` stripping, telemetry validation & null honesty, strategy math, tyre warnings, wet pit call, SC/VSC alerts, all flag types, event bus, timeout handling, queue deduplication/mute, and fallback responses.
