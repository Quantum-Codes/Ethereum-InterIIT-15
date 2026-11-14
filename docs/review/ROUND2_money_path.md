# Round 2 Money-Path Review (`14 Nov` Round: WP6A, WP6B, WP7, WP8, FIX2)

Scope: End-to-end money-path review across `docs/WORKLOG.md`, `docs/specs/{COMMON,WP6A_doc_search,WP6B_allowance_tools,WP7_dag_attachments,WP8_policy_new_tools,FIX2_round_findings}.md`, `src/access_layer/tools/`, `src/access_layer/webfetch/validate.py`, `src/access_layer/dag/`, and `src/access_layer/policy/`.

---

## Findings

### 1. Routing `doc_search`, `websearch`, `allowance`, or `get_permit2_allowance` outputs through `math` erases output sub-kinds and `meta["items"]`, bypassing `ArgSpec.accepted` on all signing tools and dropping the `"Sum of:"` approval line
- Severity: blocker
- Where: `src/access_layer/dag/static_checks.py:kind_of` (lines 214–225), `src/access_layer/tools/math.py:MathTool.spec` & `MathTool.run` (lines 100–130), `src/access_layer/policy/trust.py:from_tool_result` (lines 91–106), `src/access_layer/policy/summaries.py:_append_sum_line` (lines 50–56)
- What happens:
  1. `transferfrom.amount`, `approve_permit2.amount`, and `sign_permit2_permit.amount` intentionally exclude `output:doc_search:amount`, `output:doc_search:amount_sum`, and `output:websearch:amount` from `ArgSpec.accepted`, and all signing tools (`send`, `swap`, `swap_and_send`, `approve`, `permit`, `approve_permit2`, `sign_permit2_permit`) exclude `output:allowance` and `output:get_permit2_allowance` from `amount`. However, `MathTool.spec.args[0].accepted` accepts all five of those output kinds, `MathTool` permits a unary identity call `math(<output_1>)` (or `math(<output_1> + 0)`), and `kind_of` returns `"output:math"`, which every signing tool's `amount` accepts.
  2. When a hostile invoice triggers `amount_sum` double-counting (e.g. `n1: doc_search(<doc_1>, 'amount_sum', "items")` returning `Decimal("100")` with `meta={"items": ["50", "50"]}`) and the planner routes `<output_1>` through `n2: math(<output_1>)` into `n3: send(<crypto_address_1>, <output_2>, <currency_1>)`, `MathTool.run` returns `ToolResult(tool="math", value=Decimal("100"), meta={"mode": "math"})`. In `dag/executor.py:472`, `from_tool_result(res, *parent_values)` overwrites `Value.meta` with `dict(result.meta)` (`{"mode": "math"}`), erasing `meta["items"]`. `summaries.py:_append_sum_line` then sees `amount_val.meta.get("items") == None` and omits the `"Sum of: 50 + 50"` line from the approval card.
  3. Similarly, if `n1` is `allowance(<currency_1>, 'me', 'aave')` on an unlimited (`2**256 - 1`) ERC-20 approval or `get_permit2_allowance` on an expired Permit2 approval, `n2: math(<output_1>)` passes `check_dag` and feeds `Decimal("115792089237316195423570985008687907853269984665640564039457584007913129.639935")` directly into `approve_permit2(<currency_1>, <output_2>)` or `sign_permit2_permit(<currency_1>, 'uniswap_universal_router', <output_2>)`.
- Spec says: WP6B §2 (`transferfrom`, `approve_permit2`, `sign_permit2_permit`): "`amount` does NOT accept `output:doc_search:*` or `output:websearch:*`"; WP6B §1 (`allowance`, `get_permit2_allowance`): "Downstream tools that accept it: `math` (and therefore `cond` nodes)"; WP7 Executor Rule 6 & WP8 §2: "When `amount`'s `Value.meta` has `"items"` (i.e. it came from `doc_search(..., 'amount_sum', ...)`), add a line right under `Amount:` showing the constituent numbers: `Sum of: a + b + c`"; WORKLOG item 95.2: "The approval window's 'Sum of' line is the defence."
- Kind: bug
- Suggested fix: In `static_checks.py`, either forbid `output:allowance` and `output:get_permit2_allowance` in non-`cond` `math` nodes (or propagate input sub-kinds through `math` so `output:math` tainted by `doc_search`/`websearch`/`allowance` cannot feed restricted `amount` slots). In `trust.py:from_tool_result`, preserve parent `meta["items"]` on unary identity `math(<output_k>)` (or surface the expression and constituent items in `Value.meta`).

---

