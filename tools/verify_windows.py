#!/usr/bin/env python3
"""Verify the Windows bundle structure, architecture, and exact packaged source bytes."""
from pathlib import Path
import hashlib
import json
import struct
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
result_path = Path(sys.argv[1])
result = json.loads(result_path.read_text())
archive = Path(result['archive'])
package = Path(result['paths'][0])
app = package / 'resources/app'
digest = hashlib.file_digest(archive.open('rb'), 'sha256').hexdigest()
assert digest == result['sha256']
executable = (package / 'WanxiangLegion.exe').read_bytes()
assert executable[:2] == b'MZ'
header = struct.unpack_from('<I', executable, 0x3c)[0]
assert executable[header:header + 4] == b'PE\0\0'
assert struct.unpack_from('<H', executable, header + 4)[0] == 0x8664
assert json.loads((app / 'package.json').read_text())['version'] == result['version']
hashes = {}
for name in ['main.mjs', 'shell.mjs', 'policy.mjs', 'preload.cjs', 'service.mjs']:
    source = ROOT / 'desktop/windows' / name
    assert (app / name).read_bytes() == source.read_bytes(), name
    hashes[name] = hashlib.sha256(source.read_bytes()).hexdigest()
web_files = 0
for folder in ['dist', 'server', 'src']:
    for source in (ROOT / 'web-art-lab' / folder).rglob('*'):
        if source.is_file():
            relative = source.relative_to(ROOT / 'web-art-lab')
            assert (app / 'web' / relative).read_bytes() == source.read_bytes(), str(relative)
            web_files += 1
assert (package / 'LICENSE').is_file()
assert (package / 'LICENSES.chromium.html').is_file()
assert (app / 'licenses/Three-LICENSE.txt').is_file()
with zipfile.ZipFile(archive) as bundle:
    assert bundle.testzip() is None
    for source in package.rglob('*'):
        if source.is_file():
            relative = source.relative_to(package.parent).as_posix()
            assert bundle.read(relative) == source.read_bytes(), relative
verification = {**result, 'peMachine': 'AMD64', 'zipCRC': 'passed', 'exactWebFiles': web_files, 'shellSHA256': hashes,
                'checks': 'archive SHA256, every ZIP file, source bytes, PE architecture, license presence',
                'windowsRuntimeVerified': False}
target = result_path.parent / 'verification.json'
target.write_text(json.dumps(verification, ensure_ascii=False, indent=2))
print(json.dumps(verification, ensure_ascii=False, indent=2))
