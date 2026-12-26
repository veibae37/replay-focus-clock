"""Serve the test build and synthetic documents on two loopback origins."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
from zipfile import ZIP_DEFLATED, ZipFile
import sys
import zlib


FIXTURES = Path(".build-cache/fixtures").resolve()
BUILD = Path("dist/web/clock").resolve()
MARKDOWN = """# 合成 Markdown 计划

- 第一条列表
- [ ] 阅读测试资料
- [x] 已检查练习
- [ ] 阅读测试资料
2. 数字列表

[安全链接](https://example.org/synthetic)
[无效链接](javascript:0)
<img src="https://example.org/should-not-load">
"""


def pdf():
    content = b"BT /F1 20 Tf 48 700 Td (Synthetic reading plan) Tj 0 -32 Td ([ ] Read chapter) Tj ET"
    drawing = b"q 400 0 0 300 40 300 cm /Pic Do Q"
    image = zlib.compress(bytes([42, 120, 220] * 200 + [192, 38, 50] * 200))

    def stream(data, properties=b""):
        return b"<< " + properties + b" /Length " + str(len(data)).encode() + b" >>\nstream\n" + data + b"\nendstream"

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 740] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>",
        stream(content),
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 740] /Contents 6 0 R /Resources << /XObject << /Pic 8 0 R >> >> >>",
        stream(drawing),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        stream(image, b"/Type /XObject /Subtype /Image /Width 20 /Height 20 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode"),
        b"<< /Title (Synthetic PDF plan) >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    locations = [0]
    for number, item in enumerate(objects, 1):
        locations.append(len(out))
        out.extend(f"{number} 0 obj\n".encode() + item + b"\nendobj\n")
    xref = len(out)
    out.extend(f"xref\n0 {len(locations)}\n0000000000 65535 f \n".encode())
    for offset in locations[1:]:
        out.extend(f"{offset:010} 00000 n \n".encode())
    out.extend(f"trailer\n<< /Size {len(locations)} /Root 1 0 R /Info 9 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(out)


def fixtures():
    FIXTURES.mkdir(parents=True, exist_ok=True)
    (FIXTURES / "plan.md").write_text(MARKDOWN, encoding="utf-8")
    (FIXTURES / "plan.pdf").write_bytes(pdf())
    (FIXTURES / "invalid.pdf").write_bytes(b"Not a PDF")
    with ZipFile(FIXTURES / "plan.docx", "w", ZIP_DEFLATED) as docx:
        docx.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        docx.writestr("docProps/core.xml", '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>合成 Word 计划</dc:title></cp:coreProperties>')
        docx.writestr("word/document.xml", """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Word 正文标题</w:t></w:r></w:p>
<w:p><w:r><w:t>□ 阅读 Word 测试</w:t></w:r></w:p>
<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="1"/></w14:checkbox></w:sdtPr><w:sdtContent><w:p><w:r><w:t>已检查 Word 结构</w:t></w:r></w:p></w:sdtContent></w:sdt>
</w:body></w:document>""")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlparse(self.path).path
        status = 200
        if path in ("/clock", "/clock/"):
            mime, content = "text/html; charset=utf-8", (BUILD / "index.html").read_bytes()
        elif path == "/clock/assets/audio.js":
            mime, content = "text/javascript", (BUILD / "assets/audio.js").read_bytes()
        elif path == "/clock/assets/pet/xiaonai-idle.mp4":
            mime, content = "video/mp4", (BUILD / "assets/pet/xiaonai-idle.mp4").read_bytes()
        elif path == "/clock/assets/pet/xiaonai-static.jpg":
            mime, content = "image/jpeg", (BUILD / "assets/pet/xiaonai-static.jpg").read_bytes()
        elif path in ("/article", "/blocked"):
            mime = "text/html; charset=utf-8"
            content = '<html><title>导入测试网页</title><script>0</script><main><h1>合成公开文章</h1><p>可阅读的测试正文。</p><img src="https://example.org/should-not-load"></main></html>'.encode()
        elif path == "/login":
            mime, content = "text/html", b"<title>Sign in</title><form><input type='password'></form>"
        elif path == "/download.pdf":
            mime, content = "application/pdf", (FIXTURES / "plan.pdf").read_bytes()
        else:
            status, mime, content = 404, "text/plain", b"Not found"
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        if path != "/blocked":
            self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *_):
        pass


fixtures()
if "--files-only" not in sys.argv:
    second = ThreadingHTTPServer(("127.0.0.1", 8767), Handler)
    Thread(target=second.serve_forever, daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
