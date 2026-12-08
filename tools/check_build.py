"""ビルド結果のチェック（CI 用）。

- index.html が src/ と app/ から作り直したものと同じか（作り直し忘れの防止）
- 中のスクリプトに文法の誤りがないか（node --check）
- 実行時に外部と通信するコードが入っていないか（方針の確認）
"""
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

with open('index.html', encoding='utf-8') as f:
    committed = f.read()
subprocess.run([sys.executable, 'build.py'], check=True, stdout=subprocess.DEVNULL)
with open('index.html', encoding='utf-8') as f:
    built = f.read()
ok = True
if committed != built:
    print('NG: index.html が src/ app/ と合っていません。python build.py を実行してコミットしてください。')
    ok = False

script = re.search(r'<script>([\s\S]*)</script>', built).group(1)
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t:
    t.write(script)
r = subprocess.run(['node', '--check', t.name], capture_output=True, text=True)
os.unlink(t.name)
if r.returncode:
    print('NG: スクリプトの文法エラー\n' + r.stderr)
    ok = False

src = ''.join(open(os.path.join('src', n), encoding='utf-8').read() for n in sorted(os.listdir('src')))
for pat, why in [(r'\bfetch\s*\(', 'fetch'), (r'XMLHttpRequest', 'XMLHttpRequest'), (r'WebSocket', 'WebSocket'),
                 (r'https?://', '外部 URL'), (r'Math\.random\s*\(', 'Math.random（描画が時刻で決まらなくなる）')]:
    if re.search(pat, src):
        print(f'NG: src/ に {why} があります（開発の方針を参照）')
        ok = False

print('OK' if ok else 'NG')
sys.exit(0 if ok else 1)
