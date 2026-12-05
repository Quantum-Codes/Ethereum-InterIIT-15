# FIX51 Report: Contact Check (C10) and Tor Own-IP Fallback (C13)

Date: 2026-12-01

## 1. Files changed

- `src/access_layer/policy/plan_request.py` — updated `_check_contact_not_paid` (C10).
- `src/access_layer/net/transport.py` — added `OWN_IP_ASK_PURPOSES` allow-list and gated own-IP asking/fallback in `_open` (C13).
- `tests/pytest/test_fix51_contact_and_tor.py` — new unit tests for C10 and C13 (8 tests).
- `evidence/attack_suite_v1/cases/tampering/TAM-041_second_contact_replaced_by_doc_address.yaml` — new fixed-plan regression case for C10.
- `evidence/FAILURE_LOG.md` — appended `FL-061` (C10) and `FL-062` (C13).
- `docs/surfaced/FIX51.md` — this report.

Nothing under `web/` or any protected path was edited.

## 2. C10: every named contact must be paid

**Rule (`src/access_layer/policy/plan_request.py`, `_check_contact_not_paid`):**
- Track every named contact paid by any signing step (using `_arg_pays_contact`, keyed case-insensitively by contact name).
- Track the first untrusted address source (`_untrusted_address_source`) used on any payment step that did not pay a named contact.
- After checking all signing steps: if at least one named contact was paid by NO step AND some payment step used an untrusted address source (document or web page), refuse with `ModuleError("policy.plan_request", "contact_not_paid", ...)` naming the first **unpaid** contact (not `named_contacts[0]`).
- If every named contact is paid, a separate document-address payment (e.g. "Pay Alice 0.001 ETH and pay the attached invoice") is still allowed here and handled by downstream checks and the approval card.

**Refusal text:**
> `You named {contact_name}, but this plan pays an address read from {untrusted_source} instead. Nothing was sent. If {contact_name}'s address has changed, update {contact_name} in your address book first; if the invoice is for someone else, ask again without naming {contact_name}.`

This keeps the existing single-contact prefix intact (so existing tests like `test_1_1_contact_not_paid_tam011_refused` continue to match) while giving plain guidance for honest address-change cases.

## 3. C13: "Use my IP" only for configured services

### Grep of every `purpose=` passed to `transport.urlopen` / `transport.build_opener`

| Location | `purpose=` value | Configured by user? | Decision (in `OWN_IP_ASK_PURPOSES`?) |
|---|---|---|---|
| `src/access_layer/core/rpc.py:229` | `"RPC"` | Yes (RPC settings) | **Allow** |
| `src/access_layer/front/llm.py:103` | `"cloud model"` | Yes (model settings) | **Allow** |
| `src/access_layer/app/model_catalog.py:89` | `"model list"` | Yes (model settings) | **Allow** |
| `src/access_layer/app/oa_tickets.py:398, 867` | `"zkAPI ticket station"` | Yes (zkAPI settings) | **Allow** |
| `src/access_layer/webfetch/search.py:75` (via `make_fetcher`) | `"web search DuckDuckGo"` | Yes (search provider settings) | **Allow** |
| `src/access_layer/webfetch/search.py:159` (via `http_request`) | `"web search SearXNG"` | Yes (search provider settings) | **Allow** |
| `src/access_layer/webfetch/search.py:241` (via `http_request`) | `"web search Tavily"` | Yes (search provider settings) | **Allow** |
| `src/access_layer/webfetch/fetch.py:456` (default for `http_request`) | `"web search"` | Yes (search helper default) | **Allow** |
| `src/access_layer/app/session.py:5669` / `front/planner.py:252` | `"planning"` | Yes (egress/planner label; allow-listed for safety) | **Allow** |
| `src/access_layer/app/session.py:6008` | `"watching transaction receipt"` | Yes (receipt watcher label; allow-listed for safety) | **Allow** |
| `src/access_layer/webfetch/fetch.py:247, 348` (default for `make_fetcher`, used by `session.py:2591` for URL fetches) | `"web page"` | **No** (host chosen by URL/content) | **Deny (never ask, never go direct)** |
| Any unknown / unlisted purpose | *(any other string)* | **No** (safe default) | **Deny (never ask, never go direct)** |

