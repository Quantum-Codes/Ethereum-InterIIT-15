"""python -m access_layer.app --settings examples/app_settings.json : run the browser-driven app loop."""
from __future__ import annotations

import argparse
import logging
import sys

from ..bridge import BridgeServer, BridgeSession
from ..core import HttpRpcClient, ModuleError
from .session import AppSession, load_settings


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="access_layer.app",
        description="Run the browser-driven access layer app loop.",
    )
    parser.add_argument("--settings", required=True, help="Path to app_settings.json")
    parser.add_argument(
        "--connect-timeout",
        type=float,
        default=300.0,
        help="Seconds to wait for initial wallet hello (default: 300)",
    )
    parser.add_argument(
        "--request-timeout",
        type=float,
        default=300.0,
        help="Seconds to wait for each page question or signing request (default: 300)",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = _build_parser()
    args = parser.parse_args(argv)
    secret: str | None = None
    session: AppSession | None = None
    try:
        settings = load_settings(args.settings)
        secret = settings.api_key
        from ..front import make_llm, plan, tag_request

        llm = make_llm(settings.llm.base_url, settings.llm.model, settings.api_key)
        rpc = HttpRpcClient(settings.rpc)
        bridge = BridgeSession(BridgeServer(), timeout=args.request_timeout)
        session = AppSession(
            bridge=bridge,
            tagger=tag_request,
            planner=plan,
            llm=llm,
            rpc=rpc,
            address_book=settings.address_book,
            policy=settings.policy,
            connect_timeout=args.connect_timeout,
            secret_values=(secret,) if secret else (),
        )
        session.start()
        session.run_forever()
        return 0
    except KeyboardInterrupt:
        print("Interrupted.", file=sys.stderr)
        return 0
    except ModuleError as exc:
        msg = exc.message.replace(secret, "[REDACTED]") if secret else exc.message
        print(f"ERROR [{exc.module}] {exc.code}: {msg}", file=sys.stderr)
        return 1
    finally:
        if session is not None:
            session.stop()


if __name__ == "__main__":
    raise SystemExit(main())
