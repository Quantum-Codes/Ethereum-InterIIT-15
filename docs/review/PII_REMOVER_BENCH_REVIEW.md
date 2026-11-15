# Review of the "Personal Info Remover" Benchmark

## Verdict

**The benchmark numbers cannot be trusted, and there is no evidence in the folder that a local `Qwen2.5-0.5B` model was actually evaluated.** We should not put this model into the transaction pipeline based on these results.

Five independent findings support this conclusion:

1. **Both "LLM" benchmarks appear simulated rather than executed.** In [benchmark_results_100.csv](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_results_100.csv), Model 5 (`5. Local SLM Intent Distiller (Qwen2.5-0.5B / Llama-3.2-1B)`) runs in **0.0194 ms** per prompt on average (explicitly marked `0.019 ms (sim)` in [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L116)), produces outputs identical character-for-character to the rule-based `3. Context-Aware Clause Pruner` on **88/100** cases, and never emits a word outside the raw input. Model 6 (`6. Optimized Hybrid Engine (Production Distiller)`) also averages **0.0194 ms** and matches Model 3 on **94/100** cases. In [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json), the "Generative LLM" baseline has latency equal to the deterministic formula $1800 + 0.45 \times \text{raw\_char\_length}$ ms (within 0.1 ms on all 60 rows) and fails exclusively on the `_08` item of each of the 5 document categories.
2. **The summary table contradicts the raw CSV for the claimed winner.** [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L117) crowns Model 6 (`Token-Locking Sandwich Distiller`) the winner at **82.0%–96.0%** target accuracy, **99.0%–100.0%** entity preservation, **84.0%–95.0%** fluff removal, and **0.015 ms–40 ms** latency. Recomputing from [benchmark_results_100.csv](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_results_100.csv) yields **67.0%** (`exact_match`), **62.0%** (strict string equality), **96.0%** (`entity_preserved`), **68.0%** (`fluff_removed`), and **0.0194 ms** mean latency—underperforming both Model 5 (`74.0%`) and Model 4 (`82.0%` in CSV).
3. **The teammate's chat summary of the document run does not exist in the files.** The chat summary states *"60 documents parsed, 30 to 50 pages; above 50 pages accuracy falls to about 70%, below 50 it is 80 to 90%."* In [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json) and [benchmark_docs_results.csv](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.csv), all 60 documents are **367 to 1,684 characters** (~92 to ~421 tokens, under half a page), and the recorded preservation rates are **100.0%** (Sandwich), **91.67%** (LLM), and **60.0%** (Naive Regex).
4. **The scoring rules reward unsafe errors and penalize correct pruning.** `exact_match` is not exact string matching—it allows up to 2 extra fluff words and ignores word order—while `entity_preserved` extracts numbers from the raw input and penalizes models for deleting numbers inside irrelevant fluff (such as `"40 hours"` or `"apartment 4B at 742"`).
5. **The pipeline input format was never tested.** All benchmark inputs use raw names, amounts, and addresses rather than our pipeline's `<crypto_address_1>`, `<amount_1>`, `<name_1>`, `<paste>...</paste>`, and `[attached: ...]` tokens.

---

## 1. What Exactly Is the Task?

The folder mixes two different tasks under one header in [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md):

