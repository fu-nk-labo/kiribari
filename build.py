"""KIRIBARI のビルド: src/*.js と app/ をまとめて、1ファイルの index.html を作ります。

使い方:  python build.py
必要なもの: Python 3 だけ（npm パッケージは不要）。
"""
import glob
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


VERSION = read('VERSION').strip()
sources = sorted(glob.glob('src/*.js'))
script = '\n'.join(f'/* ---- {os.path.basename(p)} ---- */\n' + read(p) for p in sources)
script = script.replace('@VERSION@', VERSION)
body = read('app/body.html').replace('@VERSION@', VERSION)
style = read('app/style.css')

TITLE = 'KIRIBARI 切り貼り — ブラウザで動く動画編集ツール'
DESC = 'インストール不要・外部送信なしの動画編集ツール。カット編集、約50種のテロップと吹き出し、手ブレ・キラキラ・炎などの演出、BGMの拍合わせ、AIにテロップを作らせる連携、MP4書き出し。'

html = f'''<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{TITLE}</title>
<meta name="description" content="{DESC}">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="{DESC}">
<style>
{style}
</style>
</head>
<body>
{body}
<script>
{script}
</script>
</body>
</html>
'''

with open('index.html', 'w', encoding='utf-8', newline='\n') as f:
    f.write(html)
print('index.html', len(html.encode('utf-8')), 'bytes,', len(sources), 'source files, v' + VERSION)
