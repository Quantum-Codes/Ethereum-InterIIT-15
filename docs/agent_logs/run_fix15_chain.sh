#!/usr/bin/env bash
# Orchestrator chain: fixes from the first hand test (FIX15), tests, page build, READ_FIRST update.
cd "$(dirname "$0")/../.." || exit 1
H() { agy -p "$2" --model gemini-4-hydrogen-high --mode accept-edits --print-timeout 3000s > "docs/agent_logs/$1.log" 2>&1; }
T() { .venv/Scripts/python.exe -m pytest -q --tb=short 2>&1 | grep -v "^\s*$" > "docs/agent_logs/$1"; tail -1 "docs/agent_logs/$1"; }
PASSED() { echo "$1" | grep -q "^[0-9]* passed"; }
NOSHELL="You cannot run shell commands."

cat >> docs/WORKLOG.md <<EOF

### 15 Nov: first hand test (real MetaMask, Anvil, local model) and FIX15
- First run by the user with real parts. Request: "send 0.01 ETH to" plus a pasted address.
  WORKED: wallet connect; tagging (the pasted address became a placeholder inside paste marks); the
  local model planned one send step; the plan check passed; the approval card showed amount, token,
  recipient with their sources ("typed by you", "pasted by you"), the "What your wallet will show"
  block, and the hand-off to MetaMask; MetaMask sent the transaction with the right recipient and
  value (0.01 ETH).
- FAILED: the app reported tx_failed "transaction not successful" while MetaMask showed the
  transaction as pending for ever. Cause, confirmed by reading the chain (txpool_content): the account's
  nonce on the freshly restarted Anvil was 0, the wallet sent nonce 1 (it remembered the previous
  chain), so Anvil queued it and never mined it. Nothing was wrong with the transaction itself. The
  app's message was wrong: it called a pending transaction failed.
  User-side fix: MetaMask, Settings, Advanced, Clear activity tab data, after every Anvil restart.
- An eth_call with data 0x95d89b41 and no "to" in the Anvil log (StackUnderflow) is MetaMask asking
  for a token symbol by itself. Not ours, harmless.
- "Send to bob" was refused at the contact lookup: the example address book holds only Alice. How the
  refusal was worded on the page is not recorded yet.
- Team feedback and decisions from this test: paste marks must not be visible in the box (the page
  keeps them and adds them when sending); the "1 500 is one number" rule is vetoed; redirect blocking is
  accepted; the default settings must be local only. Spec docs/specs/FIX15_first_hand_test.md.
- The clean-up of the team's modules (docs/specs/FIX14_own_the_team_modules.md) is written and ON HOLD
  at the user's request.
EOF

H FIX15 "You are work package FIX15. Read docs/specs/FIX15_first_hand_test.md and do exactly what it says. $NOSHELL When finished, print the report the spec asks for."
R=$(T FIX15_failures_1.txt); echo "after FIX15: $R"
for n in 1 2; do
  if PASSED "$R"; then break; fi
  H "FIX15_followup_$n" "You are follow-up run $n for FIX15. Read docs/specs/FIX15_first_hand_test.md, then docs/agent_logs/FIX15_failures_$n.txt (pytest output) and fix every failure. Where a test and the code disagree, decide from the spec which is wrong; never weaken a security check. $NOSHELL Print what you changed for each failure."
  R=$(T "FIX15_failures_$((n+1)).txt"); echo "after FIX15 followup $n: $R"
done
for n in 1 2; do
  (cd web && npm run build > "../docs/agent_logs/FIX15_build_$n.txt" 2>&1)
  if grep -q "built in" "docs/agent_logs/FIX15_build_$n.txt"; then break; fi
  H "FIX15_build_fix_$n" "The page build (npm run build in web/: tsc --noEmit then vite build) fails after work package FIX15 (spec docs/specs/FIX15_first_hand_test.md). The full output is docs/agent_logs/FIX15_build_$n.txt. Fix every error, editing only files under web/src/, without removing behaviour the spec requires. $NOSHELL Print what you changed."
done
BUILD=$(cd web && npm run build 2>&1 | tail -1)
CONCAT=$(cmp <(cat prompts/parts/one_head.txt prompts/parts/one_dag_rules.txt) prompts/one_model.txt && echo "ok" || echo "BROKEN")
FINAL=$(T FINAL_tests.txt)
{ echo "Test suite, final run: $FINAL"
  echo "Page build, last line: $BUILD"
  echo "one_model.txt concatenation: $CONCAT"
  echo "--- FIX15 agent report (tail)"; tail -c 3000 docs/agent_logs/FIX15.log; } > docs/agent_logs/STATUS_latest.txt
H READFIRST_update5 "Read docs/specs/READFIRST_update5.md and do exactly what it says. $NOSHELL"
.venv/Scripts/python.exe docs/agent_logs/check_readfirst.py
head -3 docs/agent_logs/STATUS_latest.txt
ls examples
