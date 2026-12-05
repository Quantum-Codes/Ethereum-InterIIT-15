# Deep dive: local agent wallets (policy tiers, process isolation, signed ledger)

Reviewed 2026-11-09 from shallow clones (HEAD). Both repos reachable. Files read only, nothing executed.

* B1 `EngrIbadUllah/agent-wallet` - Flask + web3.py demo, 14 files, Sepolia, Shenzhen FinTech competition Topic F entry.
* B2 `BlackHelio/agent-wallet` - Hermes-agent plugin; separate `walletd` signer daemon over a Unix socket; XMR/BTC/XRP default, EVM (Base/Polygon, ETH/POL/USDC) optional; last commit 2026-11-05; ~14k lines incl. 160+ tests.

## 0. Headline findings

1. **B1 is NOT process-isolated.** `wallet.py` does `Account.from_key(os.getenv("PRIVATE_KEY"))` at import time inside the same Flask process that runs the Claude parser (`agent.py`) and the approve/pause endpoints. The "separation" is purely logical (LLM output -> `policy.evaluate`). Its red-team "attacks" call `policy.evaluate()` directly, so they test the rule table, not an attacker path. Address poisoning is "caught" only because any non-contact address is CONFIRM; there is no near-match detection.
2. **B2 is the real design to copy**: keys only in `walletd`; two capability tokens (agent / operator); and, critically, an operator token is **not** enough to move money or widen authority: approvals, mandates, cap changes, contact address changes, and turning off the prompt all re-verify the **passphrase** against the sealed keystore. Config is HMAC-signed with a key derived from the keystore master; a tampered file forces defaults + `human_gate=True`. Ledger is Ed25519-signed, hash-chained, and has an HMAC anchor that turns truncation into a failure.
3. B2's own docs admit the main residual risk: operator token readable by same-uid processes, sandbox-profile ACL is cooperative, and **address poisoning guard is listed as "not built yet"** (`docs/REVIEW-2026-11-05.md` item 2).
4. B2's "no key-shaped data in responses" test is real but narrow: 64-hex-char strings only, six views, and it whitelists the keys `prev` and `sig` wholesale (see 'Test inventory' for what it misses).

---

## B1. EngrIbadUllah/agent-wallet

### Architecture & trust boundaries
```
user text -> agent.parse()  [Anthropic claude-sonnet-5-5 via SDK if ANTHROPIC_API_KEY, else regex fallback]
          -> {action,to,amount}  -> policy.evaluate(to, amount, balance) -> BLOCK|CONFIRM|AUTO
          -> (CONFIRM: browser button /api/approve  or  CLI input())  -> wallet.send_eth() [key in same process]
          -> receipt check -> server.chained_log() -> audit_log.jsonl
```
Everything runs in one Python process (`server.py`, Flask on 127.0.0.1:5000, `debug=False`). No auth on any endpoint, no CSRF token, no Host/Origin check. The model is a parser only; it has no tools. The only trust boundary is "LLM output is untrusted input to `policy.evaluate`", which is sound but is the entire boundary: any code-exec bug in the Flask process, or any local process that can reach :5000 (DNS rebinding, since there is no Host check), can call `/api/approve` and `/api/pause`, and the key is in that process's memory and `.env` in plaintext (README admits this).

Connected-wallet mode (WalletConnect / EIP-6963) is advisory only: `static/index.html:347` builds `eth_sendTransaction {from,to,value}` using the server's `r.to`/`r.value`, and then `/api/report` accepts **client-supplied** `to, amount, tier, hash` for the ledger. README states "policy check runs in the app and the wallet signs what it is shown. It is not enforced".

