# FIX33: under the limit, signing goes straight to the wallet

Read this whole file, then the brief `../gap_check/EVIDENCE_brief_FIX33_35.md` section FIX33 (it quotes the
user's words; they decide every doubt), then `docs/specs/COMMON.md`, `docs/surfaced/FIX25.md` (preview)
and `docs/surfaced/FIX31.md` (pre-run choices travel as prompt fields). Surfaced file:
`docs/surfaced/FIX33.md`.

## 0. Ground rules
- You may edit: `src/access_layer/policy/` (auto_approve, summaries), `src/access_layer/dag/executor.py`,
  `src/access_layer/app/`, `src/access_layer/bridge/`, `web/src/`, `examples/send_eth/policy.json`,
  `examples/app_settings*.json`, `README.md` (only the approval behaviour and settings parts),
  `docs/WORKLOG.md` (append one entry), `tests/`, `docs/modules/`.
  Not: `tools/`, `core/tokens.py`, `front/`, `prompts/`, `screening/`, `bench/`, `evidence/`.
- Run ONLY `.venv/Scripts/python.exe -m pytest -q --tb=short` (848 pass before) and
  `npm --prefix web run build`, in a loop until both pass. No git, installs, deletions or network.
- Never weaken a check or test to get a pass. This is the money path.

## 1. Decisions already made (implement exactly)
1.1 Under the limit (AutoApprover says eligible): the card is shown with the same summary but no Approve
    or Deny button and no countdown; the step goes straight to the wallet; the card then shows status:
    waiting for wallet, sent, mined, rejected in wallet. A wallet rejection ends the run as today's
    denial does. Applies to every signing tool (send, swap, swap_and_send, approve, revoke_allowance,
    transferfrom, permit, approve_permit2, sign_permit2_permit) and to the executor's inserted
    `.approve` / `.reset` steps. Amount counted: the token amount the step moves or authorises (an
    approval or permit counts its approved amount; a revoke counts 0; an unlimited approval is never under
    the limit, it is refused anyway).
1.2 Over the limit: today's Approve card, plus one warning line: `Over your no-click limit: limit <L>
    <TOKEN>, already sent this session <S>, this step <A>, over by <S+A-L>.` Nothing is refused for being
    over this limit.
1.3 Trust rules stay: a step whose recipient, spender or amount has a document, web or planner-only
    origin, or an ENS-resolved address, or that runs in a branch decided by document/web output (rule 6),
    always gets today's Approve card with the line `Needs your click: <reason>.` Allowed straight through:
    origins `user`, `paste`, `address_book`, `chain`, and values computed only from those. Check the rule-2
    origin fault the brief mentions (a typed contact name resolved through the address book may carry
    origins other than exactly `{"address_book"}`); fix it so a typed, address-book-resolved contact passes
    and say what the origins actually were.
1.4 Hard caps (`caps`, `CapLedger`, `over_request_cap_total`) are unchanged and still refuse. Say in the
    report that this is the evidence session's reading of the user's words, so the user can veto.
1.5 "Ask me before every signing action": setting `ask_before_every_signing` (bool, default false in the
    examples) and a page toggle next to the other pre-run choices, sent as the prompt field
    `ask_before_every` (bool; non-bool `bad_prompt`; absent = the setting). On = exactly today's
    behaviour for every step. It may be set only by the page or settings, never by request text.
1.6 Limits: `examples/send_eth/policy.json` `auto_approve_limit`: ETH 0.05, WETH 0.05, USDC 50, USDT 50,
    DAI 50. Keep today's meaning (running total per token for the app session). Committed only after the
    wallet confirms; a step rejected in the wallet does not count.
1.7 Preview runs unchanged (they never reach the wallet). `protections_off` switches unchanged.
1.8 Run record and the "What left this computer" panel mark each step `sent without a click (under limit)`
    or `approved by you`.
1.9 Bridge: the request payload to the page gains `"auto": true|false`; with `auto: true` the page renders
    the card without buttons and calls the wallet immediately; with false, today's flow. A test pins that
    the page never auto-sends a request with `auto: false`.

## 2. Tests
Under-limit send goes to submit without the approve callback being called; over-limit shows the warning
line with the right numbers and needs approval; document-origin recipient under the limit still needs
approval with the reason line; rule-6 branch the same; typed contact passes (rule-2 fix); ask-before-every
forces approval; wallet rejection under the limit ends the run and does not count toward the total;
running total across two runs in one session; hard cap still refuses; unlimited approval never auto;
preview unchanged; `ask_before_every` non-bool `bad_prompt`.

## 3. Report
Print and save `docs/surfaced/FIX33.md`: pytest before/after, page build last line, files changed, tests
added, the origins allowed straight through, what the rule-2 fault actually was, the bridge field, what
only unit tests verified (all wallet behaviour), the hard-cap reading flagged for the user.
