# DOC01: README running instructions for a fresh user

Repository: `D:\Code\0 InterIIT Ethereum\code`. Read `AGENTS.md` first. The README is part of the submission and is
read by judges who have never seen the project.

**Edit only `README.md`.** Other agents are editing code at the same time; do not touch anything else.

## What to write

A clear "Getting started" section for someone on a fresh machine (Windows, macOS or Linux), checked against the
actual code and files, not guessed. Read first: the current `README.md`, `requirements.txt`, `web/package.json`,
`src/access_layer/app/__main__.py` (command-line options, where `.env` is looked for), `examples/app_settings*.json`,
`src/access_layer/app/secrets_store.py` (keystore), and how the page is served (bridge / web dev server or built
files). Cover, in order:
1. Prerequisites with versions the project actually uses (Python version from `.venv/pyvenv.cfg` / code, Node version
   if the page needs building, MetaMask in the browser, optional Tor, optional local model).
2. Install: create a virtual environment, `pip install -r requirements.txt` (mention `uv` as an alternative only if
   the repo already documents it), build or run the page.
3. Keys: where API keys go. Since FIX55 they are kept in the operating system's keystore (Windows Credential Manager,
   macOS Keychain, Linux Secret Service). Paste them in Settings in the page, or put them in `.env` / the shell for
   the first start (the app moves `.env` keys into the keystore on start and comments the lines out; a shell
   variable always wins). Headless Linux without a keystore: keys stay in `.env` (the app says so).
   macOS: allow the Keychain prompt. Never commit `.env`.
4. Start the app (exact command with `--settings`), open the page, connect MetaMask, set the PIN on first start.
5. A first request to try on a test network, and where to look if something fails.
Keep it short and plain (numbered steps, exact commands in code blocks). Keep the existing README content; merge
or replace an existing setup section rather than duplicating it.

## Rules

- No institute or event name anywhere (strict submission rule). No real keys, seeds or personal data.
- Allowed commands: reading files. Forbidden: git, installs, network, running the app, deleting files.
- Report: `docs/surfaced/DOC01.md`: what you added or replaced, and anything you could not confirm from the code.
