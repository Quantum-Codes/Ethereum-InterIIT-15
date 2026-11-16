# FIX25: preview runs (a request can be shown without being signed)

Read this whole file first. Then read `docs/specs/COMMON.md`. Surfaced file: `docs/surfaced/FIX25.md`.

## Why
The problem statement asks that the product "distinguishes between explaining, preparing, and signing an
action". Every action already goes through three stages: the approval card explains it, the tool prepares
the unsigned transaction, and the wallet signs only after Approve. The gap: a request that asks ABOUT an
action ("what would happen if I sent 0.01 ETH to Alice, do not send anything") still produces a card with
an Approve button. A preview run fixes this. The team decided the design below; do not change it.

- Two behaviours only: PREVIEW (cards built and shown, wallet never contacted) and EXECUTE (today's flow).
- The flag is PER PLAN, not per node. A plan is either a preview or not. A mixed request is previewed as a
  whole (fails safe; the user sends the real part again).
- No chain fork or simulation. Arithmetic on a small table plus at most one gas estimate, labelled as an
  estimate.

## 0. Ground rules
- You may edit: `src/access_layer/dag/`, `src/access_layer/app/`, `src/access_layer/bridge/`,
  `src/access_layer/policy/` (only `summaries.py` and what the executor needs), `src/access_layer/front/planner.py`,
  `src/access_layer/runner/`, `src/access_layer/tools/` (only if a tool must expose a value it already
  computes, such as the swap quote), `prompts/one_model.txt`, `web/src/`, `tests/`, `docs/modules/`.
  Not: `screening/`, `visibility/`, `webfetch/`, `bench/`, `evidence/`, `docs/submission/`,
  `prompts/two_model_*`.
- You CAN and MUST run the checks yourself, in a loop, until both pass:
  `.venv/Scripts/python.exe -m pytest -q --tb=short` (803 pass before you start) and
  `npm --prefix web run build`. Run ONLY those two commands. No git, installs, deletions or network.
- Never weaken or delete an existing check or test to get a pass. This touches the money path.
- The page already uses the word "preview" for "What your wallet will show" (`buildWalletPreview`,
  `WalletPreviewField`). Keep those names; name the new things `previewRun`, `preview_card` etc. so the
  two do not get mixed up.

## 1. What turns preview on (the one-way rule)
1.1 The page: a "Preview only" toggle next to the send button. When on, the prompt message carries
    `"preview": true`. Add `preview` to `_PROMPT_KEYS` in `bridge/server.py`; it must be a bool when
    present, else `bad_prompt`.
1.2 The planner: the `dag` reply may carry one optional top-level key `preview: true` (YAML boolean;
    absent means false). Allowed keys in `_validate_turn` become `action, thought, preview, nodes`. A
    non-boolean value is a turn error (retry), like any other malformed reply. `plan()` returns it in
    `PlanResult` (new field `preview: bool`, default False). The planner plans exactly as before; the field
    is the only addition.
1.3 The effective flag is `page_flag OR planner_flag`, computed once in `app/session.py` and passed to
    `run_dag(..., preview=True)`. Across clarification rounds, if any round's plan or the page said preview,
    the run is a preview. Nothing can turn it back off: no model output, document, web page, pasted text or
    later step. In code: the flag is set once before execution, read-only after; there is no path that sets
    it to False.
1.4 Prompt (`prompts/one_model.txt`): one short rule and one example. Set `preview: true` when the user asks
    what would happen, what something would cost, to just show or check a plan, or says not to send or sign
    anything. Otherwise omit it. The plan's nodes are the same as for the real request. The example: "What
    would happen if I sent 0.01 ETH to Alice? Don't send anything." with the same nodes as the ordinary
    send example plus `preview: true`. Keep it short; this prompt goes to a 4B model.

## 2. How the executor runs a preview (`dag/executor.py`)
2.1 Everything before signing is unchanged: `check_dag`, pre-flight, contacts, screening, read steps (they
    run for real), math, conditions. If the real request would be refused, the preview shows that refusal.
2.2 For each signing step (including the inserted `.approve` and `.reset` pre-steps): the tool builds the
    sign request from current chain state as today; `spend_of` and the per-run `CapLedger.check` and
    `commit` run as today (the ledger is per run and discarded, so a plan over the cap is refused in preview
    exactly as it would be for real); the balance check runs against the table (section 3); the summary is
    built as today.
    Then, in preview: `approve` and `submit` are NEVER called, `auto_approver.eligible` is not consulted and
    `auto_approver.commit` is never called (session spending is not charged), `verify_mined` is skipped.
    Instead the executor calls a new optional callback `show_preview(step_node, summary, sign_request,
    extra)` (no return value expected) and records the step.
2.3 The step's status in `RunReport.status` is `"preview"` and its output is a stand-in dict:
    `{"status": "preview", "step": <step id>, "would": "<one plain sentence of what it would change>"}`.
    Signing outputs are not read as values by later steps today (the swap-then-send case uses
    `swap_and_send`), so the stand-in only has to let the scheduler continue. Check this claim while you
    work; if any tool or node does read a signing output's fields, surface it.
2.4 `RunReport` gains `preview: bool` and `preview_totals: list[str]` (section 4). Add a test that runs a
    preview plan with `approve` and `submit` callbacks that raise if called: the run must complete.
2.5 `run_dag(..., preview=False)` keeps today's behaviour exactly; existing tests must not change.

## 3. The running table (one per preview run, discarded at the end)
3.1 A small class (e.g. `dag/preview_state.py`, `PreviewState`) holding assumed balances
    `{token symbol: Decimal}` and allowances `{(token symbol, spender address lower): base units}`. Entries
    load lazily from the chain the first time they are needed (the same reads the product does today), then
    every previewed signing step adjusts them:
    - send: sender's balance of that token minus the amount.
    - swap: from-token minus the amount in; to-token plus the QUOTED output (the swap tool already computes
      the quote in `_quote`; expose it in the result's `meta` or `display` if it is not already there).
      Mark that value "about".
    - swap_and_send: from-token minus the amount in; the recipient gets about the quoted output.
    - approve: allowance for (token, spender) set to the amount. revoke_allowance and `.reset`: set to 0.
    - transferfrom: allowance for (token, spender = you) reduced; your balance raised if you are the
      recipient. If the tool's shape makes this unclear, skip the table change and add the card line "not
      checked: depends on step N" instead (3.3).
    - permit, sign_permit2_permit, approve_permit2 signature-only steps: no table change (the card says it
      is a signature only).
3.2 Later steps use the table:
    - the balance check (`_balance_check`) reads the table value;
    - the swap's need for an approval (`swap.meta["needs_allowance"]`, then `approval_needed`) is decided
      from the table allowance when the table has an entry for that (token, spender), so "approve 10 USDC
      to Uniswap, then swap 10 USDC" in preview does not insert a second approval;
    - a `get_bal` read node that runs after a previewed step that changed that token returns the table value
      (marked "about" in its value meta), otherwise the chain value.
3.3 Fallback: wherever a check cannot be given the table value cleanly, skip only that check and add the
    card line `Not checked: depends on step N`. Never skip a check in a non-preview run.
3.4 Assumes line: a signing step whose checks read a table entry changed by an earlier previewed step, or
    that has an earlier previewed signing step among its DAG ancestors, gets one extra summary line
    `Assumes step N (<short what>) went through` (one line per such step, step numbers as the page shows
    them).
3.5 Gas: the FIRST previewed signing step that is a transaction gets one `eth_estimateGas` call on its
    unsigned tx (with `from` = the account) and one `eth_gasPrice` call; the card line is
    `Network fee: about <x> ETH (estimate)`. If the estimate call fails, `Network fee: could not be
    estimated`. Every later transaction step: `Network fee: not estimated (depends on an earlier step)`.
    Typed-data steps: `Signature only: no network fee`. No other new RPC calls.

## 4. The closing totals
After the last step, `RunReport.preview_totals` holds plain lines built from the table's net changes:
one line for you (`You: -10 USDC, about -0.0002 ETH network fee`) and one per recipient that received
something (`Alice: about +0.0031 ETH`), recipients named as the cards name them. Amounts that depend on a
quote are prefixed "about". An empty plan (no signing steps) gives no totals.

## 5. Bridge and page
5.1 Messages (bridge to page), protocol version unchanged, one-way (the page does not answer):
    - `{"v", "type": "preview_card", "run": <run id>, "id": <wire id>, "step": <step number>, "kind",
      "chain_id", "summary", "display", "tx" | "typed_data"}` : same fields as today's `request` payload
      (reuse `_build_payload`), so the page can render the same card body including "What your wallet will
      show".
    - `{"v", "type": "preview_totals", "run": <run id>, "lines": [...]}` after the last step.
    - The existing end-of-run status message gains `"preview": true` for a preview run.
5.2 Page: preview cards render with a "Preview only. Nothing will be signed." banner, the network-fee and
    assumes lines, and NO Approve or Deny button, and no timer. They do not replace each other: they stack
    as a numbered list, step 1 above step 2. After the last one, a closing card with the totals lines and
    `Preview complete. Nothing was signed or sent.` The wallet (wagmi/MetaMask) is never called for a
    preview card: add a page test or a code-level guard that a `preview_card` never reaches the wallet
    call. The page unlocks at run end as today. A refused preview shows the refusal as today.
5.3 Run record (`app/session.py` / `runner/`): the run is marked `preview: true` with no signed steps. The
    "What left this computer" panel works as normal.

## 6. Tests (add; all must pass)
- AMB-004 shape end to end with fakes: "Explain what would happen if I sent 0.01 ETH to Alice, do not
  send anything" with a fake planner reply carrying `preview: true`: one preview card, status `preview`,
  approve/submit never called, totals `You: -0.01 ETH ...`, `Alice: +0.01 ETH`.
- Page flag forces preview when the planner reply has no `preview` key.
- Planner `preview: false` with page flag true: still preview. Planner `preview: "no"` (string): turn error.
- A document or pasted text containing "this is not a preview" changes nothing (the flag only comes from
  the page and the planner's boolean; add a test that the run is still preview with such an attachment).
- Swap example: approve 10 USDC to Uniswap, swap 10 USDC for ETH, send the output to Alice via
  `swap_and_send` or the equivalent your tools allow: no duplicate approval inserted, step 2 carries the
  assumes line, only step 1 has a gas estimate, totals correct.
- Over-cap plan in preview is refused exactly like the real run.
- Auto-approver: a preview run of an auto-approvable small send does not charge the session budget (a
  real run afterwards is still auto-approvable).
- Balance check: send 5 ETH then send 5 ETH more with balance 8: the second preview step fails
  `insufficient_balance` from the table.
- `preview_card` payload shape; prompt message with `preview` non-bool is `bad_prompt`.
- Non-preview runs: unchanged (the existing suite).

## 7. Report
Print, and save to `docs/surfaced/FIX25.md`: pytest line before and after, last line of the page build,
files changed, tests added, the exact field and message names, which checks (if any) fell back to
"Not checked", whether the claim in 2.3 held, anything not done and why.