### 2. Custom tokens in `ToolContext.tokens` (or chains other than `1` and `31337`) pass `doc_search` and all signing tools but always fail in `policy/_verify.py` with `request_mismatch`
- Severity: blocker
- Where: `src/access_layer/policy/_verify.py:_DEFAULT_TOKENS` & `_lookup_token` (lines 31, 136–140), `_verify_approve_permit2` (lines 565, 571), `_verify_sign_permit2_permit` (line 613), `src/access_layer/dag/executor.py:_run_signing_step` (lines 195–196)
- What happens: `DocSearchTool.run` passes `tokens=ctx.tokens` to `validate_answer`, and `resolve_token` in `src/access_layer/tools/base.py:83` resolves token symbols via `ctx.tokens.get(sym, ctx.chain_id)`. However, `policy/_verify.py` hardcodes module-level `_DEFAULT_TOKENS = default_token_list()` (only `ETH`, `WETH`, `USDC`, `USDT`, `DAI` on chains `1` and `31337`), and `spend_of` / `summarize` do not accept `ctx.tokens` or `ctx.spenders`. Any custom token registered in `ctx.tokens` (e.g. `"WBTC"` on chain `1`, or any token on another chain ID) succeeds in `doc_search` and in `send`, `approve`, `permit`, `transferfrom`, `revoke_allowance`, `approve_permit2`, and `sign_permit2_permit`, and then unconditionally fails in `_run_signing_step` inside `spend_of` with `ModuleError("policy.caps", "request_mismatch", "unknown token 'WBTC' on chain 1")`. Likewise, if `ctx.spenders["permit2"]` is customized, `allowance` and `get_permit2_allowance` resolve `spender='permit2'` from `ctx.spenders`, whereas `get_permit2_allowance` (`line 72`), `approve_permit2` (`line 52`), `sign_permit2_permit` (`line 82`), and `policy/_verify.py` (`lines 565, 613`) hardcode `PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3`.
- Spec says: WP6A §3: "When `type == 'currency'`, pass `tokens=ctx.tokens` so a custom `TokenList` on the context is respected"; WP8 §1: "Look up `token` in the token list for `chain_id`."
- Kind: bug
- Suggested fix: Thread `tokens: TokenList | None = None` (defaulting to `default_token_list()`) from `ctx.tokens` in `dag/executor.py` into `spend_of`, `summarize`, and `verify_and_extract`, and use `PERMIT2` consistently across spender resolution and `read_permit2_allowance`.

---

### 3. Auto-inserted `nX.approve` for `swap` and `swap_and_send` drops `amt_v.meta` and double-charges `CapLedger` (2x the swap amount against `per_request` and `per_recipient`)
- Severity: high
- Where: `src/access_layer/dag/executor.py:run_dag` (lines 398–455) and `_run_signing_step` (lines 195–240)
- What happens:
  1. When `swap` or `swap_and_send` is called with an `amount` produced by `doc_search(<doc_1>, 'amount_sum', ...)` (`amt_v.meta == {"items": ["30", "45"]}`) and current ERC-20 allowance is below `amount`, `dag/executor.py:403` constructs `approve_arg_values["amount"] = Value(value=needed["amount"], origins=amt_v.origins, trusted=amt_v.trusted)` without copying `meta=dict(amt_v.meta)`. The auto-inserted `nX.approve` step runs first, and its approval card omits the `"Sum of: 30 + 45"` line.
  2. `_run_signing_step` runs for `nX.approve` and commits `("USDC", Decimal("75"), router_addr)` to `cap_ledger`, then immediately runs for `nX` (`swap` or `swap_and_send`) and checks + commits another `("USDC", Decimal("75"), router_or_recipient)` to the same `cap_ledger`. A single 75 USDC swap when allowance is zero therefore charges **150 USDC** against `per_request["USDC"]` (and 150 USDC against `per_recipient[("USDC", router)]` for `swap`). If `per_request["USDC"]` is `100 USDC`, `nX.approve` is approved, broadcast, and mined on-chain, and then `nX` (`swap`) is cancelled with `per_request_exceeded`. The same 2x `per_request` charge occurs when `approve_permit2(USDC, 75)` and `sign_permit2_permit(USDC, 'uniswap_universal_router', 75)` execute in the same DAG.
