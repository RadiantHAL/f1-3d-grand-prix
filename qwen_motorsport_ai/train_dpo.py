"""Direct Preference Optimization (DPO) training on racing strategy preference pairs."""
from __future__ import annotations

import argparse
from pathlib import Path

from .config import detect_device


def main() -> None:
    parser = argparse.ArgumentParser(description="DPO preference optimization for Qwen motorsport strategy adapters.")
    parser.add_argument("--base-model", default="Qwen/Qwen3-4B")
    parser.add_argument("--dataset", default="qwen_motorsport_ai/data/dpo_pairs.jsonl")
    parser.add_argument("--output-dir", default="qwen_motorsport_ai/checkpoints/qwen3-4b-racing-dpo")
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--beta", type=float, default=0.1)
    parser.add_argument("--lr", type=float, default=5e-5)
    args = parser.parse_args()

    if not Path(args.dataset).exists():
        raise FileNotFoundError(
            f"DPO dataset not found: {args.dataset}. Each line must contain JSON keys: prompt, chosen, rejected."
        )

    device = detect_device()
    import torch
    from datasets import load_dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer
    from trl import DPOConfig, DPOTrainer

    dtype = torch.bfloat16 if device in ("mps", "cuda") else torch.float32
    tokenizer = AutoTokenizer.from_pretrained(args.base_model, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        torch_dtype=dtype,
        low_cpu_mem_usage=True,
        trust_remote_code=True,
    )
    ds = load_dataset("json", data_files=args.dataset, split="train")

    lora_cfg = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
        bias="none",
        task_type="CAUSAL_LM",
    )
    dpo_cfg = DPOConfig(
        output_dir=args.output_dir,
        beta=args.beta,
        learning_rate=args.lr,
        num_train_epochs=args.epochs,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=8,
        dataloader_pin_memory=False,
        report_to=[],
    )
    trainer = DPOTrainer(
        model=model,
        args=dpo_cfg,
        train_dataset=ds,
        peft_config=lora_cfg,
        processing_class=tokenizer,
    )
    trainer.train()
    trainer.save_model(args.output_dir)
    print(f"Saved DPO adapter checkpoint -> {args.output_dir}")


if __name__ == "__main__":
    main()
