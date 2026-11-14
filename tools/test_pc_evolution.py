#!/usr/bin/env python3
"""Bounded regression runs, isolated from the player's profile and saves."""
from pathlib import Path
import json
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "work/pc-v021"
GODOT = "/Applications/Godot.app/Contents/MacOS/Godot"
TESTS = [
    "shield_forms", "pc_controls", "feedback_budget", "pan_skills", "wanxiang",
    "growth_rules", "growth_combat", "growth_hud", "heroes", "chapter_run",
    "open_courtyard", "hub", "directional_facing", "vfx_lifecycle",
    "refined_visuals", "courtyard_craft", "floor_depth", "mobile_controls",
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    results = []
    for name in TESTS:
        start = time.monotonic()
        log = OUT / f"test_{name}.log"
        command = [GODOT, "--headless", "--path", str(ROOT / "game"), "--script",
                   str(ROOT / f"tests/combat/test_{name}.gd"), "--",
                   "--profile=user://pc_v021_qa.json"]
        if name == "mobile_controls":
            command.append("--mobile")
        with log.open("w") as output:
            try:
                code = subprocess.run(command, cwd=ROOT, stdout=output,
                                      stderr=subprocess.STDOUT, timeout=120).returncode
            except subprocess.TimeoutExpired:
                code = 124
        lines = log.read_text().splitlines()
        errors = [line for line in lines if "ERROR:" in line or "FAIL:" in line]
        result = dict(test=name, exit=code, errors=errors[:10],
                      seconds=round(time.monotonic() - start, 1),
                      summary=lines[-1] if lines else "")
        results.append(result)
        print(json.dumps(result, ensure_ascii=False), flush=True)
        (OUT / "test-results.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))
    return int(any(r["exit"] or r["errors"] for r in results))


if __name__ == "__main__":
    raise SystemExit(main())
