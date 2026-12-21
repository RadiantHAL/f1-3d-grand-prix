"""Evaluate Qwen racing models on held-out scenarios & generate distillation pairs."""
from __future__ import annotations

import argparse
import json
import time
import urllib.request
from pathlib import Path
from typing import Dict, List


def call_ollama_chat(base_url: str, model: str, system: str, user: str, timeout_s: float = 20.0) -> Tuple_res:
    payload = json.dumps(
        {
            "model": model,
            "stream": False,
            "think": False,
            "options": {"temperature": 0.2, "num_ctx": 4096, "num_predict": 160},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/chat",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    latency_ms = (time.time() - t0) * 1000.0
    content = str(data.get("message", {}).get("content", "")).strip()
    return content, latency_ms


Tuple_res = tuple[str, float]


def validate_json_output(raw: str) -> bool:
    try:
        obj = json.loads(raw)
        if not isinstance(obj, dict):
            return False
        return all(k in obj for k in ("role", "priority", "action", "message"))
    except Exception:
        return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate local Ollama Qwen model on held-out motorsport scenarios.")
    parser.add_argument("--model", default="qwen3:8b")
    parser.add_argument("--eval-file", required=True)
    parser.add_argument("--base-url", default="http://localhost:11434")
    parser.add_argument("--distill-out", default="")
    args = parser.parse_args()

    rows: List[Dict[str, object]] = [
        json.loads(line)
        for line in Path(args.eval_file).read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    valid_json = 0
    latencies: List[float] = []
    distilled: List[Dict[str, object]] = []

    for row in rows:
        msgs = row.get("messages", [])
        if not isinstance(msgs, list) or len(msgs) < 2:
            continue
        sys_txt = str(msgs[0]["content"])
        usr_txt = str(msgs[1]["content"])
        out, ms = call_ollama_chat(args.base_url, args.model, sys_txt, usr_txt)
        latencies.append(ms)
        if validate_json_output(out):
            valid_json += 1
            if args.distill_out:
                distilled.append(
                    {
                        "messages": [
                            {"role": "system", "content": sys_txt},
                            {"role": "user", "content": usr_txt},
                            {"role": "assistant", "content": out},
                        ]
                    }
                )

    if args.distill_out and distilled:
        Path(args.distill_out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.distill_out).write_text(
            "\n".join(json.dumps(x) for x in distilled), encoding="utf-8"
        )

    avg_ms = sum(latencies) / len(latencies) if latencies else 0.0
    print(
        json.dumps(
            {
                "model": args.model,
                "samples": len(latencies),
                "valid_json_rate": round(valid_json / max(1, len(latencies)), 3),
                "avg_latency_ms": round(avg_ms, 1),
                "distilled_saved": len(distilled),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
