"""Serves the AI World folder on http://localhost:8081 and makes her voice.

Her voice: girl_voice.py (Piper teen girl voice, on this laptop). TWO_VOICES_V1 (30 Nov): the only voice served here;
her HD voice (her_voice.py) and VoiceStudio were removed. Live chat talks with Gemini's Laomedeia voice instead.
Speech-to-text for Live chat (/v1/audio/transcriptions) goes to her ears (her_ears.py, Whisper large-v3-turbo,
port 3902); without them the page uses Gemini's or the browser's own speech recognition.

Run:  python page_server.py            (port 8081)
      python page_server.py 8090       (another port)
"""
import hashlib
import http.server
import os
import socketserver
import sys
import threading
import urllib.error
import urllib.request
import json

try:
    import girl_voice
except Exception:
    girl_voice = None
import shelf   # her memory shelf: /api/books (your files in memory_books/)

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
HER_EARS = "http://127.0.0.1:3902"      # HER_EARS_V1: her_ears.py (Whisper large-v3-turbo on the GPU)
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "voice_cache")   # every line her voice made once is kept here: the same line plays at once next time


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if self.path.startswith("/v1/"):
            sys.stderr.write("voice: " + (fmt % args) + "\n")

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # always load the newest Girl_Room.html
        super().end_headers()

    def _voice(self, method):
        body = None
        if method == "POST":
            body = self.rfile.read(int(self.headers.get("Content-Length", "0") or 0))
        piper = girl_voice is not None and girl_voice.ready()
        if piper and method == "GET" and self.path.startswith("/v1/audio/voices"):
            data = json.dumps({"data": [{"id": "AI World Girl", "name": "AI World Girl (Piper teen)"}]}).encode()
            return self._send(200, "application/json", data)
        if self.path.startswith("/v1/stt/") or self.path.startswith("/v1/audio/transcriptions"):   # HER_EARS_V1
            ears = self._her_ears(method, body)
            if ears:
                return ears
        if self.path.startswith("/v1/stt/") or self.path.startswith("/v1/audio/transcriptions"):
            return self._send(503, "text/plain", b"her ears (Whisper) are not running")
        if piper and method == "POST" and self.path.startswith("/v1/audio/speech"):
            try:
                text = json.loads(body or b"{}").get("input", "")
            except Exception:
                text = ""
            if not text.strip():
                return self._send(400, "text/plain", b"no text")
            key = os.path.join(CACHE, "piper-" + hashlib.sha1((girl_voice.VOICE + "|%s|%s|%s|" % (girl_voice.LIFT, getattr(girl_voice, "SPEED", 1), getattr(girl_voice, "NOISE", 0)) + text).encode()).hexdigest() + ".wav")
            if os.path.exists(key):
                with open(key, "rb") as f:
                    return self._send(200, "audio/wav", f.read(), "hit")
            try:
                data = girl_voice.speak(text)
            except Exception as e:
                return self._send(500, "text/plain", ("Piper failed: " + str(e)).encode())
            os.makedirs(CACHE, exist_ok=True)
            with open(key + ".part", "wb") as f:
                f.write(data)
            os.replace(key + ".part", key)
            return self._send(200, "audio/wav", data, "made")
        return self._send(503, "text/plain", b"her voice (Piper) is not ready: run_girl_room.bat sets it up")

    def _her_ears(self, method, body):
        """Her ears (Whisper large-v3-turbo). Returns None when they are not running."""
        if self.path.startswith("/v1/stt/"):
            try:
                with urllib.request.urlopen(HER_EARS + "/health", timeout=1.5) as res:
                    return self._send(200, "application/json", res.read()) or True
            except Exception:
                return None
        req = urllib.request.Request(HER_EARS + "/v1/audio/transcriptions", data=body, method="POST",
                                     headers={"Content-Type": self.headers.get("Content-Type", "application/octet-stream")})
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                return self._send(res.status, "application/json", res.read()) or True
        except urllib.error.HTTPError as e:
            if e.code == 503:          # still loading
                return None
            return self._send(e.code, "application/json", e.read()) or True
        except Exception:
            return None

    def _send(self, status, ctype, data, cache=""):
        try:
            self._send_now(status, ctype, data, cache)
        except (ConnectionAbortedError, BrokenPipeError, ConnectionResetError):
            pass   # the page stopped waiting (new line, page closed): the line is still saved in voice_cache/

    def _send_now(self, status, ctype, data, cache):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if cache:
            self.send_header("X-Voice-Cache", cache)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/v1/"):
            return self._voice("GET")
        if shelf.handle_get(self):
            return
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/v1/"):
            return self._voice("POST")
        if shelf.handle_post(self):
            return
        self.send_error(404)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    if girl_voice is not None and girl_voice.ready():
        print("AI World page: http://localhost:%d/Girl_Room.html   (her voice: Piper teen girl, on this laptop)" % PORT)
        threading.Thread(target=lambda: girl_voice.speak("Hi."), daemon=True).start()   # load the voice now, so the first line is quick
    else:
        print("AI World page: http://localhost:%d/Girl_Room.html   (her voice is not set up: the browser voice is used)" % PORT)
    Server(("", PORT), Handler).serve_forever()
