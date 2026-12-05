# FIX45: show the hidden leaks in "What left this computer"

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is the end of
1 Dec 2026; this must land before it. Written 30 Nov 2026.

## Context

The page has a "What left this computer" panel (`web/src/components/WhatLeftPanel.tsx`), filled per run by
`src/access_layer/app/egress.py` `EgressRecorder` (records with `kind`, `host`, `label`, `disclosed`, ...;
calls in `src/access_layer/app/session.py`). Judges grade privacy partly on whether we honestly show what
reached outside services. Two leaks are missing or incomplete today, and one call is not recorded at all:

1. **DNS lookups.** Every request to a named host (cloud model, search, web page, RPC, Helios beacon node,
   zkAPI station) first asks this computer's DNS server (usually the router / internet provider) for the host's
   address. `webfetch/fetch.py` also calls `socket.getaddrinfo` itself for its private-address check. So the DNS
   server learns every site name the run contacted, from the user's IP. Nothing shows this.
2. **MetaMask.** MetaMask talks to its own node (Infura by default), from the browser, with the user's IP. It
   does so when it shows the approval (balance, gas estimate), when it sends the transaction, and while it
   watches the receipt when `receipt_source` is `"wallet"`. Today `record_wallet_rpc()` and
   `record_wallet_broadcast()` are called only after a broadcast (`session.py` around line 4627), so a run where
   the user rejects in MetaMask, or a signing request that is still open, shows nothing. The app cannot route
   MetaMask's traffic (not through Tor either, when FIX44 lands); the row must say so.
3. **zkAPI ticket station** (`src/access_layer/app/oa_tickets.py`, `urlopen` around lines 361 and 778): ticket
   redeem / key minting calls are not recorded. Check and record them (host, "User IP address and a one-time
   payment ticket (not linked to your payment)").

## What to build

1. `EgressRecorder.record_dns(host)`: one row per distinct non-loopback host contacted in the run, `kind: "dns"`,
   label "DNS lookup (your DNS server)", `disclosed`: "The site name, from your IP address (your DNS server,
   usually your router or internet provider)". Call it from the same places that record the request itself
   (or derive it in `to_dict()` from the hosts already recorded; pick the simpler one, no double rows).
   Loopback hosts never get a row.
2. MetaMask: record `wallet_rpc` as soon as a signing request is sent to the page for MetaMask (not only after
   broadcast), and again for receipt watching when `receipt_source` is `"wallet"`. `disclosed` text:
   "Your IP address, account address, and the transaction you are asked to sign (MetaMask's own node, by
   default Infura). This app cannot route or hide this traffic." Keep `wallet_broadcast` as it is.
3. zkAPI station rows as above.
4. Panel: show the new kinds with a clear label; rows the app cannot control (MetaMask) get a short
   "not controlled by this app" tag. Keep the existing look; put any new CSS inside the component or a new
   CSS file. **Do not edit `web/src/App.tsx`, `web/src/components/PlannerModeSwitch.tsx` or
   `web/src/styles.css`**: the user has uncommitted changes there.
5. The saved run record (T2, "Save run record") carries the new rows (it already copies `egress`; check).
6. README "What is stored on disk"/privacy section and the provider table: one sentence each on DNS lookups
   and MetaMask's own node.

## Tests to write first

- `record_dns`: one row per distinct remote host, none for loopback, scrubbed like other rows.
- A cloud-model run, a search run and a web-page run each produce the DNS row(s) for their hosts.
- A run where the user rejects in MetaMask still shows the `wallet_rpc` row; a run with no signing shows none.
- `receipt_source: "wallet"` adds the receipt-watching row; `"app"` does not.
- zkAPI redeem records the station host.
- Existing egress / panel tests still pass (update expected rows where needed).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
npm --prefix web run build
cd evidence/attack_suite_v1 && python harness/run_suite.py --validate && python harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check)
and attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a regression.

## Rules

- Allowed commands: the three checks above, plus reading files. Forbidden: git, installs, network, deleting
  files, editing the three web files named above. Never put a real key, seed phrase or API key in a file.
- Write a short report to `docs/surfaced/FIX45.md`: files changed, tests added, the three check results,
  anything not done.