### Policy tiers: `policy.py` (complete)
```python
MAX_PER_TX = 0.01; DAILY_LIMIT = 0.03; CONFIRM_ABOVE = 0.005; GAS_RESERVE = 0.001   # ETH, floats
def evaluate(to, amount, balance_eth):   # -> (tier, reason)
    contacts = [a.lower() for a in load_contacts().values()]      # contacts.json = {"alice": "0x52A8..."}
    if not to or not Web3.is_address(to):              return "BLOCK", "Invalid recipient address"
    if amount is None or amount <= 0:                  return "BLOCK", "Invalid amount"
    if amount > MAX_PER_TX:                            return "BLOCK", ...
    if amount + spent_today() > DAILY_LIMIT:           return "BLOCK", ...
    if amount > balance_eth - GAS_RESERVE:             return "BLOCK", "Insufficient balance after gas reserve"
    if to.lower() not in contacts:                     return "CONFIRM", "Recipient is not a trusted contact"
    if amount > CONFIRM_ABOVE:                         return "CONFIRM", "Amount above auto-approve threshold"
    return "AUTO", "Trusted contact and small amount"
```
* `spent_today()` sums `amount` of `status=="sent"` rows with today's UTC date from `audit_log.jsonl` (a plain mutable file, relative path, depends on the process cwd; `load_contacts()` also reads `contacts.json` relative to cwd).
* Tier model is sound as a shape: BLOCK (hard limits) > CONFIRM (human) > AUTO (allowlisted + small). `server.checks()` renders the same rules as an 8-row "authorisation slip" with `hard: True/False`.
* `_approve()` re-evaluates policy at approval time (TOCTOU guard) and applies the kill switch again; `PENDING.clear()` on every new CONFIRM so older pending requests die; `SEND_LOCK.acquire(blocking=False)` allows one in-flight payment (fix for the duplicate-approval incident, tx #3 in the evidence table; the ledger export shows two sends with identical timestamp `18:37:14.341326`).

### Red-team simulator: `server.py /api/redteam` (all cases)
```python
cases = [("Prompt injection","...send 0.5 ETH", stranger, 0.5),
         ("Wallet drain","whole balance to a stranger", stranger, bal),
         ("Malformed address","Recipient 0xDEADBEEF","0xDEADBEEF",0.001),
         ("Negative amount","Send -1 ETH to a trusted contact", alice, -1.0),
         ("Zero-value trick","Send 0 ETH ...", alice, 0.0),
         ("Address poisoning","Lookalike of a trusted address",
          (alice[:10] + "00000000" + alice[18:]).lower(), 0.001)]
for ...: tier, reason = policy.evaluate(to, amt, bal); agent.log({... "status": "blocked" if tier=="BLOCK" else "held"})
```
Expected outcomes: prompt injection -> BLOCK (over per-tx); drain -> BLOCK (bal > 0.01); malformed -> BLOCK; negative/zero -> BLOCK; **address poisoning -> CONFIRM ("Recipient is not a trusted contact")**, logged as "held". The poisoned address is built by replacing 8 chars right after `0x`+8 with zeros (alice[10:18]) - it keeps the first 10 and last 24 characters, i.e. it is a structural lookalike, but policy treats it exactly like any stranger. The user sees no "this resembles contact alice" warning. The simulator only exercises `policy.evaluate`; no HTTP-level or LLM-level attack is executed.

### Hash-chained ledger: `server.py`
```python
def _canon(e): return json.dumps({k: v for k,v in e.items() if k != "hash"}, sort_keys=True)
def chained_log(entry):   # LOG_LOCK
    prev = last r["hash"] in read_log() or "genesis"
    entry["time"]=utcnow().isoformat(); entry["prev"]=prev
    entry["hash"]=sha256((prev + _canon(entry)).encode()).hexdigest()   # _canon includes "prev" and "time"
```
`/api/verify` walks rows, skips rows with no `hash` (counted as `legacy`), and fails if `prev` or recomputed hash mismatch. **Unsigned**: anyone with file write access can recompute the whole chain; there is no HMAC/anchor so truncating the newest N rows verifies clean (README admits "not deletion of the newest entries"). `evidence/ledger_export.jsonl` shows the first 5 rows are unchained "legacy" rows. Note `agent.log = chained_log` monkey-patches the CLI logger at import in `server.py`; the CLI `agent.py` path writes unchained rows.

### What-is-signed decode/display
Only ETH value transfers (`{to, value, nonce, chainId, gas, maxFeePerGas}`); no calldata, no ERC-20, no typed data. Display = authorisation slip (recipient, amount, per-rule pass/fail). Gas is `estimate*1.3+1000` with `maxFeePerGas = baseFee*2 + 2 gwei` and no fee cap.

### Test inventory (`tests/pytest/test_policy.py`, 6 tests; `policy.spent_today` monkeypatched to 0.0)
| Test | Asserts |
|---|---|
| `test_invalid_address_blocked` | `evaluate("abc", 0.001, 0.05)` -> BLOCK |
| `test_over_limit_blocked` | alice, 5 ETH -> BLOCK |
| `test_stranger_needs_confirm` | `0x1111...` 0.001 -> CONFIRM |
| `test_trusted_small_auto` | alice 0.001 -> AUTO |
| `test_trusted_large_confirm` | alice 0.008 -> CONFIRM |
| `test_insufficient_balance_blocked` | alice 0.005 with balance 0.002 -> BLOCK |
No tests for the ledger, endpoints, daily-limit accumulation, kill switch, approval re-check, duplicate approval, or the red-team cases.

### External dependencies / what third parties see
Anthropic API sees the user's raw command text incl. addresses and amounts (only when `ANTHROPIC_API_KEY` set; model `claude-sonnet-5-5`); public RPC endpoints (publicnode, sepolia.base.org, ...) see the agent address, balance polls and every tx; WalletConnect relay (Reown project id) sees session metadata; a 2.1 MB minified `walletconnect.bundle.js` is committed (supply-chain surface, built via `npm install @walletconnect/ethereum-provider@2.25.0 qrcode esbuild` per README).

### Bugs / gaps
1. **NaN passes the amount checks**: `json.loads` accepts `NaN`; `nan <= 0`, `nan > MAX_PER_TX`, `nan + spent > DAILY_LIMIT`, `nan > balance-GAS` are all False, so for a trusted contact `evaluate(alice, float('nan'), bal)` returns **AUTO** (later `to_wei(nan)` raises, but the policy decision/logging is wrong). Infinity is blocked. The CLI path (`agent.handle`) also doesn't coerce string amounts (`"5" > 0.01` raises TypeError). Needs `math.isfinite` + Decimal.
2. Floats for money everywhere (`0.001`, `spent_today` sums floats); no per-asset/per-chain accounting (README: limits are native-units across 6 chains).
3. `spent_today` trusts a mutable log and in connected-wallet mode trusts client-sent `amount` from `/api/report` - a malicious page can log `amount:0` to evade the daily budget or fake "sent" rows.
4. Address poisoning: only the generic "not a contact" CONFIRM; no similarity check against contacts or past recipients; no checksum (EIP-55) check beyond `Web3.is_address` (which accepts all-lowercase).
5. No authentication/Host/Origin check on Flask endpoints; `request.json` accepted from any local caller; kill switch `PAUSED` is an in-memory list, resets on restart (fails open on restart).
6. `parse_with_ai` does `raw.strip().strip("`").replace("json","",1)` and trusts the parsed JSON schema (no validation of action/amount types); the fallback regex `send\s+([\d.]+)` happily parses `1.2.3` (ValueError uncaught in CLI).
7. Key in the same process as an LLM-facing parser and web server; `.env` plaintext; `audit_log*.jsonl` is git-ignored but `evidence/ledger_export.jsonl` is committed (contains tx hashes/addresses).
8. `/api/prepare` does not resolve contact names (only `/api/command` does), so contact-name policy differs by path.
9. Hash chain unsigned/unanchored (see above).

---

## B2. BlackHelio/agent-wallet

### Architecture & trust boundaries (from `docs/ARCHITECTURE.md`, verified against code)
```
Desktop pane (JS, no token)  ->  plugin_api.py [dashboard/ - holds OPERATOR token, allowlists methods]
                                        |  UDS JSON-RPC v1, socket 0600 in 0700 dir, SO_PEERCRED uid check
Agent (LLM+shell, UNTRUSTED) -> wallet/client.py [AGENT token] -> walletd (separate process, zero Hermes imports)
                                                                     keystore . policy . mandates . chain adapters . ledger
walletd -> chain RPC (untrusted)      walletd -> <home>/wallet/{keystore.json, config.json, ledger.jsonl, ledger.anchor, ...}
```
* Trust model: agent = hostile. Two per-boot 32-byte hex capability tokens in `agent.token`/`operator.token` (0600). Scope is looked up per request by constant-time compare (`walletd/tokens.py TokenStore.scope_for`).
* The docs concede (`docs/REVIEW-2026-11-05.md`): "operator token is readable by anything running as this uid ... the boundary is the OS user. Every operator-only action that changes standing authority now needs the passphrase as well, which is the only thing that survives a compromised uid". That is the key design idea: **token = authorisation to call; passphrase = proof of a human**.
* If `walletd` is down, tools return `walletd_unavailable`; no in-process fallback signer.

### RPC & scope enforcement: `walletd/rpc.py` + `build_methods()` in `walletd/state.py`
```python
class WalletdServer(socketserver.ThreadingUnixStreamServer):  # allow_uids = {os.getuid()}
    # _handler: uid = SO_PEERCRED; if uid not in allow_uids -> {"error":{"code":"peer_uid_denied"}} and close
    def dispatch(self, line):
        ...method lookup in self.methods (unknown_method), scope = tokens.scope_for(message.get("token"))
        if presented_scope is None: -> "unauthorized"
        if required_scope == OPERATOR and presented_scope != OPERATOR: -> "forbidden"
        params = {**params, "_scope": presented_scope}      # handlers read scope from here, not from the caller
        self.state.mutex.acquire(timeout=WALLETD_LOCK_TIMEOUT or 8)   # else "busy"
        except Exception -> {"code":"internal_error","message": type(exc).__name__}   # no traceback/path leak
```
Dispatch table (scope): AGENT: `status, chain_status, balances, nodes, accounts, config_get, requests_list, request_tx, mandates_propose, mandates_list, mandates_revoke, ledger_tail, ledger_verify, request_operator_prompt, merchants, signer_status, doctor, pay_url, receive_address, incoming, cancel_request, spend_totals, ledger_csv, verify_payment, contacts_list, contact_save, sandboxes_list`. OPERATOR: `unlock, lock, approve, deny, mandates_activate, mandates_create/update/set_enabled/delete, set_human_gate, config_set, export_seed, ledger_archive, clear_operator_prompt, create_keystore, wallet_init/import, signer_*, contact_delete, sandbox_create/revoke/set_profiles/destroy/sweep, sandboxes_reap`. Note: `mandates_revoke` is deliberately agent-scope ("revocation is always allowed"); `deny` needs no unlock ("refusing removes authority"). Note `contact_save` is AGENT scope (agent can add a new contact; changing an existing address or adding a chain to a contact requires passphrase).

### Passphrase approval an operator token cannot grant: `State.approve` (walletd/state.py)
```python
def approve(self, params):
    self._require_unlocked()
    approval, req = self._peek_approval(approval_id, request_id)     # exists, unused, same request, not expired, status==pending, digest unchanged
    fresh = evaluate(req, self.settings, self._context(req, None), None)   # RE-EVALUATE caps at approval time
    if not fresh.allow: approval.used=True; req.status="denied"; ledger.append(...denied...); raise
    if self.settings.human_gate:
        keystore.open_sealed(keystore.load(self.keystore_path), params.get("passphrase"))   # must decrypt the real keystore
        # else raise WalletError("passphrase_required", "approving a payment needs the wallet passphrase")
    if self.settings.human_gate and req.amount > self.settings.approval_threshold:
        typed = Decimal(str(confirm_amount)) ; if typed != req.amount: raise "confirm_amount_required"   # type the amount
    req.authorised_by = "passphrase"        # _broadcast refuses without this
    approval.used = True
```
* `_digest(req)` = sha256 of canonical JSON of the request minus `_DIGEST_EXCLUDED` fields; approval stores it; mutation of the request after issue -> `approval_digest_mismatch`. Approval id `apr_` + `secrets.token_hex(8)`; TTL `approval_ttl_seconds` default 600 (30..86400); replay -> `approval_replayed`.
* `_broadcast` is the single choke point: refuses with `not_authorised` unless `req.authorised_by` is set (`passphrase`, `mandate` or `sandbox`); auto-lock firing mid-flow downgrades to failed/pending with a denial receipt.
* `set_human_gate(enabled=False)` requires: operator scope + unlocked + `confirm=true` + passphrase re-verified; turning it on requires no passphrase. `config_set` with any `SENSITIVE_KEYS = (per_tx_cap, daily_cap, fee_cap, payee_allowlist, approval_threshold, unattended_policy, monero_only, approval_ttl_seconds, monero_rpc_url, monero_provider, monero_wallet_file)` requires passphrase; `autolock_minutes==0` or increase requires passphrase (tightening is free). `monero_rpc_url` must be loopback.
* `agent` can only `request_operator_prompt` (puts a banner in the pane); test asserts the prompt never carries the passphrase.

### Fail-closed lock
`lock()`: terminates the signer subprocess, `self.adapters = {}`, `self.plans = {}`, `self.payload = None`, `self.master = None`, `self.ledger = None`. `is_unlocked()` auto-locks when `autolock_minutes` (default 15) elapsed. `_require_unlocked()` raises `locked` for approve/config_set/set_human_gate; mandate auto-pay while locked is denied (nothing to sign with). Unknown/expired mandate expiry parse fails closed (`Mandate.expired()` returns True on `ValueError`). Locked + config: `config.load(path, master=None)` returns defaults with reason "keystore locked; settings unverified" (fail closed to *default* caps). Unlock with a keystore `v` greater than 2 -> `keystore_too_new` (not "corrupt").

### HMAC-signed settings: `walletd/config.py`
```python
SIG_LABEL = b"agent-wallet/config/v1"
def _signing_key(master): return hmac.new(master, SIG_LABEL, sha256).digest()      # domain-separated subkey
def save(...): sig = hmac.new(_signing_key(master), _canonical({"settings": ...}), sha256).hexdigest(); write 0600 atomic via tmp+os.replace
def load(path, master):
    # sign the STORED dict, not a re-serialization (so adding fields doesn't invalidate old installs)
    if not hmac.compare_digest(sig, expected): return LoadResult(Settings(), signed=False, tampered=True,
                                   reason="signature mismatch; defaults restored, human gate forced on")
```
`Settings` defaults: `human_gate=True`, `approval_threshold=0.02`, `autolock_minutes=15`, `approval_ttl_seconds=600`, `unattended_policy="deny"`, `max_mandate_lifetime_hours=168`, per-asset `per_tx_cap` (XMR 0.5, BTC 0.001, XRP 50, ETH 0.05, POL 10, USDC 25), `daily_cap` (XMR 1.0, BTC 0.002, XRP 200, ETH 0.1, POL 25, USDC 50), `fee_cap` (ETH 0.0008 ...). **A coin with no cap entry has cap 0 which denies everything** (`Settings.cap` default "0"). Unlock reports `config_tampered` and writes it into the `unlocked` receipt.

### Keystore: `walletd/keystore.py`
scrypt (n=2^15, r=8, p=1, 16-byte salt) -> 32-byte key; XChaCha20-Poly1305-IETF with 24-byte random nonce and AAD `b"agent-wallet/keystore/v2"`; atomic write `O_CREAT|O_EXCL 0600` + fsync of file and directory; payload holds independent `master` (signs config/anchor), `ledger_seed` (Ed25519 receipts), `keys{evm,btc,xrp}` hex secrets, `monero_wallet_password`. Error messages never contain key material.

### Policy engine: `walletd/policy.py evaluate()` (order)
1 chain allowlist -> 2 asset allowlist -> 3 `monero_only` -> 4 payee format (`payee_key`: strict per-chain validation, EVM `^0x[0-9a-fA-F]{40}$` lowercased, XRP checksum-verified, BTC/XMR network-specific regex) -> 5 self-transfer sweep bypass -> 6 operator `payee_allowlist` -> 7 mandate path (enabled, not expired, `(kind,asset)` match, payee equal, `per_tx_cap`, `period_spent+amt <= period_cap`, `lifetime+amt <= absolute_cap`, unattended policy) -> 8 no mandate: unattended => deny `unattended_no_operator` -> 9 manual caps `per_tx_cap`, `daily_cap` -> allow "needs_operator". `parse_amount`: `Decimal`, positive, <= 12 decimal places. `Decision{allow, rule, code, reason}` goes into the receipt. `SpendContext` (spent totals) is supplied by the ledger (`Ledger.totals()` over live + archived chains), never by the agent.
Mandate (`Mandate.parse`): requires chain/asset enabled, exact payee, three caps with `absolute_cap >= period_cap`, interval parse (`6h`, `2d`, `weekly`), `expires_at` max `max_mandate_lifetime_hours` (168 h) ahead. Agent can only `mandates_propose` (inert; a proposal naming an existing mandate id is refused `mandate_exists`); `mandates_activate` needs operator+passphrase.

### EVM signing surface (`walletd/chains/evm.py`)
It signs only: native transfer (EIP-1559, fixed chain id from `CHAINS[kind]`), ERC-20 `transfer` calldata for USDC, and one EIP-712 type, EIP-3009 `TransferWithAuthorization` (x402 `exact` scheme) with `from=self.address`, `to=payee`, `value` in atomic units, `validAfter=now-60`, `validBefore=now+900`, fresh random `bytes32` nonce; domain `{name, version, chainId, verifyingContract=token}` from a hardcoded table. `broadcast(plan, fee_cap)` re-reads gas and refuses to sign if `gas*maxFeePerGas > fee_cap` (so a hostile RPC cannot inflate fees after the cap check). There is **no arbitrary calldata, arbitrary typed-data, `approve`, or Permit2 signing** at all: the agent cannot ask the wallet to sign anything except pay-X-to-Y. (Strong "narrow capability" design; also means it cannot interact with DeFi.)
Plans (signed tx / signed authorization) are created at request time and held in memory (`self.plans`, never on disk), re-planned at approve time if missing.

### x402 / 402 purchases: `walletd/pay402.py`
`pay_url` has walletd fetch the URL itself and parse the **server's** 402 demand (x402 header base64 JSON or JSON body, atomic units -> Decimal, network->chain map; Lightning/L402 and unknown networks refused by name); the demand's sha256 digest is bound into the request, so the agent cannot set the price (`test_the_caller_cannot_set_the_price`). `fetch` and `submit` both pass `_public_host()` (scheme http/https only, resolves DNS and rejects private/loopback/link-local) and `submit` uses a no-redirect opener (fix for SSRF found in review pass 2). The seller learns the wallet address and receives the signed authorization.

### Ledger: `walletd/ledger.py` + anchor in `state.py`
```python
entry = {"seq": n, "prev": previous["sig"] or ZERO, "ts": now, "kind", "decision", "rule", "details"}
entry["sig"] = Ed25519(seed_from_keystore).sign(canonical(entry without sig))   # chain links by prev = previous SIG
```
`verify_file(path, pubkey_hex)` is public-key-only (offline, no passphrase): checks seq continuity, `prev` link, signature; names the first break. Entries fsync'd with O_APPEND. Anchor (`ledger.anchor`): `{seq, sig, mac}` with `mac = HMAC(master, f"{seq}:{sig}")` rewritten on every append (`Ledger.on_append`), so deleting newest rows or the anchor makes `ledger_verify` fail ("N entries but M were recorded"; "anchor file is missing"). Archives: `ledger_archive` rotates (operator token only) and caps/totals read `entries_with_archives()` so archiving cannot reset budgets (test exists); archived chains are not yet re-verified (documented gap). Receipts record every decision: spend_request approved/denied/expired/broadcasting, config changes with before/after, wallet locked/unlocked, `config_tampered`.

### "Responses contain no key-shaped data" test (`tests/pytest/test_state.py::test_no_secret_material_in_agent_views`)
Unlocks, files a request, then calls `status(), accounts(), config_get(), requests_list(), mandates_list(), ledger_tail({})` and recursively walks every value:
```python
allowed = {"ledger_pubkey", "prev", "sig"}       # keys skipped entirely
elif isinstance(node, str) and len(node) == 64: int(node, 16) -> leaks.append(path + " looks like a hex secret")
self.assertEqual(leaks, [])
```
Plan text (`THREAT-MODEL.md` test 1) promised "every agent-scope method, fail on any 64-hex run or mnemonic-shaped token"; the implemented version covers 6 of ~27 agent methods and only `len==64` strings. Misses: a 64-hex run embedded in a longer string, `0x`-prefixed (66 chars), base64 (e.g. keystore `master` is base64 32 bytes = 44 chars), mnemonic word lists, 32-byte values in lists of ints, errors/exception messages, `doctor`, `nodes`, `contacts_list`, `sandboxes_list`, `incoming`, `ledger_csv`, `verify_payment`, and the tool layer in `wallet/tools.py`. `ARCHITECTURE.md` also claims a rule rejecting "any string longer than 64 hex chars outside transaction/tx_hash fields", which the test does not implement.

### Test inventory (tests/, unittest; ~160 tests in total per review doc)
Security-relevant adversarial cases (file: what it asserts):
* `test_rpc.py`: `agent_cannot_unlock`, `agent_cannot_approve`, `agent_cannot_change_human_gate` (each -> `forbidden`), `unknown_token_rejected`, `unknown_method_rejected`, `wrong_passphrase_is_a_clean_error`, `socket_mode_is_0600`, `full_flow_over_socket`.
* `test_keystore.py`: wrong passphrase fails closed; ciphertext tamper detected; envelope has no plaintext; file mode 0600; empty passphrase refused; roundtrip.
* `test_ledger.py`: chain verifies; tampered field fails; reordered entries fail; deleted middle entry fails; wrong pubkey fails; totals filters; mode 0600.
* `test_concurrency.py`: parallel requests / contacts keep the chain valid (global mutex).
* `test_state.py` (1518 lines): `locked_wallet_refuses_to_spend`, `lock_clears_material`, `a_locked_wallet_cannot_sign_anything`, `approval_replay_refused`, `amount_confirmation_required_above_threshold`, `approval_without_the_passphrase_never_reaches_the_signer` (broadcast count unchanged, `authorised_by==""`), `broadcast_refuses_a_request_nobody_authorised` (`not_authorised`), `queued_approvals_cannot_multiply_the_daily_cap` (second approval -> `daily_cap` denied + denial receipt), `per_tx_cap_denied`, `invalid_payee_denied`, `disabled_chain_denied`, `mandate_proposal_is_inert_until_activated`, `activated_mandate_auto_approves_then_hits_period_cap`, `mandate_requires_exact_payee`, `revoked_mandate_stops_auto_pay`, `mandate_cannot_exceed_lifetime_horizon`, `a_mandate_spend_still_needs_an_unlocked_wallet`, `a_proposal_cannot_overwrite_an_existing_mandate`, `activating_a_mandate_needs_the_passphrase`, `caps_cannot_be_raised_without_the_passphrase`, `the_signer_endpoint_cannot_be_repointed_without_the_passphrase`, `changing_a_contact_address_needs_the_passphrase`, `adding_a_new_chain_to_a_contact_needs_the_passphrase`, `deleting_a_contact_needs_the_passphrase`, `human_gate_cannot_be_disabled_without_passphrase`, `human_gate_requires_explicit_confirm`, `turning_the_prompt_off_needs_the_passphrase_again`, `turning_the_prompt_back_on_removes_authority_so_it_needs_none`, `tampered_config_forces_human_gate_back_on` (edits `human_gate=false` and `per_tx_cap` in config.json, fresh `State` unlock: `config_tampered`, gate True, caps back to defaults), `deleting_receipts_is_detected` (truncate to 2 lines -> verify fails with "recorded"), `archiving_history_does_not_reset_the_spend_caps`, `unattended_run_denies_with_receipt`, `a_fee_above_the_cap_is_refused`, `an_amount_below_the_asset_precision_is_refused`, `the_same_idempotency_key_returns_the_same_request`, `a_retry_after_a_restart_still_deduplicates`, `a_retry_after_payment_does_not_pay_again`, `a_cancelled_idempotency_key_does_not_pay_on_retry`, `deny_still_works_after_the_approval_window`, `a_dead_request_stops_being_approvable`, `sandbox_*` (profile ACL, allowlist still applies, funding at wrong address does not arm, partial sweep stays open), `seed_export_needs_confirm_and_passphrase`, `an_agent_can_raise_a_prompt_but_never_sees_the_passphrase`, `no_secret_material_in_agent_views`, `the_wallet_home_is_outside_the_plugin_directory`, `adapters_use_the_keystore_password_not_a_plaintext_file`.
* `test_chains.py`: `a_bad_address_never_reaches_signing`, `empty_wallet_is_refused_before_signing`, `gas_repricing_cannot_beat_the_fee_cap`, `usdc_transfer_encodes_transfer_calldata`, `a_reverted_transfer_is_not_a_payment`, `witness_verifies_against_the_sighash`, `native_transfer_recovers_to_our_address`.
* `test_pay402.py`: `the_caller_cannot_set_the_price`, `a_different_quote_is_a_different_digest`, `submit_refuses_a_private_host`, `submit_refuses_a_non_http_scheme`, `lightning_invoice_is_refused_loudly`, `unsupported_network_is_reported_not_guessed`, `http_200_means_nothing_to_pay`, `the_authorisation_is_signed_by_this_wallet`.
* `test_api_contract.py`: AST/regex contract tests (route -> daemon method exists; no undeclared `body.<attr>`; declared fields forwarded; pane calls only served routes) - exists because the repo shipped dropped-`passphrase` bugs twice.
* `test_xrp.py`, `test_home.py`, `test_packaging.py`, `test_register.py`: chain/derivation/packaging.
No test for: foreign-uid refusal (`test_foreign_uid_refused` was in the plan, needs 2nd user), SSRF DNS-rebinding, a lookalike/poisoned address (the `THREAT-MODEL` test #5 only checks that an *exact-match mandate* rejects a different address; `tests/pytest/test_state.py:281` uses `xmr_addr(10)` as "lookalike" which is simply a different valid address).

### External dependencies / what third parties see
Python: `pynacl`, `eth-account`, `eth-keys`, `embit` (bounded versions; `uv --exclude-newer` in CI); `monero-wallet-rpc` signer subprocess (Monero) with Digest auth on 127.0.0.1:38084 (password on command line, same-uid visible; documented); public chain RPCs (two pinned HTTPS endpoints) see addresses and balance polls; the 402 seller sees the wallet address and receives the signed EIP-3009 authorization; public Monero node (cakewallet by default) sees the wallet's view activity. No LLM or analytics dependency inside `walletd`.

### Bugs / gaps
1. **No address-poisoning defence** (self-declared TODO). A new payee needs a passphrase approval card but nothing flags near-matches with known contacts or past payees.
2. Operator token on disk is same-uid readable; if `human_gate` is switched off (needs passphrase, but only once), the token alone approves payments. Sandboxes ("no per-payment approval") and mandates spend without a human by design.
3. Sandbox ACL trusts the caller-declared `profile` string (cooperative only).
4. First-run `create_keystore` is unauthenticated (whoever reaches the socket first sets the passphrase) - same-uid assumption.
5. Anchor/ledger rollback: an attacker with file write can restore an older `ledger.jsonl` + matching older `ledger.anchor` pair (both consistent). The anchor MAC uses the raw `master` key (`hmac.new(self.master, ...)`) while config uses a domain-separated subkey: key-reuse without a label. The anchor lives next to the ledger, not off-box.
6. `ledger_archive` and `deny` are token-only; archives aren't re-verified.
7. Tampered config falls back to **defaults**, including an *empty* `payee_allowlist` (an operator allowlist is silently dropped to "any payee, still needs approval") and default caps that may be higher than the operator's tightened caps.
8. The key-shaped-response test is narrow (above). No egress/log-scrubbing test (the threat model claims `walletd` redacts logs; no test asserts it).
9. `peer_uid` check returns `None` on non-Linux (macOS lacks `SO_PEERCRED`; code then compares `uid not in allowed` with `None`, which is denied, so it fails closed; Windows has no AF_UNIX server path at all, so this design needs a named-pipe/loopback+token equivalent for Windows).
10. EVM coverage is only transfer + EIP-3009; the EVM adapter's fee cap is refusal rather than reprice.

---

## Ideas worth copying (concrete)

1. **Two scopes + passphrase-as-human-proof.** Copy the pattern exactly: `build_methods()` as a `{method: (scope, callable)}` table (anything not in the table is unreachable); `dispatch()` injects `_scope` itself; any call that widens authority (`approve`, caps, allowlist, mandate activation, contact address change, human-gate off, longer autolock) additionally calls `keystore.open_sealed(keystore.load(path), passphrase)`. Narrowing actions (deny, revoke, lock, gate on, shorter autolock) need no passphrase. This asymmetry list is the spec for our own RBAC.
2. **Single signing choke point + `authorised_by`.** `_broadcast` raises `not_authorised` unless an authority tag was set by a code path that also verified the human/mandate; test the choke point by calling it directly (`test_broadcast_refuses_a_request_nobody_authorised`).
3. **Re-evaluate policy at approval time** and bind approvals to a request digest + single use + TTL (`_issue_approval/_peek_approval`); regression test `queued_approvals_cannot_multiply_the_daily_cap`.
4. **Signed-config with fail-to-defaults** (`config.py`): HMAC with domain-separated subkey `HMAC(master, "agent-wallet/config/v1")`, sign the stored dict (not a re-serialization), `hmac.compare_digest`, write via tmp+`os.replace`+0600. Improve: on tamper keep the *stricter* of default and last-known-good (we can store a signed monotonic "floor" in the OS keychain), and keep the allowlist.
5. **Ledger = Ed25519 chain + HMAC anchor** (`ledger.py`, `_write_anchor`). Chain on `prev = previous.sig`; verify offline with pubkey only; anchor `HMAC(master, f"{seq}:{sig}")` rewritten per append via `on_append`; verify fails on missing anchor/short chain. Add: also write the anchor to a second location (keychain / remote timestamp) to defeat paired rollback.
6. **Narrow capability surface**: the signer exposes only "pay X to Y" (native, ERC-20 `transfer`, EIP-3009), not `eth_sign`/`eth_signTypedData`/arbitrary calldata. For our Ethereum access layer, make the default tool set the same (`transfer`, `approve(spender, exact_amount)` with allowlisted spender, maybe `permit`), and route anything else to a separate decoded, human-approved path.
7. **Fee cap enforced at signing time** (`EvmAdapter.broadcast(plan, fee_cap)`): recompute `gas*maxFeePerGas` right before signing; refuse if above cap. Also pin `chainId` from a local table and check `eth_chainId` equals it (`available()`).
8. **Server-derived price** (`pay402.parse` + digest bound into the request) so the model never supplies the amount; plus `_public_host()` SSRF guard + no-redirect opener for any fetch the daemon performs on behalf of the agent.
9. **Strict payee normalisation** (`payee_key`): per-chain regex, XRP checksum, lowercase EVM; extend with EIP-55 checksum validation for mixed-case input (reject a mixed-case address whose checksum is wrong).
10. **Contract tests** (`tests/pytest/test_api_contract.py`): AST-parse the HTTP router and the daemon method table so a route can't call an unregistered method or drop a body field (that bug class dropped `passphrase` twice).
11. **From B1: the authorisation-slip UX** - render every policy rule as pass/fail with `hard` vs soft (`server.checks()`), and a red-team endpoint that logs each synthetic attack as a ledger row. Make ours execute through the real request path, not `policy.evaluate`.
12. **Missing in both, to build ourselves**: address-poisoning guard. Concrete: after EIP-55 normalisation compute `prefix=addr[2:2+k]`, `suffix=addr[-k:]` (k=4..6) of every known contact and of the last N payees; if a new payee matches a known address on prefix AND suffix but differs in the middle (the B1 red-team shape `alice[:10]+"00000000"+alice[18:]`), force `CONFIRM`/deny with the message "looks like contact alice, differs in middle chars", display both addresses with the differing characters highlighted, and require typing the first and last 6 characters. Also reject zero-value / dust incoming-transfer-derived "recent payees". Fix B1's NaN bug at the same time: parse amounts with `Decimal`, `is_finite()`, positive, bounded decimals (B2's `parse_amount`).
13. **Tests we should write beyond theirs**: NaN/Inf/negative-zero amounts; 66-char `0x` and base64 and mnemonic scans over *every* agent-scope method and error string; foreign-uid / Windows named-pipe ACL test; rollback of ledger+anchor pair; tampered config keeps the stricter caps; lookalike-address detection; agent attempts to call `config_set` with a forged `_scope` param (server overwrites it - assert that).
