# FIX18: an address resolved from an ENS name may be the spender of a permit or approval

Team decision, 15 Nov (READ_FIRST question 22). Read `docs/specs/COMMON.md` first.
Surfaced file: `docs/surfaced/FIX18.md`.
You may edit `src/access_layer/` (not `screening/`, not `visibility/`), `tests/`, the one-model prompt
parts `prompts/parts/one_head.txt` and `prompts/parts/one_dag_rules.txt` (then regenerate
`prompts/one_model.txt` as the byte concatenation of the two; a test checks this), `docs/modules/`.
Not `web/`, `bench/`, `reference_experiments/`.

## You CAN and MUST run the tests yourself
Work in a loop: edit, run the suite, read the failures, fix, run again, until it passes.
- Tests: `.venv/Scripts/python.exe -m pytest -q --tb=short` (from the project folder). To run one file:
  add its path. The suite passes before you start; note the count in your report.
- You may run ONLY that command (with any pytest arguments). No git commands, no installs, no deleting
  files, no network. If something else seems needed, write it in the surfaced file and stop.
- Never weaken or delete a check or a test to get a pass. A test that asserts the OLD rule below is
  rewritten to assert the new rule.

## Background
Today the `spender` argument of `approve`, `permit` and `sign_permit2_permit` accepts a name from the
spender table, or a raw address the user typed, pasted or has in the address book. An address that
came from `ens_resolve` is refused, statically (`arg_type`) and in policy (`untrusted_spender`).
The team wants an ENS name to be usable there.

## The change
1. `spender` of `approve`, `permit` and `sign_permit2_permit` also accepts `output:ens_resolve`.
   (The static check, the tool specs' accepted kinds, and the policy check all change together; the
   prompt's tool table must match, and the test that compares that table with the tool specs must
   still pass.)
2. Conditions, all enforced in policy at run time:
   - the ENS NAME that was resolved must itself have been typed or pasted by the user, or be in the
     address book (a name read from a document or a web page is still refused, `untrusted_spender`);
   - the approval is NEVER auto-approved, whatever the limits say;
   - the approval summary shows the name and the address together and marks the line as resolved, for
     example `Spender: 0x1234... (resolved from the ENS name vitalik.eth)`, plus the existing line
     "Spender is not in the known-contract list". Use the neutral "calculated"/resolved styling level if
     the project has one by now (read `policy/summaries.py`), not the red untrusted one, since the
     user supplied the name.
3. An address from a document, a web page, or an ENS name that came from one, stays refused exactly as
   today. `revoke_allowance` and the read tools are unchanged.
4. Prompt: update the spender rule line and the tool table; add or adjust one short example
   (`ens_resolve(<ens_1>)` feeding `permit`).
5. Tests: static acceptance for the three tools; policy accepts a user-typed ENS name and refuses one
   whose name came from a document; never auto-approved (assert with limits that would otherwise
   allow it); the summary lines; the old "ENS is refused as spender" tests rewritten.

## When you finish
Report: the test count before and after and the final pytest line; files changed; tests added and
rewritten; surfaced entries; anything not done with the reason.
