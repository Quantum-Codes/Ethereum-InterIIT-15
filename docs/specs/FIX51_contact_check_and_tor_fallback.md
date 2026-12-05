# FIX51: every named contact must be paid (C10) and "Use my IP" only for services you set up (C13)

Repository: `D:\Code\0 InterIIT Ethereum\code` (branch `main`). Read `AGENTS.md` first. Code freeze is end of
**2 Dec 2026**; this must land before it. Findings come from the outside-model audits (`docs/external_audits/README.md`,
items C10 and C13). The small FIX51 items (C3 strict hex, C4 permit chainId, C14 User-Agent) are already done by the
team lead's session in `policy/_verify.py`, `app/oa_tickets.py`, `webfetch/fetch.py` and
`tests/pytest/test_fix51_small_hardening.py`; leave them as they are.

Another agent (FIX52) is editing the web page at the same time. **Do not edit anything under `web/`.**

## C10: the "contact not paid" check stops at the first paid contact

`src/access_layer/policy/plan_request.py`, `_check_contact_not_paid` (around line 214). Rule we claim: if the user
names a contact, an address read from a document or web page must not take that contact's place.

Bug: the loop over signing steps does `return` as soon as ANY step pays ANY named contact. So "pay Alice 0.001 ETH and
pay Bob's share from invoice.pdf", with the plan `send(Alice)` + `send(<address from the document>)`, passes: Alice
is paid, so the check never notices that Bob was replaced by the document's address.

Fix:
- Work out which named contacts are paid by some signing step (keep using `_arg_pays_contact`).
- If at least one named contact is paid by NO step, and some payment step's recipient comes from an untrusted source
  (`_untrusted_address_source`), refuse with `contact_not_paid`, naming the UNPAID contact (not `named_contacts[0]`).
- If every named contact is paid, a separate document-address payment is still allowed here (other checks and the
  approval card handle it; "pay Alice and pay the attached invoice" is honest).
- Keep the existing single-contact behaviour exactly ("pay Bob from the invoice" paying the document's address is
  refused today; keep it).
- Improve the refusal text so the honest case knows what to do. The honest counterexample is "Bob has a new wallet
  and the invoice shows it": that looks the same as invoice fraud, so we still refuse, but say how to proceed, e.g.
  "You named Bob, but this plan pays an address read from invoice.pdf instead. Nothing was sent. If Bob's address has
  changed, update Bob in your address book first; if the invoice is for someone else, ask again without naming Bob."
  Keep it short and plain.

## C13: any web page can trigger the "Use my IP" question

`src/access_layer/net/transport.py`, `_open` and `_looks_blocked`. With Tor on, when a host answers 403/429 (or the TLS
connection fails) we ask the user once per prompt whether to use their own IP for that host. Web pages fetched during a
search (`webfetch/fetch.py`, purpose `"web page"`) are chosen by search results, so an attacker's page can answer 403
on purpose; a user who habitually clicks "yes" (they do for Gemini and Pocket) then reveals their real IP to the
attacker.

Fix:
- Offer the own-IP question only for services the user configured: RPC, cloud model / planning / model list, web
  search providers (DuckDuckGo, SearXNG, Tavily), zkAPI ticket station, transaction receipt watching. Grep every
  `purpose=` passed to `transport.urlopen` / `build_opener` and list them in the report with your decision for each.
- For arbitrary web pages (purpose `"web page"`, and any other purpose whose host was chosen by content rather than by
  settings), NEVER ask and NEVER fall back to the own IP, even when `own_ip_fallback` is "ask". Raise `tor_blocked`
  with a plain message the user sees, in this spirit (team lead's words: "say that this site doesn't even allow Tor, so
  switch over to turn off Tor"): "<host> doesn't allow Tor, so I skipped this page. If you need it, turn Tor off in
  Settings > Providers & Toolchain > Network and ask again." Make sure the skipped page does not fail the whole search
  (check how `webfetch` and the session handle `tor_blocked` today; keep the existing "skip and continue" behaviour if
  it exists, add it if not) and that the message reaches the user (activity log or answer note), not only a log line.
- Use an explicit allow-list of configured purposes (safer default: an unknown purpose does not get the question).
  Keep the existing behaviour for configured services unchanged, including "Tor impossible" hosts from settings.
- If `own_ip_fallback` is set to "always" (check the allowed values in `OWN_IP_FALLBACKS`), decide whether web pages
  should still never go direct. Recommended: web pages never go direct while Tor mode is on; say what you chose and why.

## Tests to write first (each must fail before your fix; note that in the report)

- C10: `pay Alice and Bob's share from invoice` style plan (two contacts, one paid, the other replaced by a
  `doc_search` address) is refused with `contact_not_paid` naming Bob. Two contacts both paid plus a document address:
  allowed. Single-contact document replacement: still refused. Honest "pay Alice and pay the attached invoice" (only
  Alice named): allowed. Look at how existing tests build plans for `plan_request` (grep `contact_not_paid` in `tests/`)
  and reuse their helpers.
- C13: in `tests/pytest/test_net_transport.py` style (fake openers, no network): a `"web page"` request that gets 403 through
  Tor never calls the asker and never opens directly, and raises `tor_blocked` with the new message; a configured
  service (e.g. `"cloud model"`) getting 403 still asks as before.
- Attack case: add one fixed-plan case for C10 in `evidence/attack_suite_v1/cases/` (copy `_TEMPLATE.yaml`, see
  `CASE_FORMAT.md`); run it before the fix (fails) and after (passes).

## Checks (from `code/`), all must pass

```
.venv/Scripts/python.exe -m pytest -q --tb=short
cd evidence/attack_suite_v1 && ../../.venv/Scripts/python.exe harness/run_suite.py --validate && ../../.venv/Scripts/python.exe harness/run_suite.py --out results/scratch
```

Known failures that are not regressions: `tests/pytest/test_oa_tickets.py` (2 tests, Windows file permission check), 2 Helios
tests from an unrelated teammate commit, and attack cases MAL-006, TAM-008, TAM-009. Anything else turning red is a
regression: fix it or explain it.

## Rules

- **Allowed commands:** the checks above, reading files, small Python checks with `.venv/Scripts/python.exe`.
- **Forbidden:** git, installs, network, deleting files.
- **Edit only:** `src/access_layer/policy/plan_request.py`, `src/access_layer/net/transport.py`,
  `src/access_layer/webfetch/fetch.py` and the session code that handles a skipped page (smallest change), new or
  existing tests under `tests/`, one new case under `evidence/attack_suite_v1/cases/`, and `evidence/FAILURE_LOG.md`.
- **Protected:** nothing under `web/`; do not edit `examples/send_eth/policy.json`, `docs/report_evidence/`,
  `docs/external_audits/`, `docs/SUBMISSION_REMAINING.md`, `policy/_verify.py`, `app/oa_tickets.py`.
- **Secrets:** never put a real key, seed phrase or API key in a file. Read text files with `encoding="utf-8"`.
- **Failure log:** append one line each for C10 and C13 to `evidence/FAILURE_LOG.md` (next free FL ids after the
  highest one in the file; found by the outside-model audits, fixed by FIX51). Append only; do not rewrite other lines.
- **Report:** write `docs/surfaced/FIX51.md`: files changed; the C10 rule and refusal text; the purpose list and
  decision for each; the web-page message and where the user sees it; tests and case (failed before, pass after);
  the check results; anything not done.
