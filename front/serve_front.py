"""سرور ساده‌ی فرانت‌اند ZAMANI.

این نسخه فایل‌های واقعی (html/css/js/فونت) را درست سرو می‌کند و فقط برای
مسیرهای ناشناخته‌ی بدون پسوند، به index.html برمی‌گردد. نسخه‌ی قبلی همه‌ی
درخواست‌ها را به index.html تغییر می‌داد و باعث می‌شد CSS/JS/HTML هرگز
درست بارگذاری نشوند (صفحه به شکل «HTML خام» دیده می‌شد).
"""

import http.server
import os
import socket
import socketserver
import sys

PREFERRED_PORT = int(os.environ.get("PORT", "5502"))
ROOT = os.path.dirname(os.path.abspath(__file__))


class FrontHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        clean = self.path.split("?", 1)[0].split("#", 1)[0]
        target = self.translate_path(clean)

        if os.path.isdir(target):
            if os.path.exists(os.path.join(target, "index.html")):
                self.path = clean.rstrip("/") + "/index.html"
        elif not os.path.exists(target):
            # فقط مسیرهای بدون پسوند (مثل روت‌های SPA) به index.html برمی‌گردند
            _, ext = os.path.splitext(clean)
            if not ext:
                self.path = "/index.html"

        return super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stdout.write("[front] %s - %s\n" % (self.address_string(), fmt % args))
        sys.stdout.flush()


class ThreadingServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def find_free_port(preferred, attempts=12):
    for port in range(preferred, preferred + attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return preferred


def main():
    port = find_free_port(PREFERRED_PORT)
    os.chdir(ROOT)

    with ThreadingServer(("127.0.0.1", port), FrontHandler) as httpd:
        print("ZAMANI front-end server is running:")
        print("  Site          : http://127.0.0.1:%d/" % port)
        print("  Login         : http://127.0.0.1:%d/log.html" % port)
        print("  Secretary     : http://127.0.0.1:%d/monshi.html" % port)
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")


if __name__ == "__main__":
    main()
