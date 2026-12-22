# AI Race Engineer (Groq API)

Replaced the local Ollama / Qwen3:8B race engineer integration with **Groq** (`llama-3.3-70b-versatile`) with **zero breaking changes** to physics, vehicles, voice commands, or multiplayer.

## How It Works
- **Production (Recommended — Zero Exposed Keys):**
  - Cloudflare Pages Function `functions/api/engineer.ts` (`GET`/`POST /api/engineer`) proxies requests to `https://api.groq.com/openai/v1/chat/completions` using the server-side `GROQ_API_KEY` secret (and optional `GROQ_MODEL`, defaulting to `llama-3.3-70b-versatile`).
  - Set your secret in Cloudflare Pages (`Settings → Environment variables → Add secret`): `GROQ_API_KEY`, or via CLI:
    ```bash
    npx wrangler pages secret put GROQ_API_KEY --project-name f1-3d-grand-prix
    ```
- **Local / Browser Override (Optional):**
  - Inside the **`RADIO`** tab, paste a key into `Groq API key (local, optional)` and press **Save**. It stays strictly in your browser's `localStorage` (`f1_groq_api_key`) and never touches Git or the server.
- **Offline Fallback:**
  - When no Groq key is configured or the API times out, the status pill reads `LOCAL` and every question/command responds instantaneously using the deterministic `RaceEngineerAI` engine.

## Automated Tests

```bash
npm run test:engineer
```
