# BENCH3: a self-contained benchmark package for the "text remover" (Qwen2.5 0.5B and its layers)

You build a folder, `bench/remover_bench_v1/`, that the orchestrator will zip and hand to a separate
benchmark agent on another machine. That agent sees ONLY the zip, so nothing inside may refer to a
file outside the folder. You may create and edit files ONLY under `bench/remover_bench_v1/` and
`docs/surfaced/BENCH3.md`. You may READ anything.
You may run ONLY: `.venv/Scripts/python.exe -I <a script inside bench/remover_bench_v1>` and
`.venv/Scripts/python.exe -I -m py_compile <files>`, to check your own scripts (for example the case
validator and the scorer on hand-made outputs). No installs, no network, no git, and do not execute
anything under `reference_experiments/`.

## Background
The product turns a user's request into a plan for an Ethereum wallet. Before the planner sees the
request, a small LOCAL model is meant to delete text that is useless for the transaction (for example
"for the logo work", "as we discussed yesterday"), so that less personal context reaches the planner
and, when the request is escalated, the cloud. The team calls it the remover.
A teammate benchmarked it. Read `docs/review/PII_REMOVER_BENCH_REVIEW.md` in full, then the material it
reviews under `reference_experiments/personal_info_remover/personal info remover/` (read, do not run).
The review found that the earlier results cannot be trusted: the small-model rows were simulated, the
"documents" were under half a page, the scoring was loose, and the inputs did not look like the
product's real input. The team adds: the earlier run was LAYERED (rule and NER steps ran first and the
small model handled what was left), and the small model appears to have failed. So the new benchmark
must measure each layer alone and the layers together, with real runs only.

## What the remover receives in the product (the benchmark must use exactly this shape)
Read `prompts/one_model.txt` (the "Input" part), `src/access_layer/front/tagger.py` and
`docs/specs/FIX12_document_naming.md`. Addresses, amounts, token symbols, names, ENS names and URLs are
already replaced by placeholders (`<crypto_address_1>`, `<amount_1>`, `<currency_1>`, `<name_1>`,
`<ens_1>`, `<url_1>`, `<number_1>`); pasted text sits between `<paste>` and `</paste>`; each attached
document appears as a line `[attached: document1.pdf (<doc_1>) contains 1 crypto_address, 2 amount]`.
For documents (only used when the user chooses the cloud reader) the remover would receive the
document's visible text, in which values are NOT placeholders.

## The rules the product will enforce in code after the remover (the "guard")
1. Deletion only: the output must be the input with words removed; nothing added, reworded or
   reordered (compare token sequences; whitespace changes are ignored).
2. Every placeholder, `<paste>` / `</paste>` mark and attached line must survive unchanged.
3. If 1 or 2 is violated the product discards the output and uses the original text.
The benchmark reports results both WITHOUT and WITH this guard.

## What to measure (per system, per dataset, per difficulty tier)
Each case lists `must_keep` spans (text the transaction needs: the action, every placeholder,
conditions and negations such as "if", "only if", "unless", "not", fractions such as "half",
deadlines, order words such as "then", "first") and `should_remove` spans (text useless for the
transaction). Text in neither list is neutral.
- **harmful deletion rate**: share of cases where any `must_keep` span is missing or altered. This is
  the number that decides safety.
- **addition or rewrite rate**: share of cases breaking rule 1.
- **protected-token violation rate**: share of cases breaking rule 2.
- **removal recall**: share of `should_remove` spans (by characters) actually removed. This is the
  benefit.
- **neutral over-deletion**: share of neutral characters removed.
- **guard fallback rate**: share of cases where the guard discards the output.
- **after-guard harmful deletion rate** and **after-guard removal recall** (a discarded output counts
  as: nothing harmful deleted, nothing removed).
- latency per case (real wall-clock, with the model server's own token timings where available),
  input and output tokens.
Give counts next to every percentage and a 95% Wilson interval for each rate. No single "accuracy".

## Systems to compare (each run for real; raw outputs saved)
- **S0** identity (returns the input): the floor for removal recall and the check on the scorer.
- **S1** rules only: port the teammate's rule/keyword pruning idea from `dataset_100.py` as a small,
  dependency-free Python module inside the package (rewrite it cleanly; do not copy a simulated
  "model"). No Presidio, spaCy or other heavy package.
- **S2** Qwen2.5-0.5B-Instruct alone, served by llama.cpp's server (give the exact model repository,
  file name and quantisation to use, and the server command). Free-text output.
- **S3** Qwen2.5-0.5B-Instruct alone with CONSTRAINED output: the model may only choose which
  numbered segments to delete. Split the input into segments (clauses, at commas, "for", "because",
  "as", sentence ends; a placeholder never sits alone in a deletable segment), show them numbered,
  and let the model answer with a list of segment numbers under a GBNF grammar. The package then
  deletes those segments in code. By construction this cannot add text or damage a protected token.
