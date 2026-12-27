#!/usr/bin/env python3
"""Build and archive the Windows x64 legion edition without replacing old releases."""
from pathlib import Path
import hashlib
import json
import os
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / 'desktop/windows'
version = json.loads((source / 'package.json').read_text())['version']
output = Path(os.environ.get('WANXIANG_WINDOWS_OUTPUT', ROOT / 'work/windows-v087')).resolve()
archive = ROOT / f'builds/windows/WanxiangLegion-v{version}-windows-x64.zip'
if archive.exists():
    raise SystemExit(f'已有发布包，拒绝覆盖：{archive}')
subprocess.run(['npm.cmd' if os.name == 'nt' else 'npm', 'run', 'package'], cwd=source, check=True, shell=os.name == 'nt')
result = json.loads((output / 'package-result.json').read_text())
package = Path(result['paths'][0])
archive.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(archive, 'x', zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
    for item in sorted(package.rglob('*')):
        if item.is_file():
            bundle.write(item, item.relative_to(package.parent))
digest = hashlib.file_digest(archive.open('rb'), 'sha256').hexdigest()
record = {**result, 'archive': str(archive), 'bytes': archive.stat().st_size, 'sha256': digest,
          'windowsRuntimeVerified': False}
(output / 'build-result.json').write_text(json.dumps(record, ensure_ascii=False, indent=2))
archive.with_suffix('.zip.sha256').write_text(f'{digest}  {archive.name}\n')
print(json.dumps(record, ensure_ascii=False, indent=2))
