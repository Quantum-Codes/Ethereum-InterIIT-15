"""Wrong-PIN rate limiter with exponential backoff, kept by the backend and protected against edits.

Rules:
    - The first 4 wrong PINs cost nothing. From the 5th wrong PIN in a row, each wrong PIN locks the
      PIN for a doubling time: 30 s, 60 s, 2 min, 4 min, ... capped at 1 hour.
    - A correct PIN resets the count. The login screen and Settings -> Reset Password share it.
    - While locked, every PIN attempt is refused without being checked.

Time is the backend's, never the page's:
    - Inside a run of the app the lock is measured on the monotonic clock, which changing the
      computer's date or time does not move.
    - Across restarts the record stores the seconds of lock still to serve, not a date. A restart
      therefore cannot skip the lock, and moving the system clock forward or back changes nothing.
      (Closing the app does not shorten the wait: the remaining time is served once it runs again.)

Edits are detected:
    - The record (``pin_attempts.json`` next to the app's ``.env``) is encrypted and authenticated with
      AES-256-GCM using a random 256-bit key kept in the OS keystore. A changed byte fails the
      authentication tag.
    - The keystore holds one key per project folder (``SAYIT_PIN_ATTEMPTS_KEY_<hash of the folder>``), so
      a fresh clone or a second checkout on the same computer starts with a clean count instead of
      looking like a deleted record. (Records written before this used one shared key, which is still
      read once and then replaced.)
    - Once this folder's key exists, a missing record, a plain-text record or one that fails
      authentication counts as tampering: the PIN is locked for the full hour and the count stays at the
      backoff threshold. A record whose key is gone (the folder was moved, or the keystore entry removed)
      starts clean, with a warning: removing keystore entries is the same-user boundary below.

Limits (stated, not hidden):
    - Someone running as the same OS user can also read the keystore, so they could delete both the key
      and the record and start again. That is the same boundary as the PIN hash itself (FIX55): host
      compromise is out of scope. This makes casual edits to the file useless, not the impossible.
    - Without a usable keystore (headless systems) the record is plain JSON and only the in-process lock
      is reliable; a one-time notice is logged.
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import threading
import time
from pathlib import Path
from typing import Callable, Optional

from . import secrets_store

log = logging.getLogger(__name__)

ATTEMPTS_FILENAME = "pin_attempts.json"
ATTEMPTS_KEY_NAME = "SAYIT_PIN_ATTEMPTS_KEY"  # the shared key of older records; now a per-folder prefix


def key_name_for(record_path: Path) -> str:
    """The keystore entry for the record in this folder (a fresh clone gets its own, empty one)."""
    folder = str(Path(record_path).expanduser().resolve().parent)
    return f"{ATTEMPTS_KEY_NAME}_{hashlib.sha256(folder.encode('utf-8')).hexdigest()[:16]}"
FREE_ATTEMPTS = 4  # wrong PINs before the first lock (the 5th wrong PIN locks)
BASE_LOCK_SECONDS = 30.0
MAX_LOCK_SECONDS = 3600.0
_RECORD_VERSION = 1


def lock_seconds_for(failures: int) -> float:
    """Lock length after the ``failures``-th wrong PIN in a row (0 while still free)."""
    if failures <= FREE_ATTEMPTS:
        return 0.0
    exponent = failures - FREE_ATTEMPTS - 1
    if exponent >= 32:  # far past the cap; avoid a huge power
        return MAX_LOCK_SECONDS
    return min(MAX_LOCK_SECONDS, BASE_LOCK_SECONDS * (2**exponent))


class PinAttemptLimiter:
    """Counts wrong PINs, applies exponential backoff, and keeps the state in a protected record."""

    def __init__(
        self,
        record_path: Optional[Path],
        *,
        clock: Optional[Callable[[], float]] = None,
        key_name: Optional[str] = None,
    ) -> None:
        self._path = record_path
        # Looked up on each call (not bound at import), so the monotonic clock in use is always current.
        self._clock: Callable[[], float] = clock if clock is not None else (lambda: time.monotonic())
        self._key_name = key_name or (key_name_for(record_path) if record_path is not None else ATTEMPTS_KEY_NAME)
        self._lock = threading.Lock()
        self._failures = 0
        self._locked_until = 0.0  # on self._clock
        self._timer: Optional[threading.Timer] = None
        self.tampered = False
        self._load()

    # ------------------------------------------------------------------ public API

    @property
    def failures(self) -> int:
        return self._failures

    def wait_seconds(self) -> int:
        """Whole seconds left on the lock (0 when a PIN may be tried)."""
        with self._lock:
            left = self._locked_until - self._clock()
            return max(1, math.ceil(left)) if left > 0 else 0

    def record_failure(self) -> int:
        """Count a wrong PIN; return the new lock in whole seconds (0 if none yet)."""
        with self._lock:
            self._failures += 1
            seconds = lock_seconds_for(self._failures)
            if seconds > 0:
                self._locked_until = self._clock() + seconds
                log.warning("Pincode locked for %ds after %d wrong attempts", int(seconds), self._failures)
            self._save_locked()
            self._schedule_expiry_save(seconds)
            return int(seconds)

    def record_success(self) -> None:
        with self._lock:
            self._failures = 0
            self._locked_until = 0.0
            self.tampered = False
            self._save_locked()

    # ------------------------------------------------------------------ storage

    def _remaining(self) -> float:
        return max(0.0, self._locked_until - self._clock())

    def _keystore_key(self) -> Optional[bytes]:
        if not secrets_store.available():
            return None
        return secrets_store.get_file_key(self._key_name)

    def _legacy_key(self) -> Optional[bytes]:
        """The shared key older records were written with (read once, then the record is rewritten)."""
        if not secrets_store.available() or self._key_name == ATTEMPTS_KEY_NAME:
            return None
        return secrets_store.get_file_key(ATTEMPTS_KEY_NAME)

    def _load(self) -> None:
        if self._path is None:
            return
        key = self._keystore_key()
        try:
            raw = self._path.read_bytes()
        except FileNotFoundError:
            if key is not None:
                # The record was written before (its key exists) and is now gone.
                self._apply_tamper("removed")
            return
        except OSError:
            log.warning("PIN attempt record could not be read")
            if key is not None:
                self._apply_tamper("unreadable")
            return
        migrated = False
        try:
            if key is None and secrets_store.is_encrypted_bytes(raw):
                legacy = self._legacy_key()
                if legacy is None:
                    # Encrypted under a key this folder does not have (moved folder, or keystore entry
                    # removed): nothing to check it against, so start clean.
                    log.warning("PIN attempt record has no key for this folder: starting a new count")
                    return
                key, migrated = legacy, True
            if key is not None:
                if not secrets_store.is_encrypted_bytes(raw):
                    raise ValueError("plain record where an encrypted one is required")
                data = json.loads(secrets_store.decrypt_bytes(raw, key).decode("utf-8"))
            else:
                data = json.loads(raw.decode("utf-8"))
            failures, remaining = self._parse(data)
        except (ValueError, KeyError, TypeError, UnicodeDecodeError, json.JSONDecodeError):
            self._apply_tamper("changed")
            return
        self._failures = failures
        if remaining > 0:
            self._locked_until = self._clock() + remaining
            self._schedule_expiry_save(remaining)
        if migrated:
            self._save_locked()  # rewrite under this folder's own key

    @staticmethod
    def _parse(data: object) -> tuple[int, float]:
        if not isinstance(data, dict) or data.get("v") != _RECORD_VERSION:
            raise ValueError("bad record")
        failures = data.get("failures")
        remaining = data.get("remaining")
        if isinstance(failures, bool) or not isinstance(failures, int) or not 0 <= failures <= 1_000_000:
            raise ValueError("bad failures")
        if isinstance(remaining, bool) or not isinstance(remaining, (int, float)):
            raise ValueError("bad remaining")
        if not math.isfinite(remaining) or not 0 <= remaining <= MAX_LOCK_SECONDS:
            raise ValueError("bad remaining")
        return failures, float(remaining)

    def _apply_tamper(self, how: str) -> None:
        log.warning("PIN attempt record was %s: locking the pincode for %ds", how, int(MAX_LOCK_SECONDS))
        self.tampered = True
        self._failures = max(self._failures, FREE_ATTEMPTS + 1)
        self._locked_until = self._clock() + MAX_LOCK_SECONDS
        self._save_locked()
        self._schedule_expiry_save(MAX_LOCK_SECONDS)

    def _save_locked(self) -> None:
        if self._path is None:
            return
        payload = {
            "v": _RECORD_VERSION,
            "failures": self._failures,
            # Seconds of lock still to serve, not a date: a restart or a clock change cannot skip it.
            "remaining": math.ceil(self._remaining()),
        }
        try:
            encrypted = secrets_store.write_encrypted_json(self._path, payload, key_name=self._key_name)
        except OSError:
            log.warning("PIN attempt record could not be saved")
            return
        if not encrypted:
            log.warning("No system keystore: the PIN attempt record is kept in plain text")

    def _schedule_expiry_save(self, seconds: float) -> None:
        """When a lock ends, rewrite the record so a later restart does not serve it again."""
        if self._path is None or seconds <= 0:
            return
        if self._timer is not None:
            self._timer.cancel()

        def _expire() -> None:
            with self._lock:
                if self._remaining() <= 0:
                    self._save_locked()

        self._timer = threading.Timer(seconds + 0.5, _expire)
        self._timer.daemon = True
        self._timer.start()

    def close(self) -> None:
        """Stop the expiry timer and save the time still to serve, 0 if the lock is over (app stopping)."""
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None
            if self._failures > 0 or self.tampered:
                self._save_locked()