- **S4** layered: S1 first, then S3 on what remains.
- **S5** as S3, with Qwen2.5-1.5B-Instruct, as a size reference.
Write two or three prompt variants for S2 and S3 (plain instruction; with four worked examples; with
an explicit "when unsure, keep it" rule) and pick per system on a fixed pilot of 12 cases, as a
recorded step, before the full run. All settings fixed and recorded (temperature 0, seed, context
size, max tokens).

## Proof that the runs are real (the earlier benchmark failed here)
- Every model call saves the full request, the full raw response, the server's reported timings and
  token counts, and a timestamp, under `results/raw/<system>/<variant>/<case>.json`.
- `harness/verify_run.py` refuses to produce a report unless every scored row has a raw file whose
  response hash matches, the server's token counts are present, and no latency is below a
  physically plausible floor for a model call (state the floor and why). The words "sim", "simulated"
  or "estimated" must not appear in any result row.
- The report states the machine, GPU or CPU, llama.cpp version, model file hash.

## Datasets
- `dataset/SCHEMA.md`: one JSON object per line: `id`, `kind` ("request" | "document"), `tier`
  (easy / medium / hard), `category`, `input` (exactly what the remover receives), `must_keep` (list
  of exact substrings of `input`), `should_remove` (list of exact substrings), `notes`.
  `harness/validate_cases.py` checks every span is an exact substring, spans do not overlap between
  the two lists, every placeholder, mark and attached line is covered by `must_keep`, and prints tier
  and category counts.
- `dataset/seed_cases.jsonl`: 24 cases you write and validate: 16 requests and 8 documents.
  Requests must include: plain transfers with a reason; a reason that CONTAINS a condition ("send
  <amount_1> to <name_1> for the logo work only if my balance is above <number_1>"); negations;
  several steps joined by "then"; chatty and typo-ridden text; a request with a `<paste>` block whose
  pasted text has filler; a request with an attached line; a request with NOTHING to remove (the
  right output is the input); a request where the "reason" is in fact the instruction ("pay the
  invoice for the logo work" where the invoice is the attached document); Hinglish or mixed-language
  filler, since the team's users write that way.
  Documents: invoices and payment notes of realistic length with letterhead, greetings, bank details,
  terms, signatures as removable text and payee, amount, token, due date as text to keep.
- `dataset/legacy_100.jsonl`: the teammate's 100 prompts converted to this schema as far as it can be
  done mechanically (raw values, no placeholders); mark it clearly as a secondary set and say in the
  README what its `must_keep` / `should_remove` annotations were derived from.
- `dataset/GENERATOR_INSTRUCTIONS.md`: the brief for a generator agent (Gemini 4 Hydrogen, medium or
  high) to write 240 requests (40% easy, 35% medium, 25% hard) and 60 documents in four length
  bands: about half a page, 2 pages, 8 pages and 30 pages of text (15 each), so the claim "quality
  falls with length" is tested on real lengths. It must run `validate_cases.py` and fix every error.
- Long documents: define ONE chunking rule (by paragraph, under a stated token budget that fits the
  0.5B model's context with the prompt) and apply it identically for every system; the report gives
  results per length band.

## Decision rule to print at the end of the report
State these thresholds and report pass or fail per system, for requests and for documents separately:
after-guard harmful deletion rate at most 1% with the upper end of its 95% interval at most 3%;
after-guard removal recall at least 50%; median latency at most 300 ms per request on the stated
hardware. A system that fails the first is not safe to put in front of the planner whatever its
recall. If no system passes, say so plainly.

## Files
`README.md` (start to finish for the benchmark agent, including a dry run on the 12 pilot cases
first), `ORCHESTRATOR_PROMPT.md` (the first message to give that agent: self-contained, with the hard
rules: real runs only, no simulated rows, save every raw response, do not edit reference annotations
to make a system pass, report exactly what was and was not run), `MODELS.md`, `prompts/`, `grammar/`,
`dataset/`, `harness/` (`segmenter.py`, `rules_layer.py`, `run_bench.py`, `score.py`,
`verify_run.py`, `report.py`, `validate_cases.py`), `results/.gitkeep`.
Python 3.11+, standard library plus `requests` only (imported lazily, so `--help` and the validator
work without it).

## Check your own work before finishing
Run the validator on the seed cases until it reports no errors; run the scorer on S0 (identity)
outputs for the seed cases and confirm it reports 0% harmful deletion and 0% removal recall; run it on
a hand-made "delete everything in should_remove" output and confirm 100% recall and 0% harmful
deletion; run it on a hand-made bad output (a placeholder deleted, a word added) and confirm both
violations are caught. Put these three self-checks in `harness/selftest.py`.

## Surface in `docs/surfaced/BENCH3.md`
What you took from the teammate's material and what you left out and why; every part of the harness
you could not test (anything that needs a model server); your reasoning for the latency floor.

## When you finish
The file list, the output of the validator and of `selftest.py`, the surfaced entries, and anything
not done with the reason.
