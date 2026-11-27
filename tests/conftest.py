"""Shared test settings.

Receipt polling (NEW-06) waits up to 60 s on a real RPC. Tests that do not set
``receipt_poll_timeout_s`` / ``receipt_poll_interval_s`` in the tool config get a short
window here instead, so production code needs no test-only branch.
"""
import pytest


@pytest.fixture(autouse=True)
def _short_receipt_polling(monkeypatch):
    from access_layer.dag import executor

    monkeypatch.setattr(executor, "RECEIPT_POLL_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(executor, "RECEIPT_POLL_INTERVAL_SECONDS", 0.01)
