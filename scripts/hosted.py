"""Run the public gateway and private analyst on one Linux host."""
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


def run():
    required = ('JWT_SECRET', 'MONGODB_URI', 'UPLOAD_DIR', 'SIGNUP_CODE')
    missing = [k for k in required if not os.getenv(k, '').strip()]
    if missing:
        raise SystemExit('Missing environment variables: ' + ', '.join(missing))
    if os.getenv('GEMINI_API_KEY') and not os.getenv('LLM_MODEL'):
        raise SystemExit('Choose an LLM_MODEL when enabling Gemini')
    uploads = Path(os.environ['UPLOAD_DIR']).resolve()
    uploads.mkdir(parents=True, exist_ok=True)
    base = dict(os.environ, UPLOAD_DIR=str(uploads), DATAPILOT_HOSTED='1')
    ai = {k: v for k, v in base.items() if k not in ('JWT_SECRET', 'MONGODB_URI', 'SIGNUP_CODE')}
    ai.update(LLM_PROVIDER='gemini', USE_CHROMA='0', OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1')
    gateway = {k: v for k, v in base.items() if k not in ('GOOGLE_API_KEY','GEMINI_API_KEY')}
    gateway['AI_SERVICE_URL'] = 'http://127.0.0.1:8000'
    children = []
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        children.append(subprocess.Popen([sys.executable, '-m', 'uvicorn', 'main:app',
            '--host', '127.0.0.1', '--port', '8000', '--workers', '1'], cwd=ROOT/'ai-service', env=ai))
        for _ in range(120):
            if children[0].poll() is not None:
                raise SystemExit('Analyst stopped during startup')
            try:
                with urlopen(gateway['AI_SERVICE_URL']+'/health', timeout=2):
                    break
            except OSError:
                time.sleep(1)
        else:
            raise SystemExit('Analyst did not become ready')
        children.append(subprocess.Popen(['node','dist/server.js'], cwd=ROOT/'backend',env=gateway))
        while all(p.poll() is None for p in children):
            time.sleep(1)
        raise SystemExit('A required process stopped')
    finally:
        for p in children:
            if p.poll() is None:
                p.terminate()
        for p in children:
            try:
                p.wait(timeout=8)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()


if __name__ == '__main__':
    run()
