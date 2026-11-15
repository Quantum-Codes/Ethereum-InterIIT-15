# Review: how the "personal info remover" model was benchmarked

A teammate benchmarked a small local model (Qwen2.5 0.5B) whose job is to delete text that is useless
for the transaction (for example "for the logo work") from a request or a document, before the planner
or the document reader sees it. The team suspects the benchmark may be wrong. Your job is to find out
exactly what was measured and whether the numbers can be trusted. This is a REVIEW: change no project
code.

Material (read every file in full): `reference_experiments/personal_info_remover/personal info remover/`
- `BENCHMARK_RESULTS.md`, `dataset_100.py`, `ethereum_transactions_dataset.json`,
  `benchmark_results_100.csv` (ignore the `.xlsx`, it is the same data),
  `benchmark_docs_results.csv`, `benchmark_docs_results.json`.
The teammate's own chat summary of the document run: "60 documents parsed, 30 to 50 pages; above 50
pages accuracy falls to about 70%, below 50 it is 80 to 90%."

You may write ONLY `docs/review/PII_REMOVER_BENCH_REVIEW.md`.
You may run commands, but only your own short read-only Python one-liners or scripts (saved nowhere, or
under the system temp folder) that load the csv and json files to recompute statistics, using
`.venv/Scripts/python.exe -I`. Do NOT execute `dataset_100.py` or any file from that folder, do not
install anything, no network, no git.

## Questions to answer, each with evidence (file, row or key, quoted values)
1. **What exactly is the task?** Input, expected output, and how the model was prompted (find the
   prompt text if it is recorded; say so if it is not).
2. **What is "accuracy" here?** Find the scoring rule in the files. Is it exact match, token overlap,
   "all required fields kept", a model judging itself, or something else? Recompute the headline
   numbers from the raw rows and say whether they match the summary.
3. **Is the metric the right one for our use?** For us two different errors matter:
   (a) the model deletes something the transaction NEEDS (recipient, amount, token, a condition such
       as "if", "only", "not", "half", a deadline) -> wrong or failed transaction;
   (b) the model keeps something it should have removed -> a privacy miss, not a safety problem;
   (c) the model ADDS or rewrites words -> possible changed meaning.
   Does the benchmark separate these? Compute each rate yourself from the raw data where the data
   allows, with counts. If it cannot be computed, say what is missing.
4. **Dataset quality.** How were the 100 prompts and the documents made (hand-written, template, model
   generated)? How varied are they? Are the "expected" outputs correct: check at least 20 prompt rows
   and 10 document rows by hand and list every one where the expected answer is itself wrong or
   debatable. Are there near-duplicates? Is there any leak between what the model saw and the answer?
5. **The document run.** What is a "document" here (real PDFs, generated text, how long in tokens)?
   A 0.5B model has a small context window: was each document fed whole, truncated, or chunked? Does
   the "accuracy falls above 50 pages" finding follow from the data or could it be truncation? Is 60
   documents in buckets enough to support 70% versus 80 to 90% (give the bucket sizes and a rough
   uncertainty)?
6. **Placeholders and marks.** In our pipeline the model will see text where addresses, amounts and
   names are already placeholders such as `<crypto_address_1>`, `<amount_1>`, `<name_1>`, with
   `<paste>...</paste>` marks and lines like `[attached: document1.pdf (<doc_1>) contains ...]`. Was the
   model tested on text of that shape, or on raw addresses and amounts? If raw, say plainly that the
   benchmark does not tell us how it behaves on our real input.
7. **Run settings.** Model file and quantisation, temperature, max tokens, constrained output or
   free text, hardware, latency per item. Anything missing that makes the run not reproducible.
8. **Verdict.** In plain words: which claims are supported, which are not, and what the smallest
   additional experiment is that would settle whether this model is safe to put in the flow (give the
   exact design: inputs, metric for each of the three error types, pass thresholds you would defend).

Write for a reader who has not opened the folder: full sentences, define any term on first use, lead
with the verdict, then the evidence. Be exact about what you verified by recomputation and what you
only read in the teammate's summary. If something looks wrong but you are not sure, say so and say what
would confirm it.
