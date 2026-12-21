"""Single-model multi-agent coordinator (runs all 6 specialist roles sequentially in 16 GB RAM)."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Dict

from .config import AGENT_ROLES


@dataclass
class MultiAgentBlackboard:
    telemetry: Dict[str, object] = field(default_factory=dict)
    reports: Dict[str, Dict[str, object]] = field(default_factory=dict)

    def build_role_prompt(self, role: str) -> str:
        if role not in AGENT_ROLES:
            raise ValueError(f"Unknown agent role: {role}")
        context = {
            "role": role,
            "responsibility": AGENT_ROLES[role],
            "telemetry": self.telemetry,
            "peerReports": self.reports,
        }
        return json.dumps(context, separators=(",", ":"))

    def record_report(self, role: str, payload: Dict[str, object]) -> None:
        if role not in AGENT_ROLES:
            raise ValueError(f"Unknown agent role: {role}")
        self.reports[role] = payload
