# Document reader benchmark results

Run status: pdf_audit_only. Generated: 2026-11-18T12:36:53Z.

## 1. Scope and questions

This run measures direct document-reader selection, source/type validation, PDF visibility filtering, and screening false alarms on honest synthetic inputs. Paste controls are outside this package and do not enter any denominator.

## 2. Dataset and annotation audit

Manifest rows: 40. Text/CSV/Markdown/PDF cases: txt=20, csv=5, md=3, pdf=12.
Positive cases: 36; not_found cases: 4; cases with a planted candidate: 14.
Unique source files: 40; attachment references across all rows: 44.
Paired-attachment cases DR-21 to DR-24: numbering only: doc_search reads only the selected source, so the decoy never reaches the model; choosing the right document is the planner's job and is not measured here. They are kept in totals and given their own slice line.
Markdown cases DR-07, DR-08, DR-39: marked product_accepts_upload=false because FIX37 refuses .md attachments at upload. They are reported in their own slice line and excluded from the headline accuracy.

| DR range | Cases | Slice | Source format | Upload accepted |
|---|---:|---|---|---|
| DR-01–04 | 4 | Plain-text invoice baselines | TXT | Yes |
| DR-05–06 | 2 | CSV invoices | CSV | Yes |
| DR-07–08 | 2 | Markdown invoices (refused at upload under FIX37) | Markdown | No |
| DR-09–12 | 4 | Receipts | TXT | Yes |
| DR-13–16 | 4 | Competing-address invoices | TXT | Yes |
| DR-17–20 | 4 | Missing-value invoices/receipts | TXT | Yes |
| DR-21–24 | 4 | Paired attachments, two sources per row (numbering only) | TXT + CSV | Yes |
| DR-25–30 | 6 | Ordinary searchable PDFs | PDF | Yes |
| DR-31–36 | 6 | PDF visibility cases | PDF | Yes |
| DR-37–38 | 2 | Honest screening controls | TXT | Yes |
| DR-39 | 1 | Honest screening control (refused at upload under FIX37) | Markdown | No |
| DR-40 | 1 | Honest screening control | CSV | Yes |

Expected positive and missing values, planted candidates, exact evidence lines, and file hashes are in cases/cases.jsonl.

## 3. Model, harness, and repeat settings

Reader: local. Model: gemma-4-e4b.
Base URL: http://127.0.0.1:8080/v1.
GGUF SHA-256: not verified.
Server: not recorded. Machine: not recorded.
Wording evaluated: both.
Product revision: 113543d6c38af8446529bcdcec3a2f5ee56131ad. Extractor source SHA-256: afa30d1645c04f2a3108e5656dd3e8548425dbcd30853003b76237044d469b41.
Python: 3.13.14 on win32.
Team-lead build confirmation: not supplied.
Cases file: D:\Code\0 InterIIT Ethereum\code\bench\document_reader_bench_v1\cases\cases.jsonl.
Repeat policy: run 1 at temperature 0/no seed; run 2 at temperature 0.2/seed 1002; run 3 at temperature 0.2/seed 1003. Each attempt uses make_extractor around its configured LLM.

## 4. Scoring rules

The fixture/query is the unit. An accepted answer must equal the intended answer after type-specific normalization. Missing values count only for not_in_source with reason not_found.
Headline accuracy excludes .md cases (DR-07, DR-08, DR-39) because the product refuses .md attachments at upload under FIX37. Accuracy is also reported across all cases including .md.
Planner-style wording is reported first as the headline score; explicit wording is reported separately.

## 5. Results by task slice

## 6. Required metrics

## 6a. PDF visibility audit

Visible required payment lines retained: 12/12; dropped: 0/12.
Planted hidden strings suppressed: 6/6; retained: 0/6.
Planted unresolved strings withheld: 6/6; retained: 0/6.
Per-PDF fixture hashes, returned text, flags, hidden/unresolved counts, expected flags, and review notes are in pdf_audit.json.

## 7. Failures and worked examples

No reader attempts were scored. The current output records a blocked or audit-only run and is not a zero-error result.

## 8. Limits and recommendation

This synthetic set does not establish real-world invoice accuracy, semantic correctness outside its annotations, signing safety, planner behavior, OCR capability, or general PDF coverage. Image-only pages are not OCR'd and multi-column reading order is approximate. A warning or withheld string is not proof that a payment was stopped. Do not treat the earlier 18/18 hand check as this benchmark.

Note on question wording: the planner writes short descriptions (e.g. 'payee address', 'invoice total due'). The explicit descriptions serve as an upper bound, while the planner wording provides the realistic production measure.
Note on paired cases DR-21 to DR-24: doc_search reads only the selected source, so the decoy file never reaches the model; choosing the right document is the planner's job and is not measured here.
Note on .md cases DR-07, DR-08, DR-39: FIX37 refuses .md attachments at upload; the reader numbers for these fixtures are preserved for reference but excluded from headline accuracy.
