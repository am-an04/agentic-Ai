"""Start a single-user development workspace with the key confined to the AI process."""
import getpass
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import webbrowser

ROOT = Path(__file__).resolve().parents[1]


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except OSError:
        return False


def main():
    if not listening(27017) and not os.environ.get("MONGODB_URI"):
        raise SystemExit("Start MongoDB on port 27017 in Windows Services, then run this launcher again.")
    for port in (3000, 5000, 8000):
        if listening(port):
            raise SystemExit(f"Port {port} is busy. Close the previous server before restarting.")
    base = os.environ.copy()
    key = base.pop("GEMINI_API_KEY", "").strip()
    base.pop("GOOGLE_API_KEY", None)
    if not key:
        key = getpass.getpass("Paste Gemini API key (hidden, press Enter): ").strip()
    if not key:
        raise SystemExit("A Gemini key is required for this launcher.")
    ai = dict(base, GEMINI_API_KEY=key, LLM_PROVIDER="gemini",
              LLM_MODEL=base.get("DATAPILOT_GEMINI_MODEL","gemini-helium"),
              USE_CHROMA="0", EMBEDDING_MODEL="", LLM_TIMEOUT="90")
    processes = []
    try:
        for folder, command, env, port in [
            ("ai-service", [sys.executable,"-m","uvicorn","main:app","--host","127.0.0.1","--port","8000"], ai, 8000),
            ("backend", ["node","dist/server.js"], base, 5000),
            ("frontend", ["node","node_modules/vite/bin/vite.js","--strictPort"], base, 3000)
        ]:
            proc = subprocess.Popen(command, cwd=ROOT/folder, env=env)
            processes.append(proc)
            until = time.monotonic()+90
            while not listening(port):
                if proc.poll() is not None or time.monotonic()>until:
                    raise SystemExit(f"{folder} startup failed. Check the log above.")
                time.sleep(.5)
        print("Open http://127.0.0.1:3000 · Ctrl+C to stop DataPilot.")
        webbrowser.open("http://127.0.0.1:3000")
        while all(p.poll() is None for p in processes):
            time.sleep(1)
        raise SystemExit("A service stopped. Check the log above.")
    except KeyboardInterrupt:
        pass
    finally:
        for p in reversed(processes):
            if p.poll() is None:
                p.terminate()


if __name__ == "__main__":
    main()
