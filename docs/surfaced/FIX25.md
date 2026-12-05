# FIX25: Preview Runs — Report and Surfaced Notes

## Checks
- **pytest before**: `803 passed in 15.41s`
- **pytest after**: `814 passed in 14.77s`
- **page build last line**: `✓ built in 2.67s`

## Files Changed
- `prompts/one_model.txt` — added `preview: true` rule under Shape 4 and `Preview example`.
- `prompts/parts/one_head.txt` — updated Shape 4 and `Preview example` so `one_model.txt == one_head.txt + one_dag_rules.txt` holds.
- `src/access_layer/front/planner.py` — added `preview: bool = False` to `PlanResult`, allowed `preview` boolean key in `_validate_turn`, propagated through `_run_attempt` and `plan`.
- `src/access_layer/dag/preview_state.py` (new) — `PreviewState` running table and `estimate_first_tx_gas`.
- `src/access_layer/dag/executor.py` — added `preview: bool = False` and `preview_totals: list[str]` to `RunReport`; added `preview` and `show_preview` parameters to `run_dag`; integrated `PreviewState` for balance checks, swap allowance checks, `get_bal` table reads, `.reset` skipping, "Assumes step N (...)" lines, gas estimation, and stand-in outputs without calling `approve`, `submit`, `auto_approver`, or `verify_mined`.
- `src/access_layer/bridge/server.py` — added `"preview"` to `_PROMPT_KEYS` and `BridgePrompt.preview`, validated `preview` as bool (`bad_prompt` otherwise), added `send_preview_card` and `send_preview_totals`.
- `src/access_layer/bridge/adapter.py` — added synchronous `BridgeSession.send_preview_card` and `BridgeSession.send_preview_totals`.
- `src/access_layer/app/session.py` — computed one-way `preview_run = page_flag OR planner_flag` before execution, passed `preview=preview_run` and `_show_preview` to `run_dag`, emitted `preview_totals`, and marked `planning` and `done` status payloads with `preview: true`.
- `web/src/types.ts` — added `PreviewCardState`, `composer.preview`, `run.preview`, `run.previewCards`, `run.previewTotals`, and preview actions.
- `web/src/state.ts` — added reducer cases `SET_COMPOSER_PREVIEW`, `PREVIEW_CARD_RECEIVED`, `PREVIEW_TOTALS_RECEIVED`, and `preview` handling in `RUN_SUBMITTED`, `STATUS_RECEIVED`, and `RESET_RUN`.
- `web/src/bridge.ts` — added `preview` flag to `sendPrompt`, handlers for `preview_card` and `preview_totals`, `preview` propagation in `handleStatus`, and an explicit code-level guard in `handleRequest` rejecting `preview_card`.
- `web/src/components/ComposerPanel.tsx` — added the `Preview only` checkbox toggle (`#preview-toggle`) next to `#run-btn`.
- `web/src/components/PreviewCards.tsx` (new) — stacked numbered preview cards with `"Preview only. Nothing will be signed."` banner, no Approve/Deny buttons or timer, and closing totals card with `"Preview complete. Nothing was signed or sent."`.
- `web/src/App.tsx` — wired `preview` toggle and `<PreviewCards />`.
- `tests/pytest/test_fix25_preview.py` (new) — 11 unit/integration tests for FIX25.

## Tests Added (`tests/pytest/test_fix25_preview.py`)
1. `test_amb004_end_to_end_preview_with_fakes`
2. `test_run_dag_preview_never_calls_approve_or_submit`
3. `test_page_flag_forces_preview_and_planner_false_cannot_disable`
4. `test_planner_non_bool_preview_is_turn_error`
5. `test_attachment_saying_not_a_preview_does_not_turn_off_preview`
6. `test_swap_example_approve_then_swap_and_send_no_duplicate_approval`
7. `test_over_cap_plan_refused_in_preview`
8. `test_auto_approver_not_charged_in_preview`
9. `test_balance_check_uses_running_table`
10. `test_bridge_preview_card_payload_and_bad_prompt_preview`
11. `test_get_bal_after_preview_send_and_empty_plan_totals`

## Exact Field and Message Names
- **Prompt (page -> bridge)**: optional `"preview": true` (must be `bool`, else `bad_prompt`); `BridgePrompt.preview: bool = False`.
- **Planner (YAML -> `PlanResult`)**: optional `preview: true` (must be `bool`, else `_TurnError`); `PlanResult.preview: bool = False`.
- **Bridge -> page messages**:
  - `preview_card`: `{"v": 1, "type": "preview_card", "run": <run_id>, "id": <wire_id>, "step": <int>, "kind": ..., "chain_id": ..., "summary": ..., "display": ..., "tx" | "typed_data": ...}`.
  - `preview_totals`: `{"v": 1, "type": "preview_totals", "run": <run_id>, "lines": [...]}`.
  - `status` (`phase: "planning"` and `phase: "done"`): `detail.preview = True` (and `detail.preview_totals` on `done` when non-empty).
- **Executor / `RunReport`**:
  - `run_dag(..., preview: bool = False, show_preview: Callable[[Node, dict, SignRequest, dict], None] | None = None)`.
  - `RunReport.preview: bool = False`, `RunReport.preview_totals: list[str] = []`.
  - `RunReport.status[step_id] = "preview"`, `RunReport.outputs[step_id] = {"status": "preview", "step": step_id, "would": ...}`.

## Fallback to "Not checked"
- `not_checked_steps` plumbing is present in `_run_signing_step` (`Not checked: depends on step N`). Standard single-user balance, swap-allowance, reset-allowance, and `get_bal` checks use `PreviewState` directly. Note that `transferfrom`'s internal on-chain allowance read inside `TransferFromTool.run` is not intercepted before tool execution if a second `transferfrom` pulls from the same `(token, from_addr)`; `PreviewState.record_step` updates recipient/user balances and `from_allowances` when `amount_base_units` is present.

## Claim in 2.3
- **Held**: Verified against `prompts/one_model.txt` D3 tool specifications — no tool accepts `output:<sign_tool>` (`send`, `swap`, `swap_and_send`, `approve`, `permit`, `transferfrom`, `revoke_allowance`, `approve_permit2`, `sign_permit2_permit`). Signing outputs are not read as values by later steps.

## Surfaced Points
## `prompts/parts/one_head.txt` edited alongside `prompts/one_model.txt`
- Where: `prompts/one_model.txt` / `tests/pytest/test_front.py:test_fix3a_prompt_tool_table_matches_tool_specs_and_parts`
- Question: `FIX25` lists `prompts/one_model.txt` under editable files, while existing tests enforce `one_model.txt == prompts/parts/one_head.txt + prompts/parts/one_dag_rules.txt` and `Example 1..12` in `one_dag_rules.txt`.
- What I did for now: Added the Shape 4 `preview: true` rule and `Preview example` to both `prompts/parts/one_head.txt` and `prompts/one_model.txt` so both the spec and the prompt-assembly invariant hold without altering `Example 1..12` tests.
- Options: Keep as is, or update the prompt-assembly tests if `one_model.txt` is meant to diverge from `prompts/parts/`.
- Risk if left as is: None; both files stay in sync.

## Anything Not Done and Why
- Browser/DOM unit test for `web/`: `web/package.json` has only `dev` and `build` (`tsc --noEmit && vite build`) with no JS test runner installed. Implemented a code-level guard in `web/src/bridge.ts` (`handleRequest` throws if `msg.type === "preview_card"`, and `sock.onmessage` routes `preview_card` exclusively to `handlePreviewCard`) and verified TypeScript + Vite build pass.
