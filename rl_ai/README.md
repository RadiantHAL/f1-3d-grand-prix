# Autonomous Self-Learning Racing AI (PPO + Curriculum + Self-Play)

Completely independent, LLM-free reinforcement learning pipeline using **Python + PyTorch** for training and **offline local neural-network inference** during gameplay.

## Current Environment Status
- Python `3.13.14` and `numpy` are installed locally.
- **`torch` and `onnx` are NOT yet installed** in the system Python environment, so **no model weights have been claimed as trained yet**.

## Setup & Training

```bash
# 1. Create a virtual environment and install dependencies
python3 -m venv rl_ai/.venv
source rl_ai/.venv/bin/activate
pip install -r rl_ai/requirements.txt

# 2. Train F1 policy (progresses automatically through the 10-stage curriculum)
python3 -m rl_ai.train --category f1 --iterations 100 --rollout-steps 2048

# 3. Resume interrupted training from latest checkpoint
python3 -m rl_ai.train --category f1 --iterations 200 --resume

# 4. Export best checkpoint to ONNX + browser JSON weights
python3 -m rl_ai.export_onnx \
  --checkpoint rl_ai/models/f1/best_model.pt \
  --category f1 \
  --version v1 \
  --out-dir public/models/ai
```

Train separate category-aware policies for `f1`, `gt`, `rally`, and `nascar`:
- `rl_ai/models/<category>/best_model.pt` (gated — never overwritten unless eval score improves)
- `public/models/ai/<category>/policy.onnx` (ONNX export)
- `public/models/ai/<category>/policy_weights.json` (zero-dependency offline browser inference)
- `rl_ai/runs/<category>/dashboard_metrics.json` (training dashboard metrics)

## In-Game Offline Runtime (`src/game/autonomousAI/`)
- **Zero external LLM calls** and **zero internet required**.
- Validates every 42-dim observation for `NaN`/`Infinity`.
- Clips every output strictly to safe steering/throttle/brake/ERS ranges.
- Falls back automatically to the built-in `Car.aiControls()` controller if no trained policy is loaded, if observations are corrupt, or if inference fails.
