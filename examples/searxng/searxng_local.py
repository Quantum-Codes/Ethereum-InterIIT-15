"""Install and run a local SearXNG for the app's free "SearXNG (local)" web search option.

No Docker, git or WSL needed: only Python 3.11+ (the same Python you use for the app).

    python examples/searxng/searxng_local.py install    # once: download SearXNG and its packages
    python examples/searxng/searxng_local.py run        # each time: serve http://127.0.0.1:8888

`install` downloads one pinned SearXNG commit from GitHub as a zip, unpacks it into a folder of
its own (default below, or --dir), and installs its packages into a separate virtual environment
there, so they never mix with the app's own packages. `run` starts it with
examples/searxng/settings.yml: listening on 127.0.0.1 only, JSON output on, no Valkey server.

Privacy: SearXNG forwards the (already masked) search words to the public search engines it
queries (DuckDuckGo, Brave, Google's custom search, Wikipedia, ...), without cookies or an account.
By default it sends them through Tor (127.0.0.1:9050; --tor-socks for another port) and refuses to
start when Tor is not running. With --no-tor they go from this computer's own IP address.
`install` itself downloads from GitHub and PyPI directly, not through Tor.
"""
from __future__ import annotations

import argparse
import io
import os
import secrets
import shutil
import socket
import subprocess
import sys
import types
import urllib.request
import zipfile
from pathlib import Path

# SearXNG has no releases; this is master as of 15 Nov 2026 ("ddg engines: use firefox impersonation").
SEARXNG_COMMIT = "2d500cb6b8e98b5f57fb446786e91f8de03be89f"
ZIP_URL = f"https://codeload.github.com/searxng/searxng/zip/{SEARXNG_COMMIT}"
SETTINGS = Path(__file__).resolve().with_name("settings.yml")
URL = "http://127.0.0.1:8888"
DEFAULT_TOR_SOCKS = "127.0.0.1:9050"
SOCKS5_GREETING = bytes([5, 1, 0])  # version 5, one auth method, "no auth" (as the app's own Tor check)
# Characters a Windows file name cannot hold. SearXNG's Linux server templates (utils/templates)
# use them; SearXNG itself never reads those files.
_BAD_WIN_CHARS = set(':*?"<>|')


def default_dir() -> Path:
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return base / "access-layer" / "searxng"


def venv_python(target: Path) -> Path:
    return target / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def _safe_member(src: Path, rel: str) -> Path:
    """Where a zip member goes inside src; refuses any path that could land outside it."""
    if "\\" in rel or rel.startswith("/") or ".." in rel.split("/"):
        raise SystemExit(f"refusing unsafe path in the zip: {rel}")
    dest = src / rel
    if not dest.resolve().is_relative_to(src.resolve()):
        raise SystemExit(f"refusing unsafe path in the zip: {rel}")
    return dest


def install(target: Path) -> None:
    src = target / "src"
    marker = target / "COMMIT"
    if marker.exists() and marker.read_text().strip() == SEARXNG_COMMIT and src.is_dir():
        print(f"SearXNG {SEARXNG_COMMIT[:9]} is already unpacked in {src}")
    else:
        print(f"Downloading SearXNG {SEARXNG_COMMIT[:9]} ...")
        with urllib.request.urlopen(ZIP_URL, timeout=120) as resp:
            data = resp.read()
        if src.exists():
            shutil.rmtree(src)
        src.mkdir(parents=True)
        skipped = 0
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for info in zf.infolist():
                parts = info.filename.split("/", 1)  # drop the "searxng-<commit>/" top folder
                if len(parts) < 2 or not parts[1]:
                    continue
                rel = parts[1]
                if os.name == "nt" and any(c in _BAD_WIN_CHARS for c in rel):
                    skipped += 1
                    continue
                dest = _safe_member(src, rel)
                if info.is_dir():
                    dest.mkdir(parents=True, exist_ok=True)
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(zf.read(info))
        marker.write_text(SEARXNG_COMMIT + "\n")
        print(f"Unpacked into {src}" + (f" (skipped {skipped} Linux-only server templates)" if skipped else ""))

    py = venv_python(target)
    if not py.exists():
        print("Creating SearXNG's own virtual environment ...")
        subprocess.run([sys.executable, "-m", "venv", str(target / ".venv")], check=True)
    print("Installing SearXNG's packages (a minute or two the first time) ...")
    subprocess.run([str(py), "-m", "pip", "install", "-q", "--upgrade", "pip"], check=True)
    subprocess.run([str(py), "-m", "pip", "install", "-q", "-r", str(src / "requirements.txt")], check=True)
    print(f"Done. Start it with:  python {Path(__file__).as_posix()} run")