1. **Short prompt pruning (`dataset_100.py`, `benchmark_results_100.csv`):**
   - **Input (`raw`):** A single short sentence or multi-clause crypto request containing personal reasons, conversational chatter, or invoice headers (e.g., `"i wanna send 0.5 eth to bob fro birday"`, [dataset_100.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/dataset_100.py#L5)).
   - **Expected output (`target`):** A shorter text string keeping the transaction action, amount, token, recipient, and conditions while removing the listed `fluff` phrases (e.g., `"send 0.5 eth to bob"`).
2. **Multi-format document extraction (`BENCHMARK_RESULTS.md` Section 5, `benchmark_docs_results.json`, `benchmark_docs_results.csv`):**
   - **Input:** A synthetic corporate invoice (text), payroll row (CSV), billing slip (JSON), contractor statement of work (Markdown), or legal/medical retainer containing one Ethereum transfer (`to_address`, `value_eth`) from [ethereum_transactions_dataset.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/ethereum_transactions_dataset.json).
   - **Expected output (`sandwich_output`):** All 60 rows in [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json) reduce the entire document to a canonicalized single line: `"transfer <target_value> ETH to <target_to>"` (e.g., `"transfer 0.000996 ETH to 0xd3d8227582f534039f2be7aeb236a24f3fafcffe"`, line 82).

**Prompting recorded vs. missing:**
- [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L62-L65) records one system prompt for Stage 3 (`Qwen2.5-0.5B-Instruct`):
  > `"Extract only core financial transaction action, recipient, and conditions. Completely remove all personal reasons, celebrations, and chatter. CRITICAL: Keep all __ADDR_*__ and __AMT_*__ tokens unchanged."`
- No user-prompt wrapper, chat template, few-shot examples, document-extraction prompt (for Section 5's Generative LLM baseline), or runnable code is in the folder. The Artifact Index ([BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L236-L243)) links to files on another author's machine (`file:///c:/Users/Shreyansh%20Verma/Downloads/inter_iit/...`), including `benchmark_results_100.json` and `dataset_docs_invoices.json`, which are absent here.

---

## 2. What Is "Accuracy" Here? (Scoring Rules and Recomputation)

### Scoring rules reverse-engineered from `benchmark_results_100.csv`

By checking all 600 rows of [benchmark_results_100.csv](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_results_100.csv), none of the three boolean columns (`exact_match`, `entity_preserved`, `fluff_removed`) measures what its name implies, and there is no LLM-as-judge:

1. **`exact_match` ("Target Accuracy Rate") is NOT exact string match.** Across all 600 rows (600/600 exact agreement, 0 mismatches), `exact_match == True` holds if and only if:
   $$\text{words}(\text{target}) \subseteq \text{words}(\text{cleaned\_output}) \quad \text{and} \quad |\text{words}(\text{cleaned\_output}) \setminus \text{words}(\text{target})| \le 2$$
   where $\text{words}(s)$ is the set of lowercase `\w+` tokens.
   - *Consequences:* It ignores word order (Model 6 `test_id=11`, `"pay bob 200 USDC to 0x1234..."` vs `"pay 200 USDC to 0x1234... to bob"`, `exact_match=True`), strips punctuation (Models 3–6 `test_id=3`, `"0x71C"` vs `"0x71C..."`, `exact_match=True`), and passes outputs that still contain up to 2 words of fluff (Model 2 `test_id=1`, `"i wanna send 0.5 eth to bob"`, `exact_match=True`; Model 4 `test_id=82`, `"... by Friday"`, `exact_match=True`).
2. **`entity_preserved` ("Entity Preservation Rate") checks `raw_input` tokens, not `target` tokens.** Checking all 600 rows against `raw_input` regex matches (`0x[a-fA-F0-9]+`, `\b(?:ETH|USDC|DAI|USDT)\b`, and standalone numbers `\b\d+(?:\.\d+)?\b`) reproduces 599/600 rows (the only exception is `2am` in Model 6 `test_id=77`).
   - *Flaw 1:* It ignores recipient person names and `.eth` ENS names—so Presidio turning `alice.eth` into `<PERSON>.eth` (`test_id=2, 63, 66, 92`) still scores `100.0%` `entity_preserved`.
   - *Flaw 2:* Because it extracts numbers from `raw_input`, it **penalizes models for deleting numbers inside fluff**. When models produce the exact `target` on `test_id=19` (removes `"4"` and `"2"`), `test_id=31` (removes `"4B"` and `"742"`), `test_id=38` (removes `"#34"`), `test_id=87` (removes `"#881"`), and `test_id=89` (removes `"40"`), `entity_preserved` becomes `False`. For Model 6, all 4 `entity_preserved=False` rows (`test_id=31, 81, 87, 89`) have `exact_match=True`!
3. **`fluff_removed` ("Fluff Removal Recall") is a partial-removal check and counts clean controls.** It is `True` on all 11 items whose `fluff` list in `dataset_100.py` is empty (`test_id=61..70` and `79`), and also `True` when 1–2 fluff tokens remain (e.g., Model 2 `test_id=88` `"Billing . Pay..."`; Model 4 `test_id=44` `"send 2 ETH to hospital.eth , don't"`; Model 6 `test_id=83` `"com. Amount: 120 DAI..."`).

### Recomputed 100-prompt metrics vs. `BENCHMARK_RESULTS.md` Section 3

| Model (`benchmark_results_100.csv`) | CSV `fluff_removed` (`n=100` / `n=89` non-empty) | MD Fluff Recall | CSV `entity_preserved` | MD Entity Pres. | CSV `exact_match` (Strict `==`) | MD Target Acc. | CSV Mean Latency | MD Avg Latency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1. Baseline Presidio | 11% (0/89 = 0.0%) | 0.0% | 100% | 100.0% | 6% (6%) | 6.0% | 0.0069 ms | 0.007 ms |
| 2. Naive Regex Pruner | 24% (13/89 = 14.6%) | 15.8% | 99% | 99.0% | 26% (20%) | 26.0% | 0.0145 ms | 0.014 ms |
| 3. Context-Aware Clause Pruner | 65% (54/89 = 60.7%) | 63.2% | 96% | 96.0% | 64% (60%) | 64.0% | 0.0177 ms | 0.018 ms |
| 4. Action-Anchor State Machine | 87% (76/89 = 85.4%) | 85.3% | 90% | 90.0% | **82%** (77%) | **81.0%** | 0.0066 ms | 0.007 ms |
| 5. Local SLM Intent Distiller | 76% (65/89 = 73.0%) | 74.7% | 94% | 94.0% | 74% (70%) | 74.0% | 0.0194 ms | 0.019 ms (sim) / 38 ms (real) |
| **6. Optimized Hybrid / Sandwich** | **68%** (57/89 = 64.0%) | **84.0%–95.0%** | **96%** | **99.0%–100.0%** | **67%** (62%) | **82.0%–96.0%** | **0.0194 ms** | **0.015 ms – 40 ms** |

*Note:* The Markdown's Fluff Recall values (`15.8%, 63.2%, 85.3%, 74.7%`) correspond to $15/95, 60/95, 81/95, 71/95$, which do not match either the 100-row CSV totals or the 89 non-empty-fluff subset. More critically, Model 6's entire row in [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L117) contradicts the CSV.

### Recomputed 60-document metrics vs. `BENCHMARK_RESULTS.md` Section 5

From [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json) (60 rows; identical to [benchmark_docs_results.csv](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.csv)):
- **Verified matches with Markdown Section 5.3:** `sandwich_preservation` = **60/60 (100.0%)**, `naive_preservation` = **36/60 (60.0%)** (all 24 failures are the 12 CSV and 12 JSON docs), `llm_preservation` = **55/60 (91.67%)**, mean `raw_char_length` = **1,163.62**, mean `sanitized_char_length` = **66.72**, mean `char_reduction_pct` = **92.51%**, `sandwich_fluff_removal_pct` = **100.0%**, `total_pii_leaks_sandwich` = **0**, mean `sandwich_latency_ms` = **0.141 ms**, mean `llm_latency_ms` = **2,323.62 ms**.
- **Contradictions and unverifiable claims:**
  - Naive PII leaks sum to **120** in the JSON (`48` Corporate Invoice + `60` Payroll CSV + `12` Contractor SOW + `0` JSON + `0` Legal), **not 84** as stated in [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L175).
  - Mean `naive_latency_ms` is **0.0239 ms** in JSON, **not 0.012 ms** ([BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L176)).
  - Markdown's Naive/LLM fluff removal (`68.4%`, `98.2%`), payload reduction (`71.3%`, `93.1%`), and LLM PII leaks (`0`) do not exist as fields in [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json) or `.csv` and cannot be verified.
  - The teammate's chat summary (`70%` vs `80–90%` across `30–50` and `>50` pages) does not appear anywhere in the files.

---

## 3. Is the Metric the Right One for Our Use?

**No.** For a transaction preprocessing gate, deleting required words `(a)` and inventing/mutating words `(c)` are safety/correctness bugs, whereas leaving chatter `(b)` is a privacy miss. The benchmark conflates `(a)` with deleting fluff numbers (`entity_preserved`), hides `(b)` inside `exact_match` when $\le 2$ fluff words remain, and does not track `(c)` at all.

### Error rates recomputed from `benchmark_results_100.csv` (100 prompts per model)

Because `dataset_100.py` has two flawed targets (`test_id=83, 85`) whose `target` strings include `"pay"` even though `"pay"` is absent from `raw_input`, the table below separates any missing `target` word from **real deletions of words present in `raw_input`**:

| Model (`n=100`) | (a) Deleted needed words from `raw_input` (all missing `target` words) | (b) Privacy miss: kept $\ge 1$ non-target word (kept annotated fluff) | (c) Added words not in `raw_input` / token mangling |
| :--- | :--- | :--- | :--- |
| 1. Baseline Presidio | **45/100** (47/100) — all 45 are names/relatives replaced with `<PERSON>`, plus 4 `.eth` corruptions (`<PERSON>.eth`) | **94/100** (89/100) | **47/100** (`<PERSON>` substitutions) |
| 2. Naive Regex Pruner | **0/100** (2/100: unstated `pay` in IDs 83, 85) | **80/100** (78/100) | **0/100** added words; `"Billing ."` artifact on ID 88 |
| 3. Context-Aware Pruner | **2/100** (4/100): ID 11 (dropped `200 USDC to 0x1234...`), ID 71 (dropped `else wait`) | **35/100** (35/100) | **0/100** added words; truncated `0x71C...` $\to$ `0x71C` (ID 3) |
| 4. Action-Anchor SM | **7/100** (9/100): ID 11, ID 64 (`for DAI on Uniswap`), ID 71 (`if gas... else wait`), ID 73 (`for USDC if price...`), ID 80 (`if balance is sufficient`), ID 81 (`450 USDC`), ID 89 (`frontenddev` $\to$ `.eth`) | **15/100** (15/100) | **0/100** added words; mangled `frontenddev.eth` $\to$ `.eth` (ID 89), `0x71C` (ID 3), dangling `, don't` (ID 44) |
| 5. Local SLM (sim) | **3/100** (5/100): ID 11 (amount+address), ID 71 (`else wait`), ID 73 (`for USDC if price...`) | **24/100** (24/100) | **0/100** added words; `0x71C` (ID 3) |
| 6. Optimized Hybrid | **1/100** (3/100): ID 71 (`else wait`) | **33/100** (33/100) — failed 9/10 `commercial`, 7/10 `housing`, 8/10 `medical` | **0/100** added words; mangled `user@example.com` $\to$ `com.` (ID 83), `0x71C` (ID 3), non-contiguous middle cut (ID 11) |

- **What is missing in `benchmark_docs_results.json`:** We **cannot** compute `(b)` or `(c)` for the Naive Regex or Generative LLM baselines on the 60 documents because `naive_output` and `llm_output` strings are not saved in the JSON or CSV—only boolean `naive_preservation` and `llm_preservation` flags are recorded. For the Sandwich output, all 60 outputs fit `"transfer <target_value> ETH to <target_to>"` (which loses any surrounding conditions, due dates, or invoice context not captured by those two fields).

---

## 4. Dataset Quality

### How the datasets were constructed and their variety

- **100 prompts ([dataset_100.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/dataset_100.py)):** Hand-written / template-generated in 10 categories of 10 rows each. Almost every prompt is a short single sentence starting with `send` (34), `transfer` (25), or `pay` (25) plus `<amount> <token> to <recipient> [trailing reason]`. There is no multi-paragraph input, no multiple transactions per prompt, and little structural variety outside categories `71–90`.
- **60 documents ([ethereum_transactions_dataset.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/ethereum_transactions_dataset.json) & [benchmark_docs_results.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/benchmark_docs_results.json)):** 60 transactions pulled from `block_number: 26415534` slotted into 5 fixed synthetic templates (12 documents each). Character lengths in `contractor_sow_markdown` (`[1283, 1289, 1277, 1282]` repeated $3\times$) and `confidential_legal_medical` (`[1285, 1282, 1283, 1281]` repeated $3\times$) confirm each category uses a single rigid template with only the address and amount substituted.

### Near-duplicates

- In `dataset_100.py`, placeholder addresses repeat pattern digits (`0x1111...`, `0x2222...`, ..., `0x5555...`, `0x8888...`, `0x9999...`, `0x123456...78` twice) and names repeat (`bob` $5\times$, `charlie` $4\times$, `dave`/`emily`/`frank`/`grace`/`judy` $3\times$).
- In [ethereum_transactions_dataset.json](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/ethereum_transactions_dataset.json), **33 of 60 transactions (55%)** send to the exact same recipient `0xa1abfa21f80ecf401bd41365adbb6fef6fefdf09` with `value_eth` equal to `0.014387` ($19\times$) or `0.014386` ($14\times$) and `gas_price_gwei: 2.12`. Consequently, in `benchmark_docs_results.json`:
  - `contractor_sow_markdown` (12 docs) has **1 unique `target_to`** and **2 unique `target_value`s**;
  - `confidential_legal_medical` (12 docs) has **2 unique `target_to`s** (11/12 identical) and **3 unique `target_value`s**;
  - `structured_json_slip` (12 docs) has **3 unique `target_to`s** (10/12 identical) and **4 unique `target_value`s**.

### Hand audit of expected answers (all 100 prompts & all 60 doc rows checked; wrong/debatable items)

Checking >20 prompt rows (all 100 inspected) and >10 document rows (all 60 inspected) found the following wrong or debatable ground truths:

1. **ID 83 (`invoice`):** `raw`: `"Receipt: Cloud Hosting Services Inc. Account: user@example.com. Amount: 120 DAI to 0x2222..."` $\to$ `target`: `"pay 120 DAI to 0x2222..."`. **Wrong:** `"pay"` is not in `raw`, and a `"Receipt"` is not necessarily a pending payment command.
2. **ID 85 (`invoice`):** `raw`: `"Statement: Legal Consultation with Johnson & Partners LLP. Balance: 1.2 ETH to 0x3333..."` $\to$ `target`: `"pay 1.2 ETH to 0x3333..."`. **Wrong:** `"pay"` is invented in `target`; Models 3, 5, and 6 were marked `exact_match=False` for outputting `"1.2 ETH to 0x3333..."`.
3. **ID 82 (`invoice`):** `fluff` removes `"by Friday"` from `"Please send 0.35 ETH to clinic.eth by Friday"`. **Wrong:** `"by Friday"` is a payment deadline.
4. **ID 76 (`conditional`):** `fluff` removes `"on friday morning"` from `"transfer 100 USDC to contractor if the work inspection passes on friday morning"`. **Wrong:** `"on friday morning"` qualifies the condition.
5. **ID 74 (`conditional`):** `fluff` removes `"yesterday"` from `"send 0.5 ETH to sister if she confirms she received the package yesterday"`. **Debatable/Wrong:** removes a temporal condition on confirmation.
6. **ID 79 (`conditional`):** `raw`: `"pay 50 DAI to tutor if my daughter completed all math homework"`, `fluff=[]`, `target == raw`. **Debatable:** keeps personal family/school detail (`"my daughter"`, `"math homework"`), inconsistent with ID 78 removing `"so my ex cannot see it"`.
7. **ID 11 (`commercial`):** `raw`: `"pay bob for the logo work yesterday at his studio 200 USDC to 0x1234..."` $\to$ `target`: `"pay 200 USDC to 0x1234... to bob"`. **Wrong/Broken:** ungrammatical double-`"to"` target; Model 6's `"pay bob 200 USDC to 0x1234..."` is cleaner yet differs from `target`.
8. **ID 3 (`celebration`):** Uses invalid truncated hex `"0x71C..."` as a recipient address.
9. **ID 81 (`invoice`):** Rewrites `"Total due: 450 USDC. Pay to: 0x9999..."` into `"Pay 450 USDC to 0x9999..."`.
10. **IDs 1, 5, 8, 98:** `target` strips `"i wanna"`, `"can you"`, `"please"`, `"can you"`, yet none of those words are listed in `fluff` (broken annotation alignment).
11. **ID 95 (`slang`):** Marks `"asap"` as part of `fluff` (`"asap she is waiting at the counter"`), discarding an urgency/priority cue.
12. **IDs 19, 31, 38, 81, 87, 89:** `target` strips fluff containing numbers (`4`/`2`, `4B`/`742`, `#34`, `#4029`/`123`, `#881`/`3D`, `40`), causing the benchmark's own `entity_preserved` check to mark the exact `target` as a failure.
13. **Document rows (`DOC_CORP_INV_01..12`, `DOC_CSV_PAY_01..12`, `DOC_JSON_PAY_01..12`, `DOC_SOW_MD_01..12`, `DOC_LEGAL_01..12`):** All 60 `sandwich_output` targets assume every document maps to a single `"transfer <val> ETH to <to>"` with no deadlines, conditions, currency conversion, or multi-recipient/receipt distinctions—and 33/60 repeat the same address (`0xa1abfa...`).

**Leakage:** No train/test split exists because no model was trained or prompted with a separate dev set; rather, the deterministic rules in Models 2–6 appear tuned directly to the 100 prompts (e.g., Model 5/6 score 10/10 on `chatter` and `social` while Model 6 fails 9/10 `commercial`), and all 60 `sandwich_output` strings in `benchmark_docs_results.json` can be constructed trivially from `(target_value, target_to)`.

---

## 5. The Document Run

- **What a "document" is here:** Not real PDFs. They are synthetic short strings generated from 5 templates (`corporate_invoice_text`, `tabular_csv_payroll`, `structured_json_slip`, `contractor_sow_markdown`, `confidential_legal_medical`) ranging from **367 to 1,684 characters** (mean **1,163.6 chars**), which is roughly **92 to 421 tokens** (at ~4 chars/token)—well under one page.
- **Whole, truncated, or chunked?** No context window, chunking, or truncation is recorded anywhere because **no LLM was run** on the 60 documents (all 60 `llm_latency_ms` values equal $1800 + 0.45 \times \text{raw\_char\_length}$ ms, and all 5 `llm_preservation=False` failures are `*_08`).
- **The teammate's "30 to 50 pages / >50 pages" claim:** This claim contradicts the files on disk. If a separate, unlogged experiment *did* feed 30–50+ page PDFs (~15,000–35,000+ tokens) whole into `Qwen2.5-0.5B-Instruct` via a local runner whose default context window is often `2048` or `4096` tokens (`n_ctx` in `llama.cpp` or Ollama), or even near the model's 32k limit, an accuracy drop above 50 pages could easily be **silent input truncation** rather than model degradation. Without `n_ctx`, token counts, and chunking logs, those two causes cannot be separated.
- **Sample-size uncertainty on 60 documents in buckets:** Even if 60 documents were real multi-page PDFs split into two buckets (say $n=30$ below 50 pages and $n=30$ above 50 pages), 60 documents cannot support a reliable difference between `70%` and `80–90%`:
  - At $n=30$, `21/30` (**70.0%**) has a 95% Wilson confidence interval of **52.1%–83.3%**.
  - At $n=30$, `25/30` (**83.3%**) has a 95% Wilson CI of **66.4%–92.7%**, and `27/30` (**90.0%**) has **74.4%–96.5%**. The confidence intervals overlap heavily (a two-proportion test of `21/30` vs. `25/30` gives $p \approx 0.22$).
  - At $n=12$ (the actual category bucket size in `benchmark_docs_results.json`), `11/12` (**91.7%**) has a 95% Wilson CI of **64.6%–98.5%**, and `9/12` (**75.0%**) has **46.8%–91.1%**.

---

## 6. Placeholders and Marks

**No.** Neither benchmark tested text shaped like our pipeline input (`<crypto_address_1>`, `<amount_1>`, `<name_1>`, `<paste>...</paste>`, `[attached: document1.pdf (<doc_1>) contains ...]`).

- All 100 prompts in `dataset_100.py` and all 60 documents in `benchmark_docs_results.json` use **raw addresses, raw amounts, and raw names**.
- Moreover, [BENCHMARK_RESULTS.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/reference_experiments/personal_info_remover/personal%20info%20remover/BENCHMARK_RESULTS.md#L33-L101) assumes a **different** pipeline order and placeholder syntax: Stage 1 replaces hex addresses and amounts with `__ADDR_0__` / `__AMT_0__` before `Qwen2.5-0.5B` runs (which wasn't even executed in the CSV), and Microsoft Presidio (`<name_1>`, `<amount_1>`) sits **after** the SLM, whereas in our pipeline Presidio placeholders and `<paste>` / `[attached: ...]` delimiters appear **before** the model sees the text.
- **Plainly:** **This benchmark does not tell us how `Qwen2.5-0.5B` behaves on our real input.** Small 0.5B models frequently drop, renumber, strip, or alter XML-like `<...>` tags and delimiters unless explicitly tested and gated on them.

---

## 7. Run Settings and Reproducibility

- **Recorded in `BENCHMARK_RESULTS.md`:**
  - Model & quantization: `Qwen2.5-0.5B-Instruct (GGUF Q4_K_M ~350 MB)` (also mentions `Llama-3.2-1B-Instruct (GGUF Q4_K_M ~750 MB)`, and `benchmark_results_100.csv` labels Model 5 ambiguously as `Qwen2.5-0.5B / Llama-3.2-1B`).
  - Runtime: lists "`llama.cpp` / `llama-cpp-python` (AVX2/Metal/CUDA) or `onnxruntime-genai` / Local Ollama API (localhost:11434)" without stating which one was used.
  - Claimed latency & hardware: `~25-45 ms` (`38 ms (real)` in Section 3), `4 CPU Threads, ~420 MB RAM`.
  - System prompt: 3 lines in Section 2 Stage 3.
- **Missing (making any run non-reproducible):**
  - Exact model file/revision/SHA and which of the two models (`0.5B` vs. `1B`) produced which row.
  - Exact runtime binary/version, CPU/GPU model, `n_ctx` (context limit), `temperature`, `top_p`, `seed`, `max_tokens`, stop sequences, and whether output was constrained (grammar/JSON schema) or free text.
  - User prompt / chat template, few-shot examples, and the actual evaluation scripts.
- **Observed latencies in raw data (confirming simulated/regex runs):**
  - `benchmark_results_100.csv`: Model 5 mean **0.0194 ms** (median **0.0152 ms**, min 0.0076, max 0.3490); Model 6 mean **0.0194 ms** (median **0.0148 ms**, min 0.0073, max 0.3450).
  - `benchmark_docs_results.json`: Sandwich mean **0.141 ms** (0.014–0.550 ms); Generative LLM follows $1800 + 0.45 \times \text{raw\_char\_length}$ ms (1,965.2–2,557.8 ms).

---

## 8. Verdict and Smallest Settling Experiment

### What is supported vs. not supported

- **Supported:** On these 100 short templates, Presidio NER alone fails to strip conversational fluff (`0/89` on non-empty fluff) and corrupts `.eth` domains (`<PERSON>.eth`), while simple regex pruners can preserve raw numbers/addresses (`0/100` raw-word deletions for Model 2) at the cost of leaving `78/100` fluff.
- **Not supported:** Every claim about `Qwen2.5-0.5B-Instruct`'s accuracy, preservation, fluff removal, BPE address corruption, 30–50+ page document behavior, or Token-Locking Sandwich superiority (`82%–96%`).

### Smallest additional experiment to settle safety for our pipeline

Run a real inference benchmark (saving raw inputs, exact outputs, token counts, and wall-clock latencies to JSONL) with **150–200 hand-verified test cases** shaped identically to our pipeline input:

1. **Inputs (using `<crypto_address_1>`, `<amount_1>`, `<name_1>`, `<paste>...</paste>`, and `[attached: ...]`):**
   - **Clean controls (25 cases):** Zero fluff; must pass through verbatim.
   - **Conversational requests with chatter/reasons (50 cases):** Including mid-sentence fluff, typos, and slang.
   - **Safety-critical logic (45 cases):** Conditionals (`if`, `else`, `unless`, `only if`), negations (`not`, `don't`, `never`), fractions/splits (`half`, `equally`), and deadlines (`by Friday`, `before 5pm`).
   - **Long / attached documents (30–50 cases):** Real or realistic multi-paragraph `<paste>` and `[attached: document1.pdf (<doc_1>) contains ...]` inputs spanning short (<500 tokens), medium (2k–4k tokens), and long (up to/beyond `n_ctx`, testing explicit chunking vs. whole-doc). Include distractors (bank IBANs, phone numbers, secondary addresses) alongside the real target placeholder.
2. **Fixed Run Settings:** Pin exact GGUF file + quantization, runtime, `n_ctx`, `temperature=0`, `seed`, `max_tokens`, and exact chat prompt; run on target hardware and report p50/p95 latency per length bucket. Evaluate both raw model output and model + deterministic invariant check (rejecting any output that alters or drops any `<...>` placeholder or safety keyword).
3. **Metrics and Pass Thresholds:**
   - **Error (a) — Critical deletion rate** (any `<...>` placeholder, action verb, condition/negation keyword, split modifier, or deadline dropped): **$\le 1\%$** raw (and **0%** post-gate; if raw exceeds **5%**, reject the model rather than relying on fallback).
   - **Error (c) — Addition / rewrite / tag-mangling rate** (any `<...>` tag altered/renumbered/dropped, or any non-input word/constraint added): **0%** on placeholders/numbers/conditions, **$\le 1\%$** on harmless phrasing.
   - **Error (b) — Privacy-miss rate** (annotated chatter/PII spans retained): **$\le 15\%$** (secondary to safety).
   - **Latency:** p95 within interactive budget on target hardware (e.g., **$\le 300\text{ ms}$** for single prompts).
