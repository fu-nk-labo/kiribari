"""開発用のローカルサーバー（公開ページには不要）。

    python dev/serve.py [port]

リポジトリ直下を http://localhost:8765/ で配信します。
テスト用に POST /dev-upload?name=xxx.mp4 で送られたファイルを dev/out/ に保存します（localhost のみ）。
"""
import http.server
import os
import sys
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'dev', 'out')
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != '/dev-upload':
            self.send_error(404)
            return
        name = os.path.basename(urllib.parse.parse_qs(u.query).get('name', ['upload.bin'])[0]) or 'upload.bin'
        n = int(self.headers.get('Content-Length', 0))
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name), 'wb') as f:
            f.write(self.rfile.read(n))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'ok')


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