def settings_text(use_tor: bool, tor_socks: str = DEFAULT_TOR_SOCKS) -> str:
    """settings.yml for this start: Tor at tor_socks, or without the Tor block (--no-tor)."""
    text = SETTINGS.read_text(encoding="utf-8")
    if use_tor:
        return text.replace(f"socks5h://{DEFAULT_TOR_SOCKS}", f"socks5h://{tor_socks}")
    kept: list[str] = []
    skipping = False
    for line in text.splitlines():
        if line.startswith("# --- tor begin ---"):
            skipping = True
        elif line.startswith("# --- tor end ---"):
            skipping = False
        elif not skipping:
            kept.append(line)
    return "\n".join(kept) + "\n"


def tor_listening(tor_socks: str) -> bool:
    host, _, port = tor_socks.rpartition(":")
    try:
        with socket.create_connection((host, int(port)), timeout=2) as sock:
            sock.sendall(SOCKS5_GREETING)
            reply = sock.recv(2)
        return len(reply) == 2 and reply[0] == 5 and reply[1] != 0xFF
    except (OSError, ValueError):
        return False


def run(target: Path, use_tor: bool = True, tor_socks: str = DEFAULT_TOR_SOCKS) -> None:
    py = venv_python(target)
    src = target / "src"
    if not py.exists() or not (src / "searx").is_dir():
        raise SystemExit(f"SearXNG is not installed in {target}. Run this script with 'install' first.")
    if use_tor and not tor_listening(tor_socks):
        raise SystemExit(
            f"Tor is not running at {tor_socks}, and SearXNG sends every search through Tor. Start Tor "
            "(or Tor Browser, then add --tor-socks 127.0.0.1:9150), or add --no-tor to let SearXNG "
            "search from your own IP address."
        )
    settings_file = target / "settings.in_use.yml"
    settings_file.write_text(settings_text(use_tor, tor_socks), encoding="utf-8")
    env = dict(os.environ)
    env["SEARXNG_SETTINGS_PATH"] = str(settings_file)
    # Signs SearXNG's own cookies; a fresh one each start is fine for a one-person local server.
    env.setdefault("SEARXNG_SECRET", secrets.token_hex(32))
    route = f"through Tor ({tor_socks})" if use_tor else "from your own IP address (--no-tor)"
    print(f"SearXNG on {URL}, searching {route}. Ctrl+C to stop.")
    print("In the app, pick 'SearXNG (local)' under Web search.")
    try:
        subprocess.run([str(py), str(Path(__file__).resolve()), "_serve"], cwd=src, env=env, check=False)
    except KeyboardInterrupt:
        pass


def _serve() -> None:
    """Runs inside SearXNG's virtual environment (started by `run`)."""
    # searx/valkeydb.py imports the Unix-only `pwd` module, used only to word an error about a
    # Valkey server; settings.yml turns Valkey off. An empty stand-in lets SearXNG start on Windows.
    if os.name == "nt" and "pwd" not in sys.modules:
        sys.modules["pwd"] = types.ModuleType("pwd")
    sys.path.insert(0, os.getcwd())
    import runpy

    runpy.run_module("searx.webapp", run_name="__main__", alter_sys=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("command", choices=["install", "run", "_serve"])
    parser.add_argument("--dir", type=Path, default=default_dir(), help=f"where SearXNG lives (default {default_dir()})")
    parser.add_argument("--no-tor", action="store_true", help="run: let SearXNG search from your own IP address")
    parser.add_argument(
        "--tor-socks", default=DEFAULT_TOR_SOCKS, help="run: Tor's SOCKS address (Tor Browser: 127.0.0.1:9150)"
    )
    args = parser.parse_args()
    if args.command == "install":
        install(args.dir)
    elif args.command == "run":
        run(args.dir, use_tor=not args.no_tor, tor_socks=args.tor_socks)
    else:
        _serve()


if __name__ == "__main__":
    main()
