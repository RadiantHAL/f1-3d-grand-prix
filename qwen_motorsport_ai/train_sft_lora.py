"""Apple Silicon (MPS) LoRA SFT fine-tuning script using Hugging Face Transformers, PEFT & TRL."""
from __future__ import annotations

import argparse
from pathlib import Path

from .config import AppleSiliconTrainConfig, detect_device


def main() -> None:
    parser = argparse.ArgumentParser(description="LoRA SFT fine-tuning for Qwen3 racing specialization (Apple Silicon optimized).")
    parser.add_argument("--base-model", default="Qwen/Qwen3-4B")
    parser.add_argument("--dataset", default="qwen_motorsport_ai/data/sft_train.jsonl")
    parser.add_argument("--eval-dataset", default="qwen_motorsport_ai/data/sft_eval.jsonl")
    parser.add_argument("--output-dir", default="qwen_motorsport_ai/checkpoints/qwen3-4b-racing-lora")
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--lr", type=float, default=1.5e-4)
    parser.add_argument("--lora-r", type=int, default=16)
    parser.add_argument("--max-seq-len", type=int, default=1024)
    args = parser.parse_args()

    cfg = AppleSiliconTrainConfig(
        base_model=args.base_model,
        dataset_path=args.dataset,
        eval_path=args.eval_dataset,
        output_dir=args.output_dir,
        num_epochs=args.epochs,
        learning_rate=args.lr,
        lora_r=args.lora_r,
        max_seq_len=args.max_seq_len,
    )
    device = detect_device()
    print(f"Device: {device} | Base model: {cfg.base_model} | LoRA r={cfg.lora_r}")

    import torch
    from datasets import load_dataset
    from peft import LoraConfig
    from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments
    from trl import SFTTrainer

    if not Path(cfg.dataset_path).exists():
        raise FileNotFoundError(
            f"Dataset not found: {cfg.dataset_path}. Export real simulator telemetry first and run dataset_builder.py."
        )

    dtype = torch.bfloat16 if device in ("mps", "cuda") else torch.float32
    tokenizer = AutoTokenizer.from_pretrained(cfg.base_model, trust_remote_code=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        cfg.base_model,
        torch_dtype=dtype,
        low_cpu_mem_usage=True,
        trust_remote_code=True,
    )
    if cfg.gradient_checkpointing:
        model.gradient_checkpointing_enable()

    lora_cfg = LoraConfig(
        r=cfg.lora_r,
        lora_alpha=cfg.lora_alpha,
        lora_dropout=cfg.lora_dropout,
        target_modules=cfg.target_modules,
        bias="none",
        task_type="CAUSAL_LM",
    )

    train_ds = load_dataset("json", data_files=cfg.dataset_path, split="train")
    eval_ds = (
        load_dataset("json", data_files=cfg.eval_path, split="train")
        if Path(cfg.eval_path).exists()
        else None
    )

    train_args = TrainingArguments(
        output_dir=cfg.output_dir,
        num_train_epochs=cfg.num_epochs,
        per_device_train_batch_size=cfg.per_device_batch_size,
        gradient_accumulation_steps=cfg.gradient_accumulation_steps,
        learning_rate=cfg.learning_rate,
        max_grad_norm=cfg.max_grad_norm,
        logging_steps=cfg.logging_steps,
        save_steps=cfg.save_steps,
        save_total_limit=3,
        bf16=(device == "cuda"),
        fp16=False,
        dataloader_pin_memory=False,
        report_to=[],
        seed=cfg.seed,
    )

    trainer = SFTTrainer(
        model=model,
        args=train_args,
        train_dataset=train_ds,
        eval_dataset=eval_ds,
        peft_config=lora_cfg,
        processing_class=tokenizer,
    )
    trainer.train()
    trainer.save_model(cfg.output_dir)
    tokenizer.save_pretrained(cfg.output_dir)
    print(f"Saved LoRA adapter checkpoint -> {cfg.output_dir}")


if __name__ == "__main__":
    main()
