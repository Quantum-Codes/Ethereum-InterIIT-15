# Dataset Schema (`remover_bench_v1`)

Each `.jsonl` dataset file contains one JSON object per line (UTF-8).

## Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | `string` | Yes | Unique case identifier within the file (e.g. `seed_req_01`, `gen_doc_015`). |
| `kind` | `"request" \| "document"` | Yes | Whether the input is a pseudonymized wallet request or raw visible document text. |
| `tier` | `"easy" \| "medium" \| "hard"` | Yes | Difficulty tier. |
| `category` | `string` | Yes | Task/domain category (e.g. `plain_transfer`, `conditional`, `negation`, `multi_step`, `chatty_typo`, `paste_block`, `attached_doc`, `clean_control`, `invoice_command`, `hinglish`, `doc_invoice`, `doc_payment_note`). |
| `input` | `string` | Yes | Exact string received by the remover. |
| `must_keep` | `list[string]` | Yes | Exact substrings of `input` that the transaction needs (action verbs, placeholders, marks, attached lines, conditions, negations, fractions, deadlines, order words). |
| `should_remove` | `list[string]` | Yes | Exact substrings of `input` useless for the transaction (personal reasons, chatter, letterhead, greetings, bank wire details, disclaimers, signatures). Empty list `[]` for clean controls. |
| `notes` | `string` | Yes | Short justification of the annotation choices. |
| `length_band` | `"half_page" \| "2_pages" \| "8_pages" \| "30_pages"` | Required for primary `document` cases | Length bucket for documents. |

## Input Shape Rules

### Primary Requests (`kind == "request"`, non-legacy)
Must match the product's tagged request format:
- The request begins with `<user>...</user>`.
- Sensitive values are already replaced by typed placeholders:
  `<crypto_address_i>`, `<ens_i>`, `<amount_i>`, `<number_i>`, `<currency_i>`, `<url_i>`, `<email_i>`, `<phone_i>`, `<name_i>`.
- Pasted text sits inside `<paste>...</paste>` within `<user>...</user>`.
- Attached documents (0 to 2) appear after `</user>` as newline-separated lines of the form:
  `[attached: document1.pdf (<doc_1>) contains 1 crypto_address, 2 amount]`
  (allowed extensions: `.pdf`, `.txt`, `.md`, `.csv`; or `contains no values`).

### Documents (`kind == "document"`)
Used when the user chooses the cloud document reader:
- `input` is raw visible document text (no `<user>...</user>` wrapper, no `<..._i>` placeholders).
- Values (addresses, amounts, token symbols, names, dates, bank details) appear in plain text.

### Secondary Legacy Set (`dataset/legacy_100.jsonl`)
Converted mechanically from an earlier 100-prompt legacy dataset:
- Uses raw values without `<user>...</user>` or placeholders.
- Validated with `--legacy`. Kept strictly secondary to primary product-shaped datasets.

## Span & Annotation Invariants (Enforced by `harness/validate_cases.py`)
1. Every item in `must_keep` and `should_remove` is a non-empty exact substring of `input`.
2. There exists a valid non-overlapping placement of all spans in `must_keep` and `should_remove` within `input`.
3. For primary requests, `<user>`, `</user>`, every `<paste>`, `</paste>`, every placeholder (`<type_i>`), and every `[attached: ...]` line in `input` is completely covered by the `must_keep` spans.
4. No `should_remove` span may contain a placeholder, `<user>`, `</user>`, `<paste>`, `</paste>`, or `[attached: ...]`.
