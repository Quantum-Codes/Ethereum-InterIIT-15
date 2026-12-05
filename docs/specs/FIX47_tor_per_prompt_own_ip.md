# FIX47: ask once per prompt (not per request) before using the user's own IP; never try Tor where it cannot work

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is the end of
1 Dec 2026; this must land before it. Written 30 Nov 2026 from the team lead's hand test.

## Context

FIX44 (`docs/specs/FIX44_tor_for_every_outbound_call.md`, report `docs/surfaced/FIX44.md`) sends every outbound
request through Tor. When a host refuses Tor, `src/access_layer/net/transport.py` `_open()` retries once on a new
circuit, then calls the run's asker; `src/access_layer/app/session.py` `_ask_own_ip` (around line 4016) asks the
page "<host> (<purpose>) blocks Tor. Send this one request from your own IP address?" with `OWN_IP_YES = "Use my
IP once"` (line ~319) / `OWN_IP_NO`. Nothing is remembered. Outside a run there is no asker, so a blocked request
fails with `tor_blocked`.

Teammate commit `f295795` added `SyncedRpcClient` (`src/access_layer/core/rpc.py`): after MetaMask confirms a
transaction, reads wait (polling, up to 60 s, `rpc_behind_wallet`) until the app's RPC node reaches the
wallet's block. Each poll is a separate request.

## What the team lead hit (hand test, 30 Nov, Tor on)

1. **Asked again and again.** Gemini (cloud model) and Pocket Network (Sepolia RPC) never work through Tor
   (Gemini answers HTTP 403; Pocket refuses Tor exits). Every single request to them raises the question again:
   one prompt can ask many times (every model call, every RPC read, every poll of the block-sync loop).
   Irritating and unusable.
2. **Verification with Pocket fails even after choosing the user's IP.** With Pocket as the RPC, the reads that
   fetch and verify after a transaction (the block-sync wait / receipt checks) end with "used Tor" and "could not
   complete the request", even when the user chose "use my own IP". Find the exact cause by reproducing it (likely
   candidates: the polling loop asks per poll and a later "no"/timeout ends it; part of the verification runs
   outside the run scope (no asker -> `tor_blocked`) or after `run_scope` has closed; the route recorded for a host
   stays "tor" in the panel; or the status/RPC check at start-up and in Settings fails with no way to allow it).

## Team lead's rules

- **Per-prompt approval.** The question is asked at most ONCE per host per prompt. "Yes" covers every request to
  that host for the rest of that prompt (all model calls, all RPC reads, the block-sync polling, receipt and
  verification reads that belong to the prompt). The next prompt asks again. Nothing is stored on disk or across
  prompts. Buttons: **"Use my IP for this prompt"** / **"No, skip"**. Question text, e.g.: "Pocket Network
  (Sepolia RPC) doesn't work over Tor. Use your own IP address for it for the rest of this prompt? It will see your
  IP address." Use FIX46's display names for the host (`app/display_names.py`) where one exists.
  Update every text that says "once" / "one request" / "this one request" (`session.py`, `transport.py` docstrings
  and log lines, `web/`, `README.md`, `docs/bridge_protocol.md`, `docs/failure_analysis.md`).
- **Never route to Tor where it cannot work.** Hosts known not to work with Tor are not tried through Tor at all
  (no wasted retries, no new circuit): the prompt goes straight to the per-prompt question for them, and on "yes"
  they go direct. Mark them in settings with `"tor": false` on the option (Pocket in `rpc_options`; Gemini in
  `model_options`; check the other entries in `examples/app_settings.json` and `examples/app_settings.cloud.json`
  against `docs/surfaced/FIX44.md`'s hand-test table and mark only the ones shown to fail). Also learn within a
  prompt: once a host has been blocked twice in this prompt, treat it as Tor-impossible for the rest of the prompt.
  Show "doesn't work with Tor" next to those options in Settings and the RPC/model pickers.
- `own_ip_fallback: "never"` still means: never ask, never go direct (`tor_blocked`). `mode: "direct"` unchanged.

## What to build

1. In `net/transport.py`: a per-run (per-prompt) allow set of hosts, reset by `run_scope` / `new_run_isolation`;
   `_open()` checks it first (allowed host -> direct, route `own_ip`, no question). For a host marked
   Tor-impossible (from settings, passed in by the session, or learned this prompt), skip the Tor attempts and ask
   once. The asker is called at most once per host per prompt; a "no" is also remembered for the prompt (later
   requests to that host fail with `tor_blocked` without asking again). Thread-safe (requests can run in threads).
2. Make sure everything that belongs to a prompt runs inside its `run_scope`: block-sync polling, receipt watching
   with `receipt_source: "public"`, verification reads, Helios-related reads, the cloud-model fallback. If some of it
   runs after the run ends or on another thread that does not see the scope, fix that.
3. Outside a prompt (start-up node checks, Settings model lists, status pushes): for a Tor-impossible host, do not
   try Tor and do not go direct; show a clear status ("Pocket Network doesn't work over Tor; you'll be asked when a
   prompt needs it") instead of an error that says Tor was used.
4. "What left this computer": requests sent from the user's IP show "from your own IP" (with the DNS row, as
   FIX45/FIX44 already do); the question and the answer appear once per host.
5. Tests first (below), then the code, then docs.

## Tests to write first

- Blocked host, user says yes: 5 requests to it in one prompt -> exactly 1 question; all 5 go direct; route
  `own_ip`. New prompt -> asked again.
- User says no: later requests to that host in the same prompt fail `tor_blocked` with no new question.
- Two different blocked hosts in one prompt -> one question each.
- Host marked `"tor": false`: no SOCKS connection attempt at all (fake SOCKS server sees zero connections), one
  question, then direct.
- Learned: a host blocked twice in a prompt is not tried through Tor again in that prompt.
- Block-sync polling against a Tor-blocked RPC: one question for the whole wait; with yes it completes
  (reproduce the hand-test failure as a test first, then fix it).
- Outside a run: Tor-impossible host -> no Tor attempt, no direct request, clear status code.
- `"never"` and `mode: "direct"` behave as before. Settings validate `tor` as a boolean only.
- Existing FIX44 tests updated to the new wording and behaviour (keep: no direct leak, no local DNS, loopback direct).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check) and
attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression.

## Rules

- Allowed commands: the three checks above, plus reading files. Forbidden: git, installs, network, deleting
  files. Do not edit `examples/send_eth/policy.json` (the user's uncommitted cap changes). Never put a real key,
  seed phrase or API key in a file. Read text files with `encoding="utf-8"`.
- Log the hand-test failure in `evidence/FAILURE_LOG.md` (next free FL id: the repeated own-IP question and the
  Pocket verification failure, found by hand, fixed by FIX47).
- Write a short report to `docs/surfaced/FIX47.md`: the cause of problem 2, files changed, tests added, which hosts
  were marked `"tor": false` and why, the three check results, anything not done.
