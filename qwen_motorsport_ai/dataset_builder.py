"""Validates real simulator telemetry logs and builds SFT / DPO JSONL datasets."""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Dict, List, Tuple


REQUIRED_FIELDS = ("category", "flag", "weather", "lap", "totalLaps", "speedKmh", "tyreWearPct", "ersPct")


def validate_record(rec: Dict[str, object]) -> Tuple[bool, List[str]]:
    errors: List[str] = []
    for k in REQUIRED_FIELDS:
        if k not in rec:
            errors.append(f"missing:{k}")
    if "tyreWearPct" in rec:
        w = float(rec["tyreWearPct"])  # type: ignore[arg-type]
        if w < 0 or w > 100:
            errors.append("out_of_range:tyreWearPct")
    if "ersPct" in rec:
        e = float(rec["ersPct"])  # type: ignore[arg-type]
        if e < 0 or e > 100:
            errors.append("out_of_range:ersPct")
    return len(errors) == 0, errors


def build_sft_example(rec: Dict[str, object]) -> Dict[str, object]:
    """Convert a real validated telemetry record into a chat SFT training example."""
    system = (
        "You are an expert motorsport strategy and race engineering AI. "
        "Respond strictly in valid JSON with keys: role, priority, action, message, confidence. "
        "Never invent telemetry values not present in the input."
    )
    user = json.dumps(rec, separators=(",", ":"))
    target_action = str(rec.get("expectedAction", "stay_out"))
    target_priority = "CRITICAL" if str(rec.get("flag", "GREEN")).upper() in ("RED", "SC", "VSC", "DOUBLE_YELLOW") else "NORMAL"
    target_msg = str(
        rec.get(
            "expectedMessage",
            f"Telemetry verified for {str(rec.get('category', 'f1')).upper()} lap {rec.get('lap')}. Action: {target_action}.",
        )
    )
    assistant = json.dumps(
        {
            "role": str(rec.get("role", "race_engineer")),
            "priority": target_priority,
            "action": target_action,
            "message": target_msg,
            "confidence": float(rec.get("confidence", 0.9)),  # type: ignore[arg-type]
        },
        separators=(",", ":"),
    )
    return {
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
            {"role": "assistant", "content": assistant},
        ]
    }


def split_dataset(
    input_jsonl: Path,
    out_dir: Path,
    eval_ratio: float = 0.15,
    seed: int = 42,
) -> Dict[str, int]:
    rows: List[Dict[str, object]] = []
    rejected = 0
    for line in input_jsonl.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        raw = json.loads(line)
        ok, _ = validate_record(raw)
        if not ok:
            rejected += 1
            continue
        rows.append(build_sft_example(raw))

    rng = random.Random(seed)
    rng.shuffle(rows)
    n_eval = max(1, int(len(rows) * eval_ratio)) if len(rows) > 1 else 0
    eval_rows = rows[:n_eval]
    train_rows = rows[n_eval:]

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "sft_train.jsonl").write_text(
        "\n".join(json.dumps(r) for r in train_rows), encoding="utf-8"
    )
    (out_dir / "sft_eval.jsonl").write_text(
        "\n".join(json.dumps(r) for r in eval_rows), encoding="utf-8"
    )
    return {"train": len(train_rows), "eval": len(eval_rows), "rejected": rejected}


def main() -> None:
    parser = argparse.ArgumentParser(description="Build validated SFT JSONL dataset from real simulator telemetry logs.")
    parser.add_argument("--input", required=True, help="Path to exported real telemetry JSONL file")
    parser.add_argument("--out-dir", default="qwen_motorsport_ai/data")
    parser.add_argument("--eval-ratio", type=float, default=0.15)
    args = parser.parse_args()
    stats = split_dataset(Path(args.input), Path(args.out_dir), eval_ratio=args.eval_ratio)
    print(f"Dataset built: {stats}")


if __name__ == "__main__":
    main()
