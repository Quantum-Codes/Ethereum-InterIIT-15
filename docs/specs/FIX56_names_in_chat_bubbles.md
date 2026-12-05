# FIX56: every address in a chat bubble shows its name

## Problem (user, 1 Dec, hand test)
In the chat bubbles after a run, an address is sometimes shown with its name ("Alice (0x7099…79C8)")
and sometimes only as a short address. Permits and approvals are the cases seen: the spender stays a bare
address. A token contract address or a chain id in a bubble must also be shown by name (the token symbol,
the network name such as "Sepolia").

## Where the text comes from
- Bubbles are built in the backend by `src/access_layer/app/messages.py` (`build_messages`, called from
  `app/session.py` around line 5166 with a `DisplayNames` built at line ~5119). The page shows
  `msg.text` as is (`web/src/App.tsx`, `kibo-assistant-bubble`): it does NOT run
  `annotateAddressesWithNames` on bubbles, and a short address ("0x1234…abcd") cannot be matched in the page
  anyway, so the names must be put in by the backend.
- Names come from `DisplayNames` in `src/access_layer/app/display_names.py` (`lookup_name`,
  `format_address`, `format_token`): contacts, the user's wallet, exchange routers, built-in spenders,
  token contracts, ENS names.
- Already-known gap: `session.py` builds `DisplayNames` with `tokens=default_token_list()`; check whether
  that list includes the tokens the user added in Settings (`self._custom_tokens`, `set_custom_tokens`). If
  not, pass a list that does, so a custom token's address shows its symbol. Also check that the spender
  table used includes the user's settings spenders (`spenders=` is never passed today) and the run's ENS
  names (`ens_by_address=` is never passed today).

## What to do
1. Reproduce first, as tests (`tests/pytest/test_fix56_bubble_names.py`), calling `build_messages` (look at
   `tests/pytest/test_fix39_messages.py` and `tests/pytest/test_fix48_auto_approve_and_names.py` for how to build `nodes`,
   `report`, `entries`). For EVERY signing tool message branch in `_build_signing_message` (send, approve,
   revoke_allowance, swap, swap_and_send, permit, sign_permit2_permit, set_permit2_allowance,
   approve_permit2, transferfrom, permit2_transferfrom, and the `.approve` / `.reset` sub-steps) and EVERY
   answer branch in `_build_answer_message` (get_bal, allowance, get_permit2_allowance,
   get_permit2_expiry_time, check_registry, math), in both preview and done states where the branch has
   both, with the other party being:
   a. a contact from the address book (given as the contact's address placeholder);
   b. a built-in spender given by name (`'uniswap'`, `'sushiswap'`, `'aave'`, `'permit2'`,
      `'uniswap_universal_router'`);
   c. a raw address that equals a known contract (e.g. the Uniswap V2 router or Permit2 address);
   d. an ENS name resolved in the run;
   e. the user's own wallet;
   and the token being a symbol, a built-in token's contract address, and a token added in Settings.
   Expected: a known party reads "Name (0x1234…abcd)" (for signing steps the short address stays next to
   the name, as now); an unknown one reads "0x1234…abcd"; a token reads its symbol, never an address; a
   chain id reads the network name (`format_chain_name`). Use the summary fields the real tools produce
   (run the real tool builders or copy their `summaries` format exactly; read `policy/summaries.py`),
   because the bug is likely that some branches parse a summary line whose format differs.
2. Fix every failing case in `messages.py` / `display_names.py` / the `DisplayNames.build` call in
   `session.py`, by routing every address through `DisplayNames` (no new name sources, no fuzzy matching:
   exact address match only, as `DisplayNames` does now).
3. Make sure nothing else changes: the wording of messages that already pass stays the same; secrets are
   still scrubbed; untrusted web/doc text is still labelled; a name is never invented for an unknown
   address.

## Rules
- Work in `D:\Code\0 InterIIT Ethereum\code`. Edit only `src/access_layer/app/messages.py`,
  `src/access_layer/app/display_names.py`, the `DisplayNames.build(...)` calls in `src/access_layer/app/session.py`
  (nothing else in that file), and tests. Do not edit `web/` or the prompts.
- You may run only `.venv/Scripts/python.exe -m pytest -q --tb=short` (whole suite or single files).
  No git, no installs, no deletes, no network, no starting the app.
- Never write an API key, private key or seed phrase anywhere (Anvil test addresses are fine).
- Done = the whole suite passes except the known Windows-only failures
  (`test_local_timeout_and_helios_check.py::test_helios_check_binary_that_cannot_run`,
  `::test_helios_check_working_binary`, `test_oa_tickets.py::test_redeem_end_to_end_writes_oa_sdk_ticket_file`,
  `::test_crash_after_server_signs_resumes_without_reusing_the_code`); update a pinned expected message in an
  existing test only when the old text showed a bare address where a name is now correct.
- Write `docs/surfaced/FIX56.md`: which cases failed before (a table: tool, party kind, before, after), the
  root causes, every file changed, test results, and anything not done.
