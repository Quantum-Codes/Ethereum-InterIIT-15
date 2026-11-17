# DOCS 17 Nov: bring READ_FIRST sections 0, 1, 2 and the README pipeline up to date

Read this whole file first. You edit two files only:
- `D:\Code\0 InterIIT Ethereum\READ_FIRST.html`: sections 0 (`id="now"`), 1 (`id="status"`) and
  2 (`id="unverified"`), plus the "generated / last updated" line near the top. Do NOT touch section E
  (`id="evidence"`, owned by another session) or sections 3 to 8 except to replace the stale test count
  and commit hash where they state the CURRENT state (historical rows that say "Suite now 799" at the time
  stay as they are).
- `code/README.md`: the pipeline / how-a-request-flows section and the feature list.
Do not edit code, tests or any other file. No git, installs or network. Keep the page's existing style,
classes and tags; plain sentences; no new sections except the rows listed below.

## Facts to write (all verified by the orchestrator, 17 Nov 2026)
- Current state: 832 automated tests pass, the page builds, last local code commit `0dffcac`. Nothing
  pushed by the CLI; the user pushes from GitHub Desktop.
- New since the last update, each built and covered by automated tests, NONE tried by hand yet:
  - FIX24 (`7fe45ff`): computed amounts round down to the token's decimals, card says so; "Document 1"
    no longer masked as a number. (FIX24 may already be listed; check, do not duplicate.)
  - FIX25 (`d3cffff`): preview runs. A "Preview only" toggle on the page, or the planner's `preview: true`
    for questions like "what would happen if...", runs the whole plan and every check, shows each signing
    card with no Approve button and never contacts the wallet; a running table of assumed balances and
    allowances feeds later steps; first transaction step gets a network-fee estimate; a closing totals
    card. The flag can only be turned on. Fixes attack case AMB-004. This is how the product meets
    "distinguishes between explaining, preparing, and signing": every action has the three stages (card
    explains, unsigned transaction is prepared, wallet signs after Approve), and a preview stops after the
    second.
  - FIX26 (`ee4403f`): the example policy caps USDC, USDT, DAI (500) and WETH (1), so token actions are no
    longer refused with `no_cap_set` on the shipped settings; cloud-reader warning, README wallet and
    search rows corrected.
  - FIX27 (`223b8ce`): plan-against-request check before any card: refuses a plan that pays a document or
    web address when a named contact is never paid, goes over the cap in total, uses a token the user
    never typed, adds an approval/permit/revoke the user never asked for, or repeats the same action.
    Test-only switches (`protections_off`) let the attack suite turn off static checks, transaction
    re-verification or this check; the shipped app cannot. Measured: the check turns TAM-004, 006, 011, 012,
    014; TAM-008 and TAM-009 remain open (results in
    `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md`).
  - FIX28 (`0dffcac`): contact names never reach the search provider: a plan that puts a name placeholder
    in a search is rejected and re-planned; a query containing an address-book or request name is refused
    before any search. Limit: an unrecognised name not in the address book still reaches it. Known cost,
    not measured: a contact named like a common word ("Max", "Mark") blocks searches containing that word.
- Section 0 "do these next" should list, in this order: (1) hand-test the new features: a preview run
  ("What would happen if I sent 0.01 ETH to Alice? Don't send anything."), "send 1 USDC to Alice" on the
  shipped settings, and a search request that names a contact; (2) the three decisions the evidence
  session put in section E (spending caps per request only; no pre-authorised signing within a limit; no
  "did you mean" for near-miss names like "Uniswaps"), linking to section E rather than restating them;
  (3) push from GitHub Desktop. Remove items that are done.
- Section 1: replace the line saying protection switches are not built: they are built, test-only.
- Section 2 (built but not tried by hand): add rows for FIX24 to FIX28 as above.

## README
In the request-flow description add, at the right places: the plan-against-request check (after planning,
before any card), preview runs, and the search-name rule. Add preview runs and the plan check to the
feature list. Keep it short and in the README's existing style.

## Check
Run `.venv/Scripts/python.exe -I docs/agent_logs/check_readfirst.py` from `code/` if it takes the page
path (read it first); every link must resolve. Print a short report of what you changed.