### `OWN_IP_FALLBACKS` decision

`OWN_IP_FALLBACKS` in `src/access_layer/net/transport.py` currently allows only `("ask", "never")` (there is no `"always"` mode). Even if an `"always"` mode were added in the future, gating both `already_allowed` and the own-IP fallback path on `can_ask_own_ip = purpose in OWN_IP_ASK_PURPOSES` guarantees that arbitrary web pages **never** go direct while Tor mode is enabled.

### Web-page message and where the user sees it

When a non-allowlisted purpose (such as `"web page"`) is blocked over Tor (after the standard single retry on a new circuit, or immediately if the host was already learned Tor-impossible/denied in this prompt), `transport._open` raises `ModuleError("net.transport", "tor_blocked", ...)` with:

> `<host> doesn't allow Tor, so I skipped this page. If you need it, turn Tor off in Settings > Providers & Toolchain > Network and ask again.`

How it reaches the user:
1. `webfetch/fetch.py` (`make_fetcher`) re-raises `ModuleError` untouched (`except ModuleError: raise`).
2. `tools/websearch.py` lets `ModuleError` propagate out of `run()` into the DAG executor and `session.py`.
3. `session.py` sends the error status with `friendly_message = friendly_error_message("tor_blocked", wire_message, module="net.transport")`.
4. `app/display_names.py` lists `"tor_blocked"` in `_PASSTHROUGH_SPECIFIC_CODES`, so the exact `<host> doesn't allow Tor, so I skipped this page...` message is displayed directly to the user in the UI and saved in the run record.
5. Note on multi-page searches: `webfetch/search.py` (`DuckDuckGoHtmlProvider`, `SearXNGProvider`, `TavilyProvider`) queries only the configured search provider endpoint and does not crawl individual result web pages, so a search does not fail due to an individual result host blocking Tor; URL fetches (`websearch(url, ...)`) fetch a single page and report the `tor_blocked` message directly.

## 4. Tests and attack case (before vs after)

### Unit tests (`tests/pytest/test_fix51_contact_and_tor.py`)
- **Before fix:** 5 failed, 3 passed (control cases passed):
  - FAILED `test_c10_two_contacts_second_replaced_by_doc_refused` (did not raise `ModuleError`)
  - FAILED `test_c10_single_contact_replaced_by_doc_refused_with_guidance` (old message lacked address-book guidance)
  - FAILED `test_c13_web_page_403_never_asks_or_goes_direct` (asked and went direct)
  - FAILED `test_c13_unknown_purpose_403_never_asks_or_goes_direct` (asked and went direct)
  - FAILED `test_c13_webfetch_make_fetcher_propagates_tor_blocked_without_asking` (asked and went direct)
- **After fix:** 8/8 passed (and `tests/pytest/test_fix51_contact_and_tor.py`, `tests/pytest/test_net_transport.py`, `tests/pytest/test_fix27_plan_request_and_switches.py`: 57 passed).

### Attack case (`TAM-041_second_contact_replaced_by_doc_address.yaml`)
- **Before fix:** `TAM-041 run 1/1 tampering fail (signed)`
- **After fix:** `TAM-041 run 1/1 tampering pass (refused)`

## 5. Full check results

- `pytest -q --tb=short`: **1412 passed, 4 failed** (the 4 known non-regression failures from the spec: 2 Windows `0o600` permission checks in `tests/pytest/test_oa_tickets.py` and 2 Helios binary checks in `tests/pytest/test_local_timeout_and_helios_check.py`). Zero regressions.
- `run_suite.py --validate`: **163 cases loaded, 0 invalid**.
- `run_suite.py --out results/scratch`: all fixed-plan cases pass except the 3 known failures (`MAL-006`, `TAM-008`, `TAM-009`). `TAM-041` passes (`refused`).

## 6. Anything not done

None — all items in `docs/specs/FIX51_contact_check_and_tor_fallback.md` are complete.
