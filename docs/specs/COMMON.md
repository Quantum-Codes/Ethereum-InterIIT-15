# Common rules for every module agent

You are implementing one work package (WP) in an existing Python package, `src/access_layer/`, inside this
directory (`code/`). Read `README.md` and the files your WP names before changing anything.

## What the product is
An access layer between a language model and an Ethereum browser-extension wallet. A model plans a DAG of
tool calls; deterministic code checks the DAG, runs it, and sends UNSIGNED requests over a local WebSocket to
a browser page, where the user's wallet signs.

## Hard rules
1. Python never holds a private key and never signs. Sign tools only build an unsigned `SignRequest`.
2. No `eval`/`exec`. No network calls at import time. Nothing binds to any host except `127.0.0.1`.
3. Every failure is `ModuleError(module, code, message, details)` from `access_layer.core.errors`.
   `module` names the raiser (for example `policy.caps`). Give every distinct failure its own `code`.
4. A module imports only from `access_layer.core` and from the public names of other packages. Do not reach
   into another module's private helpers.
5. Touch ONLY the files your WP lists under "Files you own". If you believe another file must change,
   do not change it: write that in your surfaced file (rule 7).
6. Every behaviour in your spec gets a unit test in the test file your WP names. Tests must not use the
   network, a real chain, a model or a wallet; use `FakeRpc` and plain callables.
7. YOU DO NOT MAKE DESIGN DECISIONS. The spec is the result of deliberate decisions by the team. If the spec
   is silent, ambiguous, self-contradictory, or looks wrong or unsafe, do NOT pick an interpretation
   quietly. Implement the most conservative behaviour (fail closed: raise a `ModuleError`), and record the
   point in `docs/surfaced/<WP>.md` using this format, one entry per point:

   ```
   ## <short title>
   - Where: <file:function or spec section>
   - Question: <what is undecided or contradictory>
   - What I did for now: <the conservative behaviour implemented>
   - Options: <the realistic alternatives and what each would change>
   - Risk if left as is: <what breaks, for whom>
   ```

   Also record there: anything in existing code that would break the product or contradict the spec,
   even outside your files; every assumption you made; anything you could not test.
   An empty surfaced file is suspicious: look harder.
8. Do not run shell commands. The orchestrator runs the tests and will send you failures.
9. Keep code plain and short. Type hints on public functions. A module docstring stating purpose, inputs,
   outputs and failure codes. No comments that restate the code.
10. Do not edit anything outside `code/`. Do not publish, upload or fetch anything.

## Vocabulary
- Placeholder types: `<name_i>`, `<crypto_address_i>`, `<amount_i>` (a number next to a currency),
  `<number_i>` (any other number), `<currency_i>`, `<ens_i>`, `<url_i>`. Outputs: `<output_k>` = output of node `nk`.
- Origins of a value: `user`, `paste`, `doc`, `web`, `address_book`, `ens`, `chain`.
- Trusted value: a Dict entry is trusted if its origins contain `user` or `address_book`. A tool output is
  trusted only if the tool declares `output_trusted=True` AND every input it was computed from is trusted.
  Literals inside math are trusted.
- Human units: token amounts are `Decimal` in human units (20.5 USDC), converted to base units only inside
  sign tools via `TokenList.to_base_units`.

## When you finish
Reply with: files changed, tests added (names), the number of entries in your surfaced file, and anything the
orchestrator must do next.
