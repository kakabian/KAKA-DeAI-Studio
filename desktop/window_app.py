from __future__ import annotations

import argparse
import html
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path
from typing import Any

import webview
from webview.menu import Menu, MenuAction, MenuSeparator


CREATE_NO_WINDOW = 0x08000000
HOST = "127.0.0.1"

CONFIG: dict[str, Any] = {}
ROOT = Path.cwd()
LOGS = ROOT / "logs"
SERVICES: list[tuple[subprocess.Popen[bytes], str]] = []
WINDOW: webview.Window | None = None

SPLASH = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{height:100%;margin:0;background:#0e1014;color:#e6e8ee;
font-family:"Microsoft YaHei UI","Segoe UI",sans-serif;display:flex;
align-items:center;justify-content:center}.box{text-align:center}
.title{font-size:22px;letter-spacing:2px;margin-bottom:14px}
.status{font-size:13px;color:#8b93a7}
.bar{width:220px;height:3px;background:#1e2230;border-radius:3px;
margin:22px auto 0;overflow:hidden}.bar i{display:block;width:40%;height:100%;
background:#22c55e;border-radius:3px;animation:go 1.1s ease-in-out infinite}
@keyframes go{0%{transform:translateX(-100%)}100%{transform:translateX(320%)}}
</style></head><body><div class="box"><div class="title">{title}</div>
<div class="status">正在启动本地服务...</div>
<div class="bar"><i></i></div></div></body></html>"""


def _resolve(value: str | None, default: Path | None = None) -> Path:
    if not value:
        return default or ROOT
    path = Path(os.path.expandvars(value))
    return path if path.is_absolute() else (ROOT / path)


def _port_open(port: int, timeout: float = 0.35) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        return sock.connect_ex((HOST, port)) == 0


def _wait_ready(seconds: float = 120.0) -> bool:
    health_url = CONFIG.get("health_url") or CONFIG["url"]
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=1.5) as response:
                if response.status < 500:
                    return True
        except Exception:
            pass
        time.sleep(0.4)
    return False


def _start_services() -> None:
    LOGS.mkdir(parents=True, exist_ok=True)
    for service in CONFIG.get("services", []):
        port = int(service["port"])
        if _port_open(port):
            continue

        cwd = _resolve(service.get("cwd"))
        command = [os.path.expandvars(str(part)) for part in service["command"]]
        env = os.environ.copy()
        env.update({str(key): os.path.expandvars(str(value)) for key, value in service.get("env", {}).items()})
        log_path = LOGS / f"{service.get('name', port)}.log"
        log_file = open(log_path, "ab", buffering=0)
        try:
            process = subprocess.Popen(
                command,
                cwd=str(cwd),
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                creationflags=CREATE_NO_WINDOW,
            )
        finally:
            log_file.close()
        SERVICES.append((process, str(service.get("name", port))))


def _stop_services() -> None:
    for process, _ in reversed(SERVICES):
        try:
            if process.poll() is None:
                process.terminate()
        except Exception:
            pass
    for process, _ in reversed(SERVICES):
        try:
            process.wait(timeout=6)
        except Exception:
            try:
                process.kill()
            except Exception:
                pass
    SERVICES.clear()


def _open_browser(_=None) -> None:
    webbrowser.open(CONFIG["url"])


def _open_root(_=None) -> None:
    os.startfile(str(ROOT))


def _open_data(_=None) -> None:
    target = _resolve(CONFIG.get("data_dir"), ROOT)
    os.startfile(str(target if target.exists() else ROOT))


def _restart(_=None) -> None:
    _stop_services()
    _start_services()
    if _wait_ready() and WINDOW:
        WINDOW.load_url(CONFIG["url"])


def _quit(_=None) -> None:
    if WINDOW:
        WINDOW.destroy()


def _boot() -> None:
    if not WINDOW:
        return
    if _wait_ready():
        WINDOW.load_url(CONFIG["url"])
        return
    title = html.escape(CONFIG.get("title", "Infinite Canvas"))
    WINDOW.load_html(
        "<html><body style='background:#0e1014;color:#e6e8ee;"
        "font-family:Microsoft YaHei UI;display:flex;align-items:center;"
        "justify-content:center;height:100vh;margin:0'>"
        f"<div style='text-align:center'><div style='font-size:20px'>{title} 启动失败</div>"
        f"<div style='font-size:13px;color:#8b93a7;margin-top:12px'>"
        f"请查看日志目录：{html.escape(str(LOGS))}</div></div></body></html>"
    )


def _load_config() -> None:
    global CONFIG, ROOT, LOGS

    parser = argparse.ArgumentParser()
    parser.add_argument("--config")
    args, _ = parser.parse_known_args()
    base = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
    config_path = Path(args.config).resolve() if args.config else base / "window.json"
    CONFIG = json.loads(config_path.read_text(encoding="utf-8"))
    ROOT = _resolve(CONFIG.get("root"))
    LOGS = _resolve(CONFIG.get("logs_dir"), ROOT / "logs")


def main() -> None:
    global WINDOW

    _load_config()
    LOGS.mkdir(parents=True, exist_ok=True)
    _start_services()

    title = str(CONFIG.get("title", "Infinite Canvas"))
    menu = Menu(
        "功能",
        [
            MenuAction("在浏览器中打开", _open_browser),
            MenuAction("打开应用目录", _open_root),
            MenuAction("打开数据目录", _open_data),
            MenuSeparator(),
            MenuAction("重启服务", _restart),
            MenuSeparator(),
            MenuAction("退出", _quit),
        ],
    )

    WINDOW = webview.create_window(
        title,
        html=SPLASH.replace("{title}", html.escape(title)),
        width=int(CONFIG.get("width", 1560)),
        height=int(CONFIG.get("height", 980)),
        min_size=(
            int(CONFIG.get("min_width", 1080)),
            int(CONFIG.get("min_height", 680)),
        ),
        background_color="#0e1014",
        text_select=True,
    )
    storage_path = _resolve(CONFIG.get("storage_dir"), ROOT / "data" / "webview")
    icon_path = _resolve(CONFIG.get("icon"), ROOT / "assets" / "canvas.ico")
    try:
        webview.start(
            _boot,
            gui="edgechromium",
            menu=[menu],
            private_mode=False,
            storage_path=str(storage_path),
            icon=str(icon_path) if icon_path.is_file() else None,
        )
    finally:
        _stop_services()


if __name__ == "__main__":
    main()
