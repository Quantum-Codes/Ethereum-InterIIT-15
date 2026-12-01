# DOC01 Report: README Fresh-User Setup

## What was added or replaced in `README.md`

- **Added `## Getting started` at the top of `README.md`** with five numbered sections for Windows, macOS, and Linux:
  1. **Prerequisites**: Python 3.13 (from `.venv/pyvenv.cfg`), Node.js and npm (for `web/` and the default WebAssembly Helios client `@a16z/helios`), MetaMask (or another EIP-6963 browser wallet), optional Foundry `anvil` for local test-chain runs, optional Tor (`socks5h://127.0.0.1:9050` / `9150`), and optional local OpenAI-compatible model server (`http://127.0.0.1:8080/v1`).
  2. **Install**: Creating `.venv`, installing `requirements.txt`, running `npm --prefix web ci`, mentioning `uv` as an alternative (already documented in `README.md`), and running `pytest`.
  3. **API keys and secrets**: OS keystore storage (`access-layer` service via `keyring==25.6.0` in Windows Credential Manager, macOS Keychain, Linux Secret Service / KWallet), pasting keys in Settings on the page or using `.env` / shell variables for first start, start-up migration from `.env` into the keystore (commenting out migrated lines), shell variable precedence, headless Linux fallback notice (`"No system keystore found; your keys are kept in files on this computer."`), macOS Keychain prompt, and never committing `.env` (listed in `.gitignore`).
  4. **Start the app and connect your wallet**: Exact commands for Windows PowerShell and macOS/Linux bash/zsh (`anvil`, `npm --prefix web run dev`, and `python -m access_layer.app --settings examples/app_settings.json` with `PYTHONPATH=src`), opening `http://127.0.0.1:5173`, setting the 6-digit PIN on first start, and connecting MetaMask.
  5. **Try a first request & troubleshooting**: Example test-network requests (`"What is my ETH balance?"`, `"Send 0.01 ETH to Alice"`, or **Preview only** mode), checking the page error card and **"What left this computer"** panel, checking terminal `ERROR [module] code: message` output, `PYTHONPATH=src` reminder, and clearing MetaMask activity data after an Anvil restart.
- **Merged and replaced `## Run` with `## Run notes` at the bottom of `README.md`**: Removed duplicate install/startup command blocks while preserving the operational notes (session PIN locking, `--connect-timeout` deprecation, `--settings` default, network switching, Anvil nonce clearing, model/cloud notes updated to match `examples/app_settings.json`, and `policy.json` permit deadline notes).

## Items that could not be confirmed from the code

- **Minimum Node.js / npm version**: `web/package.json` does not declare an `engines` field, so no specific Node.js version number was asserted in `README.md`.
- **Minimum Python version**: No `pyproject.toml` or `setup.py` exists in the repository; Python 3.13 was observed in `.venv/pyvenv.cfg` (`version_info = 3.13`), not a formal lower-bound check in code.
- **Exact `llama-server` / Foundry `anvil` versions**: Neither is pinned in repository config files.
- **Live execution**: Per DOC01 rules, no install, test, or app run commands were executed.