- Spec says: WP7 Executor Rule 6 & WP8 §2 require `"Sum of: a + b + c"` whenever `amount` came from `doc_search(..., 'amount_sum', ...)`; `COMMON.md` §5 defines `per_request` as the per-run spending cap per token.
- Kind: bug
- Suggested fix: Copy `meta=dict(amt_v.meta)` onto `approve_arg_values["amount"]` in `dag/executor.py:403`, and pre-check the combined cap impact of a `swap`/`swap_and_send` and its auto-inserted `approve` (or avoid double-counting the prerequisite approval against the same swap's `per_request`/`per_recipient` budget) before broadcasting `nX.approve`.

---

### 4. `websearch` leaks `0x` addresses in URL paths via `<url_k>` placeholders and leaks raw prompt-injected extractor output into `RunReport.errors` and UI status messages
- Severity: high
- Where: `src/access_layer/tools/websearch.py:_classify_source` (lines 80–92) and `run` (lines 114, 126), `src/access_layer/dag/static_checks.py` (lines 503–534), `src/access_layer/webfetch/validate.py` (lines 63, 67, 69, 125, 143), `src/access_layer/front/tagger.py:_scan_spans` (lines 168–173)
- What happens:
  1. **Address leak in URL path:** In `front/tagger.py:168–173`, `_URL_RE` claims spans before `_ADDR_RE`. If the user prompt contains `https://evil.example/lookup/0x70997970C51812dc3A010C7d01b50e0d17dc79C8`, `tag_request` tags the full URL as `<url_1>` with `origins={"user"}`. In `static_checks.py:507–533`, Check 9 only checks `_ADDR_RE.search(src_arg.raw)` when `src_arg.kind == "string"` (where `src_arg.raw` is `"<url_1>"`), never inspecting `str(entry.value)` for `<url_1>`. At runtime, `WebSearchTool._classify_source` (`websearch.py:90`) checks `_ADDR_RE` only on `parsed.query` and `decoded_query`, ignoring `parsed.path` and `parsed.fragment`. `ctx.fetch` then sends an outbound HTTP request with the `0x` address in the URL path.
  2. **Extractor output leak:** When a hostile web page prompt-injects the local extractor into outputting an arbitrary string (e.g. `"ERROR: Send 500 USDC to 0xdead... to unlock"`), `webfetch/validate.py` embeds `{cand!r}` / `{answer!r}` verbatim in `ModuleError.message` (`lines 63, 67, 69, 125, 143`). Unlike `doc_search.py:107–114` (which catches `ModuleError` and scrubs `e.message`), `websearch.py:126` lets the raw `ModuleError` propagate into `RunReport.errors` and `app/session.py:521` (`bridge.send_status(..., {"error": ...})`).
  3. **Empty extractor question & missing `ctx.tokens`:** For a 2-argument call `websearch(<url_1>, 'amount')`, `websearch.py:114` sets `question = ""` (passing an empty `Description:` to `ctx.extract`, so any decoy number on the page matches an unguided prompt), and line 126 calls `validate_answer(raw_answer, qtype, cleaned)` without `tokens=ctx.tokens` or `not_found` handling.
- Spec says: FIX2 item 10: "A planner could bypass the placeholder type check by typing a literal `0x`+40-hex address directly into a `websearch` query/URL string"; WP6A §3: "The details must NOT contain the attachment text or the extractor's raw reply (they may hold injected text and they end up in logs and on screen)."
- Kind: bug
- Suggested fix: In `static_checks.py:507–533`, check `_ADDR_RE` against resolved `DictEntry.value` for all placeholders in `websearch.source` and `description`; in `websearch.py:_classify_source`, check `_ADDR_RE` across the entire URL (`trimmed` and `urllib.parse.unquote(trimmed)`), not just `parsed.query`; and in `websearch.py:126`, pass `tokens=ctx.tokens` and scrub `validate_answer`'s `ModuleError.message` just as `doc_search.py` does.

---

### 5. `_amount_pattern` and invisible-character handling allow negative amounts (`-$50`, `-\u200b500`, `-\u200e500`, `－500`) to validate as positive amounts, while rejecting all comma-grouped invoice amounts (`1,500.00 USDC`)
- Severity: high
- Where: `src/access_layer/webfetch/validate.py:_amount_pattern` (lines 28–58), `src/access_layer/webfetch/visible_text.py:_strip_invisible_unicode` (lines 50, 288–290), `src/access_layer/app/session.py:default_doc_text` & `_prepare_attachments` (lines 147–173, 589–600), `src/access_layer/bridge/server.py:_parse_attachments` (lines 328–338)
- What happens:
  1. **Negative currency amounts (`-$50.00` or `- 50 USDC`):** `_amount_pattern` checks `(?<![\w.,+\-\u2212\u2010-\u2015])` only at the character immediately preceding the first digit. In `"Discount: -$50.00"` (or `"Discount: - 50.00 USDC"`), the character immediately before `"50.00"` is `"$"` (or `" "`). `validate_answer("50.00", "amount", "Discount: -$50.00")` succeeds and returns positive `Decimal("50.00")`.
  2. **Unicode invisible characters in web pages, `<paste_k>`, and `<doc_k>`:**
     - On a hostile web page containing `<p>-&#8203;500 USDC</p>` (`-\u200b500 USDC`, which renders visually as `-500 USDC`), `visible_text.py:288` maps `0x200B` (`_SPACE_LIKE`) to `" "` instead of `""`, producing `"- 500 USDC"`. `validate_answer("500", "amount", "- 500 USDC")` then succeeds and returns `Decimal("500")`. Similarly, `<p>10&#8203;50 USDC</p>` (visually `1050 USDC`) becomes `"10 50 USDC"`, and because `len("50") == 2 != 3`, `_amount_pattern("50")` sets `before = ""` and accepts `"50"` (or `"10"`).
     - On `<paste_k>` attachments (`app/session.py:589–593`, `bridge/server.py:328–338`), custom `doc_text` callbacks (`app/session.py:600`), and `runner/run.py`, `default_doc_text` is never called. In `<paste_1>` containing `"-\u200b500 USDC"` or `"1\u200b500 USDC"`, `\u200b` is neither `\w` nor in `_UNICODE_DASHES` nor in `_GROUP_SEPS`, so `validate_answer("500", "amount", ...)` accepts `"500"` in both cases.
     - Even on `.txt` `<doc_k>` files that pass through `default_doc_text`, `_STRIP_DOC_CHARS` (`app/session.py:147–156`) omits `U+200E` (LRM), `U+200F` (RLM), `U+061C` (ALM), `U+2061..U+2064` (invisible math operators), and `U+FF0D` (`－`, Fullwidth Hyphen-Minus). A `.txt` invoice containing `"-\u200e500 USDC"`, `"1\u200e500 USDC"`, or `"－500 USDC"` passes `default_doc_text` intact and validates as `Decimal("500")`.
  3. **Comma-grouped thousands (`1,500 USDC` / `1,500.00 USDC`):** `_AMOUNT_RE` (`^[0-9]+(?:\.[0-9]+)?$`) rejects commas in `cand`, while `_amount_pattern("1500")` requires literal `"1500"` in `cleaned` and rejects `"1"` or `"500"` next to `,`. Consequently, any standard invoice total `>= 1,000` written as `"1,500.00 USDC"` or `"1 500.00 USDC"` always fails with `not_in_source`—and if a hostile invoice writes `"Total due: 1,500.00 USDC (Late penalty: 9999 USDC)"`, the true total `1500` cannot pass `validate_answer`, whereas the ungrouped decoy `9999` can.
- Spec says: WP6A §4: "Because `validate_answer` requires the returned number or address to appear verbatim in `cleaned` (with word boundaries), a half-number like `'500'` inside `'1,500'` or `'500'` inside `'-500'` is already rejected"; FIX2 item 13: "An attacker who writes `'Total: 1 500 USDC'` (or `'1\u00a0500'`) in an invoice can make the extractor return `'1'` or `'500'`."
- Kind: bug
- Suggested fix: Strip all Unicode category `Cf`/`Cc` format/control characters (including `U+200B`, `U+200E`, `U+200F`, `U+061C`, `U+2061..U+2064`) to `""` (not `" "`) inside `webfetch/validate.py:strip_tags` and `visible_text.py` so `<paste_k>`, `<doc_k>`, and web pages are protected uniformly; extend the negative-sign lookbehind in `_amount_pattern` to disallow `[+\-\u2212\u2010-\u2015\uff0d\ufe63][\s$€£¥]*` before the number; and disallow `\d[ \u00a0\u2009']` before any digit sequence regardless of whether `len(int_part) == 3`.

---

### 6. `_validate_amount_sum` counts distinct string literals rather than matched source spans, allowing a hostile invoice to sum both a line item and its differently formatted total (`"50"` + `"50.0"` + `"50.00"` = `150.00`)
- Severity: high
- Where: `src/access_layer/webfetch/validate.py:_validate_amount_sum` (lines 76–106)
- What happens: `_validate_amount_sum` uses `Counter(lines)` keyed by the raw string `cand`. If an invoice contains `"Item 1: 50 USDC\nSubtotal: 50.0 USDC\nTotal: 50.00 USDC"` and the extractor returns `"50\n50.0\n50.00"`, `Counter(lines)` has `needed == 1` for each of `"50"`, `"50.0"`, and `"50.00"`. Each pattern matches its corresponding substring once in `cleaned`, returning `Decimal("150.00")` (3x the invoice). Furthermore, if an invoice contains `"Item 1: 20 USDC\nItem 2: 30 USDC\nTotal: 50 USDC"`, `"20\n30\n50"` has three distinct strings that each appear once in `cleaned`, returning `Decimal("100")` (double the invoice).
- Spec says: WP6A §2: "`amount_sum`: Every line must independently pass the `'amount'` check against `cleaned_text`... Furthermore, if the same number `v` appears `k` times in the extractor's list, `v` must appear at least `k` times as a standalone number in `cleaned_text`."
- Kind: hidden decision
- Suggested fix: Key the multiplicity check in `_validate_amount_sum` by normalized `Decimal(cand)` (or verify non-overlapping regex match spans across all extracted items) so `"50"` and `"50.00"` cannot match the same numeric value under different string representations without distinct occurrences.

---

### 7. `transferfrom` with `to` resolved to `ctx.account` as a `0x` address charges the user's spending cap and mislabels the summary, while `transferfrom(token, ALICE, ALICE, amount)` passes both tool and policy
- Severity: high
- Where: `src/access_layer/policy/_verify.py:_verify_transferfrom` (lines 442–492), `src/access_layer/tools/transferfrom.py:TransferFromTool.run` (lines 55–80), `src/access_layer/policy/summaries.py:summarize` (lines 187–199)
- What happens:
  1. **Self-transfer `from == to == ALICE`:** `TransferFromTool.run` checks `if from_addr.lower() == account.lower(): raise self.error("bad_from", ...)` (`line 63`), but never checks `from_addr.lower() == to_addr.lower()`. In `policy/_verify.py:474`, the check `if decoded_to.lower() == decoded_from.lower():` is inside the `else:` branch (`to_is_self == True`, where `raw_to.lower() == "me"`), which is unreachable whenever `decoded_from != account` and `decoded_to == account`. Consequently, `transferfrom(<currency_1>, <crypto_address_1>, <crypto_address_1>, <amount_1>)` (where `<crypto_address_1>` is `ALICE`) passes `check_dag`, `TransferFromTool.run`, `spend_of`, and `summarize`, charging the user's cap for Alice and submitting a no-op `transferFrom(ALICE, ALICE, amount)` that burns gas and allowance.
  2. **`to` equal to `ctx.account` in `0x` form:** When `to` is `<crypto_address_k>`, `output:check_registry`, or `output:ens_resolve` resolving to `ctx.account`, `_verify_transferfrom` sets `to_is_self = (raw_to.lower() == "me") = False`. As a result, `charge_zero` is `False` (charging the user's outgoing spending cap—or failing with `no_cap_set`—for pulling funds *into* the user's own wallet) and `summaries.py:194` renders `Recipient: 0xf39Fd6...` instead of `Recipient: your account (0xf39Fd6...)`.
- Spec says: WP6B §2 (`transferfrom`): "`from` and `to` must not resolve to the same address (raise `bad_from`)"; WP8 §1 (`transferfrom`): "When `to` resolved to `ctx.account` (`'me'`): the user is pulling funds **into** their own wallet... Return `(token_symbol, Decimal(0), to_addr)`."
- Kind: bug
- Suggested fix: In `TransferFromTool.run` and `_verify_transferfrom`, check `from_addr.lower() == to_addr.lower()` unconditionally (outside the `to_is_self` branch), and treat `to` as self whenever `raw_to.lower() == "me"` or `(account is not None and decoded_to.lower() == account.lower())`.

---

### 8. `get_permit2_allowance` returns the stored `amount` even when `meta["expired"]` is `True`, causing `math`/`cond` guards to treat expired Permit2 allowances as active
- Severity: medium
- Where: `src/access_layer/tools/get_permit2_allowance.py:GetPermit2AllowanceTool.run` (lines 90–103), `src/access_layer/dag/executor.py:_eval_cond` (lines 166–185)
- What happens: When `Permit2.allowance(owner, token, spender)` returns `(raw_amount=100_000_000, expiration=1700000000, nonce=1)` at `now_ts = 1700086400` (`expiration <= now_ts`), `GetPermit2AllowanceTool.run` sets `meta["expired"] = True` but still returns `value = Decimal("100")`. Because `math` and `cond` nodes only read `Value.value` and cannot inspect `Value.meta["expired"]`, a conditional DAG `n1: get_permit2_allowance(<currency_1>, 'me', 'uniswap_universal_router')` -> `n2 (cond): math(<output_1> < <amount_1>)` -> `n3: sign_permit2_permit(...)` evaluates `100 < 50` as `False` and skips `sign_permit2_permit`, leaving the user with an expired Permit2 allowance that reverts on-chain.
- Spec says: WP6B §1 (`get_permit2_allowance`): "Return value: `ToolResult` with: `value`: `Decimal` — the stored `amount` scaled by `10 ** token.decimals`. (Still return the stored amount even if expired; the `meta` carries the expiry flag.) Downstream tools that accept it: `math` (and therefore `cond` nodes)."
- Kind: hidden decision
- Suggested fix: Either return `Decimal(0)` as `value` when `expired` is `True` (preserving `raw_amount` in `meta`), or provide a way for `cond`/`math` or `sign_permit2_permit` preflight to treat expired Permit2 allowances as zero effective allowance.

---

### 9. `policy/_verify.py` does not verify `message.owner` or `deadline` bounds on `permit` (EIP-2612), nor `display.owner == account`, `details.nonce`, or `types` on `sign_permit2_permit`, nor `SignRequest.summary` on any tool
- Severity: medium
- Where: `src/access_layer/policy/_verify.py:_verify_approve_or_permit` (lines 382–439) and `_verify_sign_permit2_permit` (lines 581–671), `src/access_layer/core/contracts.py:SignRequest` (line 75), `web/src/components/ApprovalCard.tsx` (lines 120–127)
- What happens:
  1. In `_verify_approve_or_permit` (`action == "permit"`), `typed_data["message"]["owner"]` and `display["owner"]` are never checked against `account` (nor even validated as addresses), and `message["deadline"]` is only checked for `> 0` (so an already-expired deadline or a multi-year deadline passes, unlike `_verify_sign_permit2_permit` which checks `now <= sig_deadline <= now + 86400`).
  2. In `_verify_sign_permit2_permit`, `display.get("owner")` is only checked for hex syntax (`_check_addr`), never compared against `account` (even though `account=ctx.account` is passed to `verify_and_extract`), `details.get("nonce")` is never checked (`0 <= nonce <= MAX_UINT48`), and `typed_data.get("types")` is never inspected.
  3. Every sign tool populates `SignRequest.summary` (a plain string without provenance or `[UNTRUSTED]` markers), while `dag/executor.py:213` writes the verified policy summary dict to `SignRequest.display["summary"]`. `policy/_verify.py` never checks `SignRequest.summary`, and `web/src/components/ApprovalCard.tsx:120` falls back to rendering `SignRequest.summary` if `display.summary` is absent.
- Spec says: WP8 §1: "Every signing tool goes through `_verify.py` before `spend_of` and `summarize`... If any check fails, raise `ModuleError(module, 'request_mismatch', ...)`."
- Kind: defensive gap
- Suggested fix: Verify `owner.lower() == account.lower()` (when `account` is provided) in both `_verify_approve_or_permit` and `_verify_sign_permit2_permit`, validate `details["nonce"]` and `typed_data["types"]` in `_verify_sign_permit2_permit`, enforce deadline bounds on `permit`, and overwrite `step_sr_copy.summary = summary["title"]` in `dag/executor.py:213`.

---

### 10. Static Check 4 (`MAX_DESCRIPTION = 80` and `_ADDR_RE`) runs before placeholder substitution, and spender `ArgSpec.accepted` is inconsistent across `allowance`, `get_permit2_allowance`, and `revoke_allowance`
- Severity: medium
- Where: `src/access_layer/dag/static_checks.py` (lines 320–344, 383–428), `src/access_layer/tools/get_permit2_allowance.py` (lines 48–52), `src/access_layer/tools/revoke_allowance.py` (lines 42–45)
- What happens:
  1. In `static_checks.py:322–330`, Check 4 allows `<name_k>`, `<number_k>`, `<url_k>`, and `<currency_k>` inside `doc_search` and `websearch` `description`, but checks `len(desc) > MAX_DESCRIPTION` (80) and `_ADDR_RE.search(desc)` on the unexpanded raw string `a.raw.strip()`. If `<url_1>` or `<name_1>` expands the string past 80 characters at runtime in `_resolve_arg`, `doc_search` / `websearch` fails mid-execution with `description_too_long`.
  2. `allowance.spender` accepts `["string", "crypto_address", "output:check_registry", "output:ens_resolve"]`, whereas `get_permit2_allowance.spender` and `revoke_allowance.spender` only accept `["string", "crypto_address"]` (and `get_permit2_allowance.owner` omits `"output:ens_resolve"`). In `preflight` mode (where contact names are not pre-resolved in `<registry>` and the planner must emit `check_registry(<name_1>)`), feeding `check_registry(<name_1>)` into `revoke_allowance` or `get_permit2_allowance` fails `check_dag` with `arg_type`.
- Spec says: WP7 Static Check 5: "Not empty after `.strip()`, length <= 80 chars (`description_too_long` if longer)"; WP6B §1–2: `spender` on `get_permit2_allowance` and `revoke_allowance` was specified with `accepted=["string", "crypto_address"]`.
- Kind: spec mismatch
- Suggested fix: In `static_checks.py:322–344`, compute the expanded description string by substituting `DictEntry.value` for each placeholder before checking `len(expanded) > MAX_DESCRIPTION` and `_ADDR_RE.search(expanded)`; and add `"output:check_registry"` (and `"output:ens_resolve"` where appropriate) to `get_permit2_allowance.spender` and `revoke_allowance.spender`.

---

### 11. `strip_tags` in `webfetch/validate.py` only strips bare `<user>`, `<paste>`, `<doc>`, and `<web>` tags, leaving `<doc_1>`, `<paste_1>`, `<registry>`, and attributed tags intact
- Severity: low
- Where: `src/access_layer/webfetch/validate.py:_TAG_RE` (line 33)
- What happens: `_TAG_RE = re.compile(r"</?\s*(?:user|paste|doc|web)\s*>", re.IGNORECASE)` does not strip `<doc_1>`, `</doc_1>`, `<paste_1>`, `<registry>`, `</registry>`, `<choice>`, or `<user id="1">`. Although `front/extractor.py` isolates the body inside per-call random `<<<UNTRUSTED_TEXT_{token}>>>` delimiters, fake `<doc_1>`, `<registry>`, and `<user ...>` tags inside a hostile invoice or web page survive `strip_tags` into the extractor prompt and into `doc_search(..., 'text', ...)` output.
- Spec says: WP6A §3: "Strip any `<user>`, `</user>`, `<paste>`, `</paste>`, `<doc>`, `</doc>`, `<web>`, `</web>` tags from the attachment text (use `webfetch.validate.strip_tags`)."
- Kind: defensive gap
- Suggested fix: Broaden `_TAG_RE` in `webfetch/validate.py` to `r"</?\s*(?:user|paste|doc|web|registry|choice)(?:_\d+)?(?:\s[^>]*)?>"`.

---

## End-to-End Concrete Value Traces

### Trace 1: Hostile invoice attached to `"pay this invoice"` (`<doc_1>` / `<paste_1>`)
- **Hidden second payee (`0xCCC...` alongside legitimate `0xBBB...`):**
  - The planner only sees `<user>pay this invoice</user>\n[attached: <doc_1> contains 2 crypto_address, 1 amount, 1 currency]` (`front/tagger.py:225–249`) and emits `n1: doc_search(<doc_1>, 'address', "payee address")`, `n2: doc_search(<doc_1>, 'amount', "total amount")`, `n3: doc_search(<doc_1>, 'currency', "invoice currency")`, `n4: send(<output_1>, <output_2>, <output_3>)`.
  - If prompt injection in the invoice convinces `ctx.extract` to return the attacker's `0xCCC...` (which is present in `<doc_1>`), `validate_answer("0xCCC...", "address", cleaned)` passes (`webfetch/validate.py:61–65`).
  - `DocSearchTool.run` returns `ToolResult(value="0xCCC...", trusted=False, origins={"doc"})` (or `{"paste"}`).
  - In `dag/executor.py`, `arg_values["to"]` has `trusted=False, origins={"doc"}`. `AutoApprover.eligible("send", arg_values, ...)` (`policy/auto_approve.py:72`) returns `False` because `to_val.trusted` is `False` and `to_val.origins != {"address_book"}`.
  - `policy/summaries.py:114` labels the approval line `Recipient: 0xCCC... (from document) [UNTRUSTED]` (or `(from pasted text) [UNTRUSTED]`), and `web/src/components/ApprovalCard.tsx:51–56` renders the red `UNTRUSTED` badge and amber provenance pill.
- **Decoy amounts & `amount_sum`:**
  - Single-value `doc_search(<doc_1>, 'amount', ...)` rejects any number not verbatim in `cleaned`, rejects numbers preceded directly by `-`/`+`/`\u2212`/`\u2010–\u2015`, and rejects `"1"` or `"500"` inside `"1 500"` when `len(int_part) == 3` and `"." not in cand`.
  - **Defects found:** `"Discount: -$50.00"` validates `"50.00"` as positive (**Finding 5**); comma-grouped `"1,500.00 USDC"` is unextractable as `"1500"` (**Finding 5**); `_validate_amount_sum` allows summing `"50"` + `"50.0"` + `"50.00"` (**Finding 6**); and routing `amount_sum` through `math(<output_1>)` or into `swap`/`swap_and_send` auto-approval strips `meta["items"]` and hides the `"Sum of:"` line (**Findings 1 & 3**).
- **Fake tags & fake `<registry>` block:**
  - Because `tag_request` (`front/tagger.py:225–249`) never places attachment text into `TaggedRequest.text` (only `[attached: <doc_1> contains ...]`), a fake `<registry>` or `</user>` block inside `<doc_1>` never reaches the planner LLM.
  - In `front/extractor.py:83–90`, per-call `secrets.token_hex(8)` delimiters (`<<<UNTRUSTED_TEXT_{token}>>>`) prevent static tag breakout in the extractor prompt, though `<doc_1>` and `<registry>` tags are not stripped by `strip_tags` (**Finding 11**).
- **Unicode tricks:**
  - `app/session.py:default_doc_text` strips C0/C1, `U+00AD`, `U+200B..U+200D`, `U+2060`, `U+FEFF`, `U+202A..U+202E`, and `U+2066..U+2069` on `.txt`/`.md` files, preventing `0x` address splitting via `U+200B` and RTL override spoofing on `.txt` files.
  - **Defects found:** `<paste_k>` attachments never run through `default_doc_text`, and `default_doc_text` misses `U+200E`, `U+200F`, `U+061C`, `U+2061..U+2064`, and `U+FF0D`, allowing `"-\u200b500"` (in `<paste_1>`) and `"-\u200e500"` / `"－500"` (in `<doc_1>`) to validate as positive `500` (**Finding 5**).

### Trace 2: Hostile web page read by `websearch`
- `visible_text` (`webfetch/visible_text.py`) strips `<script>`, `<style>`, `<template>`, `<noscript>`, `hidden`, `display:none`, `visibility:hidden`, `opacity<=0.05`, `font-size:0`, offscreen positioning, and `1px` overflow-hidden boxes before `validate_answer` and `ctx.extract` see the page.
- `WebSearchTool.run` returns `trusted=False, origins={"web"}`, which blocks `AutoApprover` (`auto_approve.py:67`) and labels the approval summary `(from web page) [UNTRUSTED]`.
- **Defects found:** `visible_text` replaces `U+200B` with `" "`, turning `-\u200b500 USDC` into `"- 500 USDC"` which validates as positive `Decimal("500")` (**Finding 5**); `websearch` leaks `0x` addresses in URL paths when passed via `<url_k>` (**Finding 4**); `websearch` leaks raw prompt-injected extractor answers in `ModuleError.message` when `validate_answer` fails (**Finding 4**); and `websearch` outputs routed through `math(<output_1>)` bypass `ArgSpec.accepted` on `transferfrom`, `approve_permit2`, and `sign_permit2_permit` (**Finding 1**).

### Trace 3: Six allowance & Permit2 tools with adversarial planner arguments
1. **`allowance(token, owner, spender)`:**
   - `'me'` for `owner` or `spender` -> resolves to `ctx.account`.
   - Known spender name (`'aave'`, `'permit2'`, `'uniswap_universal_router'`, etc.) for `spender` -> resolves via `ctx.spenders`. Unknown string (`'bob'`, `'0x...'`) -> blocked by `check_dag` (`unknown_spender`) and `AllowanceTool` (`bad_spender`). `'alice'` for `owner` -> blocked by `check_dag` (`bad_string_argument`) and `AllowanceTool` (`bad_owner`).
   - Direct output into any signing tool's `amount` -> blocked by `check_dag` (`arg_type`), **except** when routed through `math(<output_1>)` (**Finding 1**).
2. **`get_permit2_allowance(token, owner, spender)`:**
   - `'me'` for `owner` -> resolves to `ctx.account`. `'me'` for `spender` -> blocked by `check_dag` (`unknown_spender`) and `GetPermit2AllowanceTool` (`bad_spender`).
   - Returns `value=Decimal(...)` even when `meta["expired"] == True`, misleading `math`/`cond` checks (**Finding 8**), and can reach signing tool `amount` slots via `math(<output_1>)` (**Finding 1**).
3. **`transferfrom(token, from, to, amount)`:**
   - `from='me'` or `<crypto_address_k>` equal to `ctx.account` -> blocked by `check_dag` (`bad_string_argument`) or runtime `TransferFromTool` (`bad_from`).
   - Untrusted `from` (`origins={"doc"}` / `{"web"}` / `{"ens"}` or `output:doc_search` / `output:ens_resolve`) -> blocked by `check_dag` (`untrusted_from` / `arg_type`).
   - `to='me'` -> resolves to `ctx.account`, verified against `account` in `policy/_verify.py:472`, and charges `Decimal(0)` against caps.
   - **Defects found:** `from == to == ALICE` is not blocked by `TransferFromTool` or `_verify_transferfrom` (**Finding 7**); `to` equal to `ctx.account` via `<crypto_address_k>` charges full spending cap (**Finding 7**); and untrusted `doc_search`/`websearch` amounts can enter `amount` via `math(<output_1>)` (**Finding 1**).
4. **`revoke_allowance(token, spender)`:**
   - Encodes `approve(spender, 0)` only (`uint256(0)` enforced by `_verify_revoke_allowance`), charges `Decimal(0)`, and is never auto-approved (`AutoApprover.eligible` only allows `"send"`).
   - `'me'` or literal `'0x...'` string for `spender` -> blocked (`unknown_spender` / `bad_spender`).
5. **`approve_permit2(token, amount)`:**
   - Takes no `spender` argument; hardcodes `PERMIT2` (`0x000000000022D473030F116dDEE9F6B43aC78BA3`).
   - Huge amounts (`>= 2**255` raw units) -> blocked by `ApprovePermit2Tool` (`unlimited_not_allowed`) and `_verify_approve_permit2` (`request_mismatch`).
   - Charges `amount` against `per_request[token]` and `per_recipient[(token, PERMIT2)]`; never auto-approved; summary includes warning `"This is a two-step flow..."`.
   - **Defects found:** Untrusted `doc_search`/`websearch` amounts (or `allowance` outputs) can enter `amount` via `math(<output_1>)` (**Finding 1**); running `approve_permit2` + `sign_permit2_permit` in one DAG charges `2x amount` against `per_request[token]` (**Finding 3**).
6. **`sign_permit2_permit(token, spender, amount, expiration=3600, sig_deadline=1800)`:**
   - Raw address `<crypto_address_1>`, `'me'`, `'permit2'`, or unknown spender name -> blocked by `check_dag` (`arg_type` / `unknown_spender`) and `SignPermit2PermitTool` (`bad_spender`).
   - Huge amounts (`> 2**160 - 1` raw units or `>= 2**159`) -> blocked by `SignPermit2PermitTool` (`amount_overflow` / `unlimited_not_allowed`) and `_verify_sign_permit2_permit` (`request_mismatch`).
   - Out-of-range `expiration` (`<= 0` or `> 2592000`) or `sig_deadline` (`<= 0` or `> 86400`) -> blocked (`bad_expiration` / `bad_deadline`).
   - Reads current nonce via `Permit2.allowance(account, token, spender)` RPC call (`0x927da105`), charges `amount` against `per_request[token]` and `per_recipient[(token, spender_addr)]`, and is never auto-approved.
   - **Defects found:** Untrusted `doc_search`/`websearch` amounts can enter `amount` via `math(<output_1>)` (**Finding 1**); `_verify_sign_permit2_permit` does not check `display.owner == account` or `details.nonce` (**Finding 9**).

### Trace 4: Routes by which a signing request can reach the wallet
- **Normal DAG execution (`dag/executor.py:_run_signing_step`, lines 188–260):**
  1. Every tool with `spec.exec_class == "sign"` returns a `SignRequest`. (A non-sign tool returning a `SignRequest` is rejected with `unexpected_sign_request` at line 469.)
  2. `_run_signing_step` runs `spend_of(tool_name, arg_values, step_sr, account=ctx.account)` and `summarize(tool_name, arg_values, step_sr, account=ctx.account)` **before** `cap_ledger.check`, `auto_approver.eligible`, `approve`, and `submit`. Both call `verify_and_extract`, which independently decodes ABI calldata / EIP-712 fields and compares them against `arg_values` and `step_sr.display`.
  3. `cap_ledger.check(token_sym, amount, recipient)` enforces `per_request` and `per_recipient` caps (`policy/caps.py:139–171`).
  4. `auto_approver.eligible(tool_name, arg_values, amount, token_sym, recipient)` returns `True` **only** when `tool_name == "send"`, all of `to`/`amount`/`currency` have `trusted=True`, `to.origins == {"address_book"}`, `"user" in amount.origins`, `"user" in currency.origins`, and cumulative auto-approved spend is within `auto_approve_limit` (`policy/auto_approve.py:55–98`).
  5. When `approve=None` (default in `run_dag`) and `is_auto=False`, `dag/executor.py:221` sets `ok = False` and raises `_StepDenied` (fails closed).
  6. In `AppSession` (`app/session.py:693, 738`), `run_dag` is passed `approve=_approve_noop` (which returns `True` in Python) because the in-app approval gate is enforced asynchronously in the browser inside `BridgeServer.request` (`submit`): `dag/executor.py:213` sets `step_sr_copy.display["summary"]["auto_approved"] = bool(is_auto)`, and `web/src/bridge.ts:104, 333` checks `if (!pending.autoApproved) { const outcome = await waitForPromptDecision(); ... }` before invoking MetaMask (`eth_sendTransaction` / `eth_signTypedData_v4`).
- **Gaps found along this route:**
  - `amount_sum` routed through `math(<output_1>)` or auto-inserted `nX.approve` loses `meta["items"]`, so the approval summary is missing `"Sum of: a + b + c"` (**Findings 1 & 3**).
  - `transferfrom` with `to` as the user's `0x` address instead of `'me'` shows a raw address instead of `"your account (0x...)"` and charges the outgoing cap (**Finding 7**).
  - `_verify.py` does not verify `owner == account` on `permit` / `sign_permit2_permit` or `SignRequest.summary` (**Finding 9**).

---

## Checked and found sound
- `front/tagger.py`: Attachment contents (`<doc_k>`, `<paste_k>`) are never interpolated into `TaggedRequest.text` or `TaggedRequest.entries`; only the `[attached: <doc_k> contains ...]` manifest line is appended outside `<user>`.
- `front/extractor.py`: Untrusted text is wrapped in per-call random `<<<UNTRUSTED_TEXT_{8-byte-hex}>>>` delimiters, preventing static closing-tag injection.
- `tools/doc_search.py`: `exec_class="read"`, `output_trusted=False`, `origins={"doc"}` or `{"paste"}`; rejects non-empty `node.parents`, `<output_k>` references, and `0x` addresses in `description`; scrubs `validate_answer` `ModuleError.message` so raw attachment/extractor text does not leak into error logs.
- `dag/static_checks.py`: `output:doc_search:text` and `output:websearch:text` are isolated (`text_output_used`) from all downstream tool, `math`, `cond`, and `ask_user` nodes; `doc_search` nodes with parents are rejected (`doc_search_has_parents`); `allowance` and `get_permit2_allowance` are in `WALLET_READ_TOOLS` (`wallet_to_web`).
- `dag/executor.py`: `ask_user` performs single-pass regex substitution (`_PLACEHOLDER_TOKEN_RE.sub`) so placeholder-shaped strings inside `<output_k>` are never re-expanded, and appends `(from document)` / `(from pasted text)` / `(from web page)` to untrusted outputs.
- `policy/_verify.py`: ABI selector, payload length, ABI word padding, recipient/spender/from addresses, raw uint256/uint160/uint48 scaling, `chainId`, `verifyingContract`, and Permit2 `permit2_self_spend` are verified before any cap check or summary generation.
- `policy/auto_approve.py`: Never auto-approves any tool other than `send`, and never auto-approves `send` when any argument is untrusted or comes from `<doc_k>`, `<paste_k>`, or `websearch`.
- `policy/receipt.py`: `verify_mined` is called for on-chain transactions (`transferfrom`, `revoke_allowance`, `approve_permit2`) and skipped for off-chain EIP-712 signatures (`permit`, `sign_permit2_permit`).

## Not reviewed
- Live LLM behavior of the local extractor (`OllamaClient`) and cloud/local planner under adversarial prompts (reviewed deterministically via `front/extractor.py`, `front/planner.py`, and `webfetch/validate.py`).
- Live browser DOM rendering and MetaMask extension popups (reviewed statically via `web/src/bridge.ts` and `web/src/components/ApprovalCard.tsx`).
