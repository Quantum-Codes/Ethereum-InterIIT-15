"""Settings vault: the settings, policy and address-book files, encrypted with a key from the PIN.

What it holds:
    One file, ``app_settings.vault`` next to the settings file, holding the text of the settings file,
    the policy file and every address-book file it names. While the app runs, these are served from the
    decrypted copy in memory (core/file_overlay.py) and every save on the page re-encrypts the vault.
    The plain JSON files are only the first-run template: once the vault exists, editing them changes
    nothing, and the vault itself cannot be edited without the PIN.

Key:
    key = HMAC-SHA256(device_key, PBKDF2-SHA256(PIN, salt, 200,000 rounds))
    - The PIN part means the vault opens only with the PIN.
    - device_key is a random 256-bit key in the OS keystore (``SAYIT_SETTINGS_VAULT_KEY``). A 6-digit
      PIN alone has only a million values, so a copied vault could be tried offline; with the device key
      the copy is useless off this computer. Without a usable keystore (headless) the PIN part is used
      alone, and a notice is logged.
    - AES-256-GCM encrypts and authenticates the contents; the header (version, salt, whether the
      device key is used) is authenticated too, so changing any byte makes the vault refuse to open.

Changing the PIN (Settings -> Reset Password) re-encrypts the vault: the old PIN must open it first,
then it is written again under a new salt and the new PIN. There is no way around the PIN: if it is
forgotten, the vault cannot be opened (delete it to start again from the template).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import secrets
import threading
from pathlib import Path
from typing import Optional

from Crypto.Cipher import AES

from . import secrets_store
from ..core import ModuleError

log = logging.getLogger(__name__)

MOD = "app.settings_vault"
VAULT_SUFFIX = ".vault"
DEVICE_KEY_NAME = "SAYIT_SETTINGS_VAULT_KEY"
PBKDF2_ROUNDS = 200_000
_MAGIC = b"KIBO-SETTINGS-VAULT\n"
_VERSION = 1
_NONCE_LEN = 12
_TAG_LEN = 16


def vault_path_for(settings_path: str | Path) -> Path:
    return Path(settings_path).with_suffix(VAULT_SUFFIX)


def _err(code: str, message: str) -> ModuleError:
    return ModuleError(MOD, code, message)


def _norm(path: str | Path) -> Path:
    return Path(path).expanduser().resolve()


def _derive_key(pin: str, salt: bytes, device_key: Optional[bytes]) -> bytes:
    stretched = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, PBKDF2_ROUNDS, dklen=32)
    if device_key is None:
        return stretched
    return hmac.new(device_key, stretched, hashlib.sha256).digest()


def _device_key(*, create: bool) -> Optional[bytes]:
    if not secrets_store.available():
        return None
    if create:
        return secrets_store.get_or_create_file_key(DEVICE_KEY_NAME)
    return secrets_store.get_file_key(DEVICE_KEY_NAME)


def collect_settings_files(settings_path: str | Path) -> dict[Path, str]:
    """The settings file plus the policy and address-book files it names (missing books start empty)."""
    sp = _norm(settings_path)
    text = sp.read_text(encoding="utf-8")
    data = json.loads(text)
    if not isinstance(data, dict):
        raise _err("bad_settings", "the settings file must contain a JSON object")
    files: dict[Path, str] = {sp: text}

    def _rel(raw: object) -> Optional[Path]:
        if not isinstance(raw, str) or not raw.strip():
            return None
        p = Path(raw.strip()).expanduser()
        return _norm(p if p.is_absolute() else sp.parent / p)

    for key in ("policy", "address_book"):
        p = _rel(data.get(key))
        if p is not None and p.is_file():
            files[p] = p.read_text(encoding="utf-8")
    books = data.get("address_books")
    if isinstance(books, dict):
        for raw in books.values():
            p = _rel(raw)
            if p is not None:
                files[p] = p.read_text(encoding="utf-8") if p.is_file() else "{}\n"
    return files


class SettingsVault:
    """The decrypted settings files of one vault, and the means to save them encrypted again."""

    def __init__(self, path: Path, files: dict[Path, str], key: bytes, salt: bytes, uses_device_key: bool):
        self.path = path
        self._files = {_norm(p): t for p, t in files.items()}
        self._key = key
        self._salt = salt
        self._uses_device_key = uses_device_key
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ file provider (core.file_overlay)

    def holds(self, path: Path) -> bool:
        return _norm(path) in self._files

    def read(self, path: Path) -> str:
        with self._lock:
            return self._files[_norm(path)]

    def write(self, path: Path, text: str) -> None:
        with self._lock:
            self._files[_norm(path)] = text
            self._save_locked()

    # ------------------------------------------------------------------ create / open / re-key

    @classmethod
    def create(cls, path: Path, pin: str, files: dict[Path, str]) -> "SettingsVault":
        device_key = _device_key(create=True)
        if device_key is None:
            log.warning("No system keystore: the settings vault is protected by the PIN alone")
        salt = secrets.token_bytes(16)
        vault = cls(path, files, _derive_key(pin, salt, device_key), salt, device_key is not None)
        with vault._lock:
            vault._save_locked()
        log.info("Settings vault created at %s (%d files)", path, len(vault._files))
        return vault

    @classmethod
    def open(cls, path: Path, pin: str) -> "SettingsVault":
        try:
            raw = path.read_bytes()
        except OSError as exc:
            raise _err("vault_unreadable", f"the settings vault could not be read: {exc}") from None
        header, nonce, tag, ciphertext = cls._split(raw)
        try:
            meta = json.loads(header.decode("utf-8"))
            if meta.get("v") != _VERSION:
                raise ValueError("version")
            salt = bytes.fromhex(meta["salt"])
            uses_device_key = bool(meta["device_key"])
        except (ValueError, KeyError, TypeError, UnicodeDecodeError, json.JSONDecodeError):
            raise _err("vault_damaged", "the settings vault header is damaged") from None
        device_key = _device_key(create=False) if uses_device_key else None
        if uses_device_key and device_key is None:
            raise _err(
                "vault_key_missing",
                "the settings vault needs its key from the system keystore, and the keystore no longer has it",
            )
        key = _derive_key(pin, salt, device_key)
        cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
        cipher.update(_MAGIC + header)
        try:
            plaintext = cipher.decrypt_and_verify(ciphertext, tag)
        except ValueError:
            raise _err(
                "vault_locked",
                "the settings vault did not open with this PIN (wrong PIN, or the vault was changed)",
            ) from None
        try:
            payload = json.loads(plaintext.decode("utf-8"))
            files = {Path(p): t for p, t in payload["files"].items()}
            if not all(isinstance(t, str) for t in files.values()):
                raise ValueError("text")
        except (ValueError, KeyError, TypeError, AttributeError, UnicodeDecodeError, json.JSONDecodeError):
            raise _err("vault_damaged", "the settings vault contents are damaged") from None
        return cls(path, files, key, salt, uses_device_key)

    def rekey(self, old_pin: str, new_pin: str) -> None:
        """Re-encrypt under ``new_pin``; the old PIN must open the vault on disk first."""
        SettingsVault.open(self.path, old_pin)  # proves the old PIN against the vault on disk
        with self._lock:
            # The in-memory files are the newest (every save already went to disk with the old key).
            device_key = _device_key(create=True)
            salt = secrets.token_bytes(16)
            key = _derive_key(new_pin, salt, device_key)
            # Write first, switch after: if the write fails (OSError), memory and disk both keep the
            # old PIN, so later saves cannot leave a vault the stored PIN no longer opens.
            self._write(key, salt, device_key is not None)
            self._key, self._salt, self._uses_device_key = key, salt, device_key is not None
        log.info("Settings vault re-encrypted with the new PIN")

    # ------------------------------------------------------------------ storage

    @staticmethod
    def _split(raw: bytes) -> tuple[bytes, bytes, bytes, bytes]:
        if not raw.startswith(_MAGIC):
            raise _err("vault_damaged", "this is not a settings vault file")
        rest = raw[len(_MAGIC) :]
        nl = rest.find(b"\n")
        if nl <= 0 or len(rest) < nl + 1 + _NONCE_LEN + _TAG_LEN:
            raise _err("vault_damaged", "the settings vault file is truncated")
        header = rest[:nl]
        body = rest[nl + 1 :]
        return header, body[:_NONCE_LEN], body[_NONCE_LEN : _NONCE_LEN + _TAG_LEN], body[_NONCE_LEN + _TAG_LEN :]

    def _save_locked(self) -> None:
        self._write(self._key, self._salt, self._uses_device_key)

    def _write(self, key: bytes, salt: bytes, uses_device_key: bool) -> None:
        header = json.dumps(
            {"v": _VERSION, "salt": salt.hex(), "device_key": uses_device_key},
            separators=(",", ":"),
        ).encode("utf-8")
        payload = json.dumps({"files": {str(p): t for p, t in self._files.items()}}).encode("utf-8")
        nonce = secrets.token_bytes(_NONCE_LEN)
        cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
        cipher.update(_MAGIC + header)
        ciphertext, tag = cipher.encrypt_and_digest(payload)
        secrets_store._atomic_write_bytes(self.path, _MAGIC + header + b"\n" + nonce + tag + ciphertext)
