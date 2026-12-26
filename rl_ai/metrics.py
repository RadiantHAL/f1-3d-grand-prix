"""Training log, TensorBoard scalars and the four Matplotlib charts."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Optional

try:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
except ImportError:
    plt = None

try:
    from torch.utils.tensorboard import SummaryWriter
except ImportError:  # TensorBoard is optional; JSON + PNGs are always written
    SummaryWriter = None

AI, HUMAN = "#2a78d6", "#eb6834"


class Logger:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        self.path = folder / "metrics.json"
        self.rows: List[Dict] = []
        self.writer = SummaryWriter(str(folder / "tb")) if SummaryWriter else None

    def log(self, row: Dict) -> None:
        self.rows.append(row)
        self.path.write_text(json.dumps(self.rows), encoding="utf-8")
        if self.writer:
            for key, value in row.items():
                if isinstance(value, (int, float)) and key != "steps":
                    self.writer.add_scalar(key, value, row["steps"])

    def plot_curves(self, benchmark_label: str) -> None:
        if plt is None:
            print("Note: matplotlib not installed; skipping PNG charts (metrics.json written).")
            return
        def series(key):
            pts = [(r["steps"], r[key]) for r in self.rows if r.get(key) is not None]
            return ([p[0] / 1e6 for p in pts], [p[1] for p in pts])

        def chart(name, title, ylabel, lines, ref=None):
            fig, ax = plt.subplots(figsize=(8, 4))
            for key, label, color in lines:
                ax.plot(*series(key), label=label, color=color, linewidth=2)
            if ref:
                ax.axhline(ref[0], color=HUMAN, linestyle="--", linewidth=1.5, label=ref[1])
            stage2 = next((r["steps"] / 1e6 for r in self.rows if r.get("stage") == 2), None)
            if stage2 is not None:
                ax.axvline(stage2, color="#999999", linewidth=1)
                ax.annotate("race stage", (stage2, ax.get_ylim()[1]), fontsize=8, va="top")
            ax.set(title=title, xlabel="Training steps (millions)", ylabel=ylabel)
            ax.grid(alpha=0.25)
            ax.legend()
            fig.tight_layout()
            fig.savefig(self.folder / name, dpi=130)
            plt.close(fig)

        bench = next((r["benchmark_lap"] for r in self.rows if r.get("benchmark_lap")), None)
        chart("lap_time.png", "Mean lap time (clean evaluation laps)", "seconds",
              [("lap_time", "AI", AI)], (bench, benchmark_label) if bench else None)
        chart("crash_rate.png", "Crash / DNF rate", "% of episodes",
              [("quali_dnf_pct", "evaluation, qualifying", AI), ("race_dnf_pct", "evaluation, race", HUMAN),
               ("train_crash_pct", "training (exploring)", "#1baf7a")],
              (5.0, "5% target"))
        chart("entropy.png", "Policy entropy", "nats", [("entropy", "entropy", AI)])


def telemetry_overlay(folder: Path, track_id: str, ref: List[List[float]], ai: List[List[float]], ref_label: str) -> Optional[Path]:
    """Both traces are [track distance, speed, throttle, brake, fuel mode, boost mode] rows."""
    if plt is None or not ref or not ai:
        return None
    ref, ai = sorted(ref), sorted(ai)
    fig, axes = plt.subplots(5, 1, figsize=(12, 11), sharex=True, height_ratios=[3, 1, 1, 1, 1])
    for ax, col, name in zip(axes, (1, 2, 3, 4, 5), ("Speed (m/s)", "Throttle", "Brake", "Fuel mode", "Boost mode")):
        ax.plot([r[0] for r in ref], [r[col] for r in ref], color=HUMAN, label=ref_label, linewidth=1.5)
        ax.plot([r[0] for r in ai], [r[col] for r in ai], color=AI, label="AI", linewidth=1.2)
        ax.set_ylabel(name)
        ax.grid(alpha=0.25)
        if col >= 4:
            ax.set_yticks([0, 1, 2])
    axes[0].set_title(f"Telemetry overlay: {track_id}")
    axes[0].legend(loc="lower right")
    axes[-1].set_xlabel("Track distance (m)")
    fig.tight_layout()
    out = folder / f"telemetry_{track_id}.png"
    fig.savefig(out, dpi=130)
    plt.close(fig)
    return out
