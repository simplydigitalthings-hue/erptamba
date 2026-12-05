"""Isolated Node.js server lifecycle manager for E2E tests."""

from __future__ import annotations

import collections
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Deque

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from config import (  # noqa: E402
    DB_HOST,
    DB_PORT,
    E2E_BASE_URL,
    E2E_DATABASE_URL,
    E2E_PORT,
    E2E_REUSE_SERVER,
    SMART_ERP_DIR,
)
from db_preflight import PreflightError, check_pg_tcp  # noqa: E402


class ServerStartupError(RuntimeError):
    """Raised when the isolated Node server fails to boot or become healthy."""


def probe_login_years(base_url: str = E2E_BASE_URL, timeout: float = 2.0) -> dict | None:
    """Return parsed JSON from GET /api/login/years if healthy, else None."""
    url = f"{base_url.rstrip('/')}/api/login/years"
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            payload = json.loads(resp.read().decode("utf-8"))
            if isinstance(payload, dict) and isinstance(payload.get("years"), list) and payload["years"]:
                return payload
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return None
    return None


class ServerHarness:
    """Context manager that runs `ERP_MODE=standalone PORT=3199 node server.js` cleanly."""

    def __init__(
        self,
        port: int = E2E_PORT,
        base_url: str = E2E_BASE_URL,
        database_url: str = E2E_DATABASE_URL,
        reuse_existing: bool = E2E_REUSE_SERVER,
        startup_timeout: float = 35.0,
    ) -> None:
        self.port = port
        self.base_url = base_url.rstrip("/")
        self.database_url = database_url
        self.reuse_existing = reuse_existing
        self.startup_timeout = startup_timeout
        self.proc: subprocess.Popen[str] | None = None
        self._log_lines: Deque[str] = collections.deque(maxlen=400)
        self._reader_thread: threading.Thread | None = None
        self._owns_process = False

    def _pump_logs(self) -> None:
        if not self.proc or not self.proc.stdout:
            return
        try:
            for line in self.proc.stdout:
                self._log_lines.append(line.rstrip("\r\n"))
        except Exception:
            pass

    def recent_logs(self, limit: int = 40) -> str:
        return "\n".join(list(self._log_lines)[-limit:])

    def start(self) -> "ServerHarness":
        check_pg_tcp(DB_HOST, DB_PORT, timeout=1.5)

        if self.reuse_existing and probe_login_years(self.base_url):
            self._owns_process = False
            return self

        if probe_login_years(self.base_url):
            raise ServerStartupError(
                f"Port {self.port} ({self.base_url}) is already serving /api/login/years. "
                "Stop the existing server or set E2E_PORT / E2E_REUSE_SERVER=1."
            )

        env = os.environ.copy()
        env["ERP_MODE"] = "standalone"
        env["PORT"] = str(self.port)
        env["DATABASE_URL"] = self.database_url
        env["EXTERNAL_DATABASE_URL"] = self.database_url

        self.proc = subprocess.Popen(
            ["node", "server.js"],
            cwd=str(SMART_ERP_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        self._owns_process = True
        self._reader_thread = threading.Thread(target=self._pump_logs, daemon=True)
        self._reader_thread.start()

        deadline = time.monotonic() + self.startup_timeout
        while time.monotonic() < deadline:
            if self.proc.poll() is not None:
                raise ServerStartupError(
                    f"Node server exited early with code {self.proc.returncode}.\n"
                    f"Recent output:\n{self.recent_logs()}"
                )
            if probe_login_years(self.base_url, timeout=1.5):
                return self
            time.sleep(0.25)

        self.stop()
        raise ServerStartupError(
            f"Timed out after {self.startup_timeout}s waiting for {self.base_url}/api/login/years.\n"
            f"Recent output:\n{self.recent_logs()}"
        )

    def stop(self) -> None:
        if not self._owns_process or not self.proc:
            return
        if self.proc.poll() is None:
            try:
                self.proc.terminate()
                self.proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                if os.name == "nt":
                    subprocess.run(
                        ["taskkill", "/F", "/T", "/PID", str(self.proc.pid)],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        check=False,
                    )
                else:
                    self.proc.kill()
                try:
                    self.proc.wait(timeout=3.0)
                except Exception:
                    pass
        self._owns_process = False

    def __enter__(self) -> "ServerHarness":
        return self.start()

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.stop()
