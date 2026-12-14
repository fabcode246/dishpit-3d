#!/usr/bin/env python3
# Dev server with caching off.  A stale module is how you get "X is undefined"
# in a file you just edited, which looks exactly like a bug in the game.
import http.server, socketserver, sys

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, *a):
        pass

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler) as httpd:
    print(f"http://127.0.0.1:{port}  (no-store)")
    httpd.serve_forever()
