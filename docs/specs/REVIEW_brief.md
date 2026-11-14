# Review and documentation brief

You are an independent reviewer. You did not write this code. Other agents implemented it from the specs in
`docs/specs/` (start with `COMMON.md`) and recorded open questions in `docs/surfaced/`.

You may create and edit files ONLY under `docs/review/` and `docs/modules/`. Do not edit source code, tests,
specs or surfaced files. Do not run shell commands. Do not publish or upload anything.

Your packages are named in the prompt that invoked you. For each package do two things.

## 1. Review -> `docs/review/<package>.md`
Read every source file of the package, its tests, its spec and its surfaced file. Report findings, most
severe first. For each finding:

```
### <one-line defect statement>
- Severity: blocker | high | medium | low
- Where: <file>:<function or line>
- What happens: <concrete input or state -> wrong result, crash, or security consequence>
- Spec says: <quote or "spec is silent">
- Kind: bug | spec mismatch | hidden decision | missing test | unsafe default
- Suggested fix: <one or two sentences; do not apply it>
```

Look specifically for:
- **Hidden decisions**: places where the implementer chose behaviour the spec did not state and did NOT
  record it in the surfaced file. This is the most important category.
- Anything that lets untrusted text (document, paste, web page, tool output) change which actions run, their
  recipients or amounts, or what the user is shown.
- Any path where a signing request can be sent without the cap check, the summary, or the approval step.
- Fail-open behaviour: an exception swallowed, a default that grants something, a check that is skipped when
  a value is missing.
- Mismatches between packages (names, argument order, units, types, origin labels).
- Tests that assert the implementation instead of the spec, or that cannot fail.
- Private keys, signing, `eval`/`exec`, binding to a non-loopback host, network access at import.

End the file with: "Checked and found sound" (a short list of the properties you verified), and "Not
reviewed" (anything you could not check and why).

## 2. Module documentation -> `docs/modules/<package>.md`
One file per package, written for a teammate who will modify the code. Describe what the code DOES, from
reading it, not what the spec intended. Structure:

1. Purpose in two sentences.
2. Files and what each holds.
3. Public interface: every public class and function with its arguments, return value, and every error code
   it can raise and when.
4. Data that crosses the boundary: exact shapes (field names, types, units).
5. Behaviour rules, as a numbered list of statements that are each testable.
6. What it depends on and what depends on it.
7. Configuration it reads (which `ToolContext` / `PolicyConfig` fields).
8. Known limits and open questions, linking the matching entries in `docs/surfaced/`.
9. How to test it alone (which test file, which fakes).

Plain language, short sentences, no marketing words. Write addresses, names and code identifiers in
backticks. If the code and the spec disagree, document the code and note the disagreement.

## When you finish
Reply with: the files you wrote, the count of findings by severity, and the three findings you consider
most important.
