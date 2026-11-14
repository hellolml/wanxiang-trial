#!/usr/bin/env python3
"""Isolated, bounded checks for the RTS and its legacy mode entry points."""
from pathlib import Path
import json
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'work/integration-v029/godot-tests'
OUT.mkdir(parents=True, exist_ok=True)
GODOT = '/Applications/Godot.app/Contents/MacOS/Godot'
TESTS = [('rts/test_legion_lobby', []), ('rts/test_legion_navigation', []), ('rts/test_legion_navigation', ['--mobile']), ('rts/test_three_runtime', []), ('rts/test_three_runtime', ['--mobile']),
         ('rts/test_classic_hero_entry', ['--hero-adventure']), ('rts/test_unit_art', []), ('rts/test_multiplayer_sim', []), ('rts/test_network_rules', []), ('rts/test_commands', []), ('rts/test_simulation', []), ('rts/test_match', []), ('rts/test_entry', []),
         ('combat/test_hub', []), ('combat/test_shield_forms', []),
         ('combat/test_wanxiang', []), ('combat/test_mobile_controls', ['--mobile'])]
results = []
for name, extra in TESTS:
    variant = '-mobile' if '--mobile' in extra else ''
    path = OUT / (name.replace('/', '-') + variant + '.log')
    started = time.monotonic()
    with path.open('w') as log:
        try:
            code = subprocess.run([GODOT, '--headless', '--path', str(ROOT / 'game'),
                '--script', str(ROOT / 'tests' / (name + '.gd')), '--',
                '--profile=user://rts_v029_qa.json', *extra],
                stdout=log, stderr=subprocess.STDOUT, timeout=120).returncode
        except subprocess.TimeoutExpired:
            code = 124
    lines = path.read_text().splitlines()
    errors = [line for line in lines if 'ERROR:' in line or 'FAIL:' in line or 'SCRIPT ERROR' in line]
    result = dict(test=name, arguments=extra, exit=code, errors=errors[:20], seconds=round(time.monotonic()-started, 2), summary=lines[-1] if lines else '')
    results.append(result)
    print(json.dumps(result, ensure_ascii=False), flush=True)
    (OUT / 'test-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2))
raise SystemExit(int(any(r['exit'] or r['errors'] for r in results)))
