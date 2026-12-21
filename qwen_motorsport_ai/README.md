# Qwen-Powered Autonomous Motorsport AI Ecosystem

Optimized for **Apple Silicon (M4, 16 GB Unified Memory)** — combining:
1. **Fine-tuned Qwen racing intelligence** (`Qwen3-4B` for local LoRA SFT/DPO training; `qwen3:8b` for local Ollama inference & distillation).
2. **Separate PPO autonomous driving brain** (`rl_ai/` → ONNX + browser JSON weights; zero LLM calls per frame).
3. **Structured 6-agent blackboard** (Driver, Race Engineer, Strategy, Tyre, Performance, Weather) sharing **one** loaded LLM in memory.

> **Hardware note (Apple M4, 16 GB):** CUDA-only `bitsandbytes` QLoRA does **not** work natively on Apple Silicon MPS. Training scripts use native PyTorch `MPS` with `LoRA` (`batch_size=1`, `grad_accum=8`, gradient checkpointing, `bfloat16`).
>
> **Honest status:** `qwen3:8b` (`5.2 GB`) and `qwen3:4b` (`2.5 GB`) are already installed in Ollama on this machine. `transformers`, `peft`, `trl`, and `datasets` are **not yet installed**, so no LoRA/DPO fine-tuning has been executed yet.

## Pipeline Commands

```bash
# 1. Install Apple Silicon compatible training stack
python3 -m venv qwen_motorsport_ai/.venv
source qwen_motorsport_ai/.venv/bin/activate
pip install -r qwen_motorsport_ai/requirements.txt

# 2. Validate & split real exported simulator telemetry JSONL
python3 -m qwen_motorsport_ai.dataset_builder --input path/to/real_telemetry.jsonl --out-dir qwen_motorsport_ai/data

# 3. LoRA SFT fine-tuning (Qwen3-4B fits cleanly in 16 GB unified memory)
python3 -m qwen_motorsport_ai.train_sft_lora --base-model Qwen/Qwen3-4B --epochs 2

# 4. Optional DPO preference optimization
python3 -m qwen_motorsport_ai.train_dpo --base-model Qwen/Qwen3-4B --dataset qwen_motorsport_ai/data/dpo_pairs.jsonl

# 5. Evaluate & distill qwen3:8b teacher -> compact training JSONL
python3 -m qwen_motorsport_ai.eval_and_distill --model qwen3:8b --eval-file qwen_motorsport_ai/data/sft_eval.jsonl --distill-out qwen_motorsport_ai/data/distilled.jsonl
```
