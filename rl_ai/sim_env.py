"""Python side of the bridge to the headless game simulator (rl_ai/sim/server.ts)."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any, Dict, Optional, Sequence

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
BUNDLE = ROOT / "rl_ai" / ".sim" / "server.mjs"


def build_sim() -> None:
    """Bundle the current game physics, so training never runs stale code."""
    subprocess.run(
        [
            "npx", "esbuild", "rl_ai/sim/server.ts", "--bundle", "--platform=node", "--format=esm",
            "--target=node20", f"--outfile={BUNDLE}", "--log-level=error",
            "--banner:js=import{createRequire}from'module';const require=createRequire(import.meta.url);",
        ],
        cwd=ROOT,
        check=True,
        shell=False,
    )


class Sim:
    def __init__(self) -> None:
        if not BUNDLE.exists():
            build_sim()
        self.proc = subprocess.Popen(
            ["node", str(BUNDLE)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, cwd=ROOT
        )

    def call(self, cmd: str, **kwargs: Any) -> Dict[str, Any]:
        assert self.proc.stdin and self.proc.stdout
        self.proc.stdin.write(json.dumps({"cmd": cmd, **kwargs}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError("Simulator exited unexpectedly")
        reply = json.loads(line)
        if "error" in reply:
            raise RuntimeError(reply["error"])
        return reply

    def make(
        self,
        category: str,
        envs: int,
        *,
        session_mode: int,
        opponents: int = 0,
        evaluate: bool = False,
        trace: bool = False,
        solo_share: float = 0.0,
        difficulty_level: Optional[float] = None,
        tracks: Optional[Sequence[str]] = None,
        seed: int = 1,
    ) -> tuple[np.ndarray, list[str]]:
        kwargs: Dict[str, Any] = dict(
            category=category, envs=envs, sessionMode=session_mode, opponents=opponents,
            evaluate=evaluate, trace=trace, soloShare=solo_share, tracks=list(tracks or []), seed=seed,
        )
        if difficulty_level is not None:
            kwargs["difficultyLevel"] = float(difficulty_level)
        reply = self.call("make", **kwargs)
        return np.asarray(reply["obs"], dtype=np.float32), reply["tracks"]

    def step(self, actions: np.ndarray):
        r = self.call("step", actions=np.round(actions, 4).tolist())
        return (
            np.asarray(r["obs"], dtype=np.float32),
            np.asarray(r["rewards"], dtype=np.float32),
            np.asarray(r["dones"], dtype=np.float32),
            r["ends"],
        )

    def close(self) -> None:
        if self.proc.stdin:
            self.proc.stdin.close()
        self.proc.wait(timeout=10)
