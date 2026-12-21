"""Apple Silicon (M4, 16 GB unified memory) configuration for Qwen racing specialization."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List


MODEL_REGISTRY: Dict[str, Dict[str, object]] = {
    "qwen3-4b": {
        "hf_id": "Qwen/Qwen3-4B",
        "ollama_tag": "qwen3:4b",
        "recommended_for": "Local LoRA SFT & DPO training on 16 GB unified memory",
        "approx_vram_gb": 8.5,
    },
    "qwen3-8b": {
        "hf_id": "Qwen/Qwen3-8B",
        "ollama_tag": "qwen3:8b",
        "recommended_for": "Local Ollama inference, strategy reasoning & teacher distillation",
        "approx_vram_gb": 5.2,
    },
}

AGENT_ROLES: Dict[str, str] = {
    "driver": "AI Racing Driver — communicates balance, braking feel, grip, and overtaking intent.",
    "race_engineer": "AI Race Engineer — concise radio calls, flags, safety, and driver coaching.",
    "strategy_engineer": "AI Strategy Engineer — 1/2-stop plans, pit windows, undercut/overcut, SC/VSC.",
    "tyre_engineer": "AI Tyre Engineer — thermal window, wear rate, pressure, and compound switches.",
    "performance_engineer": "AI Performance Engineer — ERS harvest/deploy, fuel mix, aero balance, setup.",
    "weather_engineer": "AI Weather Engineer — grip evolution, damp/wet crossovers, radar forecast.",
}


@dataclass
class AppleSiliconTrainConfig:
    base_model: str = "Qwen/Qwen3-4B"
    dataset_path: str = "qwen_motorsport_ai/data/sft_train.jsonl"
    eval_path: str = "qwen_motorsport_ai/data/sft_eval.jsonl"
    output_dir: str = "qwen_motorsport_ai/checkpoints/qwen3-4b-racing-lora"
    max_seq_len: int = 1024
    per_device_batch_size: int = 1
    gradient_accumulation_steps: int = 8
    learning_rate: float = 1.5e-4
    num_epochs: int = 2
    lora_r: int = 16
    lora_alpha: int = 32
    lora_dropout: float = 0.05
    target_modules: List[str] = field(
        default_factory=lambda: ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]
    )
    gradient_checkpointing: bool = True
    seed: int = 42
    max_grad_norm: float = 1.0
    logging_steps: int = 10
    save_steps: int = 50


def detect_device() -> str:
    try:
        import torch

        if torch.backends.mps.is_available():
            return "mps"
        if torch.cuda.is_available():
            return "cuda"
    except ImportError:
        pass
    return "cpu"
