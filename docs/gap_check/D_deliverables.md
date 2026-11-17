# Audit of Deliverables, Reproducibility, and Repository

## 1. Requirements Compliance Table

| Requirement (short exact quote) | Status | Evidence (file:line) | What is missing |
|---|---|---|---|
| "A working demonstration, including clarification and approval steps: `.webm` or `.mp4`." (`gap_check/problem_statement.txt:95-96`) | NOT BUILT | None | No `.webm` or `.mp4` video file exists anywhere in repository. |
| "A diagram showing components, signing controls, and information flows: `.svg` or `.pdf`, with editable source." (`gap_check/problem_statement.txt:97-98`) | PARTLY | `Architecture_diagram.png:1`; `code/docs/submission/handoffs/D5_architecture_diagram.html:22,37` | Raster PNG exists; no `.svg`/`.pdf` or editable source file (Draw.io, Mermaid) exists (`D5_architecture_diagram.html:22`). |
| "Tests covering legitimate requests, ambiguity, information extraction, action tampering, and malicious external content: runnable source code published to GitHub, with results in `.json`, `.csv`, or `.md`." (`gap_check/problem_statement.txt:99-101`) | BUILT | `code/evidence/attack_suite_v1/`: 113 cases; `code/evidence/attack_suite_v1/results/fix27_17nov/`: `results.json`, `results.csv`, `summary.md`; `code/bench/attack_suite_v1_results_16nov/results/`: `results.json`, `results.csv`, `summary.md` | Automated test suite and multi-format result files exist. Live testnet execution omitted. |
| "Source code, setup instructions, dependencies, resource usage, and an analysis of failures and trade-offs: an open-source repository on GitHub or `.zip`/`.tar.gz` archive, with documentation in Markdown." (`gap_check/problem_statement.txt:102-104`) | PARTLY | `code/README.md:195-236`; `code/requirements.txt:1-12`; `code/web/package.json:13-28`; `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md:1-137` | Memory is "To be measured" (`code/README.md:27-30`); model server memory/VRAM unmeasured (`code/docs/submission/handoffs/R2_resource_usage.html:43`). |
| "Show what the model proposed, what the user authorised, what was signed, and what information reached external services, logs, or public data. Report failures alongside successes." (`gap_check/problem_statement.txt:104-107`) | PARTLY | `code/README.md:17-23,175-176`; `code/evidence/attack_suite_v1/RUN_RECORD.md:1-134` | Egress panel records calls, but `code/README.md` lacks a unified worked trace showing proposed, authorised, signed, and egressed data side-by-side (`code/docs/submission/handoffs/D2_components_and_checks.html:27`). |
| "Clearly identify the existing components used and the access-layer functionality your team built." (`gap_check/problem_statement.txt:109-110`) | BUILT | `code/README.md:63-71` | Third-party dependencies and custom packages under `src/access_layer/*` and `web/` are cleanly separated. |
| "Credit the components used and explain their access to information and signing authority." (`gap_check/problem_statement.txt:209-210`) | BUILT | `code/README.md:72-78,105-108,163-174` | "Who sees what" table details data visibility and failure modes; specifies Python never signs and only the wallet extension holds signing authority. |
| "...an open-source repository on GitHub... with documentation in Markdown." (`gap_check/problem_statement.txt:103-104`) [Licence File] | NOT BUILT | None (`code/.gitignore:1-9`; root directory listing) | No `LICENSE` or `LICENCE` file exists in the repository or workspace root. |
| "Say in the README what you ran it on." (`gap_check/qa_transcript.txt:683,948`) / "Mention the OS you tested on." (`gap_check/qa_transcript.txt:686`) | NOT BUILT | `code/README.md:25-31` | Lists only "the user's laptop" with memory "To be measured". Omits CPU, GPU, VRAM, RAM, disk, and operating system. |
| "...make sure you have good documentation and a clear rationale in your README.md explaining: - Why you stopped at this particular depth of features. - Where your scope boundary lies. - How you plan to handle out-of-scope requests or future extensions." (`gap_check/qa_transcript.txt:1649-1650`) | PARTLY | `code/README.md:3-7,32-44` | Lists limits, but provides no engineering rationale explaining why features stopped at this depth or how future extensions are handled. |
| "Document all persistent data retained in README.md ." (`gap_check/qa_transcript.txt:1835`) | NOT BUILT | `code/README.md:47-55` | Documents configuration paths, but omits statement of persistent disk state, database records, or log retention. |
| Fresh clone reproducibility & execution without missing files (`gap_check/problem_statement.txt:135-136`; `gap_check/qa_transcript.txt:2017-2018`) | PARTLY | `code/.gitignore:8`; `code/README.md:197-225`; `code/docs/submission/handoffs/R1_clean_laptop_install.html:36` | `code/.gitignore:8` excludes `*.gguf`. Fresh clone lacks model weights; `code/README.md:221-222` requires local model server but omits download links, hashes, and run scripts for `gemma-4-E4B-it-Q4_K_M.gguf`. Lacks locked `uv.lock`. |
| Test network execution & demonstration environment (`gap_check/problem_statement.txt:71-73`; `gap_check/qa_transcript.txt:2598-2599`) | PARTLY | `code/README.md:208`; `code/src/access_layer/runner/run.py:242` | Supports local Anvil on `127.0.0.1:8545`. `code/src/access_layer/runner/run.py:242` raises `rpc_not_local` on non-loopback RPCs, preventing direct testnet RPC configuration. No Sepolia test script or transaction hash is provided. |
| Judging time logistics and requirements (`gap_check/qa_transcript.txt:1714-1718,2014-2018`) | PARTLY | `code/README.md:203-230`; `code/docs/bridge_protocol.md:39` | Collaborator invite process for private repos omitted from README; judges must independently configure Anvil accounts, clear MetaMask nonces after restarts, run a separate model server, and connect via tokenized URL within 300s. |

## 2. Critical and Not Built

1. **Working Demonstration Video (`.webm` or `.mp4`)**
   - *Quote:* "A working demonstration, including clarification and approval steps: `.webm` or `.mp4`." (`gap_check/problem_statement.txt:95-96`)
   - *Live demo exposure:* A judge asks: "Where is the demo video showing clarification and approval card steps?" No `.mp4` or `.webm` exists in repository.
   - *Smallest change:* Record a 3–5 minute screencast showing: (a) ambiguous prompt entry, (b) clarification question/answer round, and (c) approval card presented for wallet signing on Anvil. Save as `demonstration.mp4` in `code/`.

2. **Architecture Diagram with Editable Source (`.svg` or `.pdf`)**
   - *Quote:* "A diagram showing components, signing controls, and information flows: `.svg` or `.pdf`, with editable source." (`gap_check/problem_statement.txt:97-98`)
   - *Live demo exposure:* A judge asks: "Please provide the editable vector source for your architecture diagram." Only raster `Architecture_diagram.png` exists; `code/docs/submission/handoffs/D5_architecture_diagram.html:22,37` concedes no editable diagram file exists.
   - *Smallest change:* Export `Architecture_diagram.png` as SVG or PDF and commit it with its editable source file (Draw.io XML or Mermaid `.mmd`) into `code/docs/diagrams/`.

3. **Open-Source Licence File**
   - *Quote:* "...an open-source repository on GitHub or `.zip`/`.tar.gz` archive, with documentation in Markdown." (`gap_check/problem_statement.txt:103-104`)
   - *Live demo exposure:* A judge asks: "Under what open-source licence is this software released, and where is the licence file?" No `LICENSE` or `LICENCE` exists in `code/` or workspace root.
   - *Smallest change:* Add a standard `LICENSE` file (such as MIT or Apache-2.0) to `code/LICENSE`.

4. **Compute Hardware and Operating System Documentation in README**
   - *Quote:* "Say in the README what you ran it on." (`gap_check/qa_transcript.txt:683,948`) / "Mention the OS you tested on." (`gap_check/qa_transcript.txt:686`)
   - *Live demo exposure:* A judge asks: "What machine hardware and OS achieved the 33–42s plan times?" `code/README.md:25-30` states only "the user's laptop" and "To be measured". `code/docs/submission/handoffs/R2_resource_usage.html:43` confirms the machine was unrecorded.
   - *Smallest change:* Update `code/README.md` under "Resource usage" with the lead laptop's CPU, RAM, GPU/VRAM specs, and operating system.

## 3. Should Have Been Considered

1. **Containerized Execution (Docker / Devcontainer):**
   `gap_check/qa_transcript.txt:685,1274` notes: "Docker or devcontainer is fine... Clearly document the operating system, container environment (Docker / Devcontainer), and dependencies in README.md." No `Dockerfile` or `.devcontainer/` exists; setup relies entirely on host PowerShell commands.
2. **Public Testnet (Sepolia) Verification Artifacts:**
   `gap_check/qa_transcript.txt:2598-2599` notes: "...show an existing testnet transaction hash on Etherscan or run an automated test script pointing to Sepolia to prove your system does not fail outside a local vacuum." The code enforces loopback RPCs (`code/src/access_layer/runner/run.py:242`), and no Sepolia transaction hashes or automated testnet run scripts are supplied.
3. **Disclosure of Retained Persistent Data in README:**
   `gap_check/qa_transcript.txt:1835` requires: "Document all persistent data retained in README.md." `code/README.md` lists configuration paths, but does not disclose whether application state, caches, or logs persist on disk across runs.
4. **Scope Boundary Rationale & Future Extensions:**
   `gap_check/qa_transcript.txt:1649-1650` specifies that the README must explain why development stopped at this feature depth and how out-of-scope requests or extensions are handled. `code/README.md:32-44` lists technical limits without design rationale or extension roadmaps.

## 4. Stale Documentation Versus Recent Worklog Changes

`code/docs/WORKLOG.md:798-823` documents three major updates landed on 17 Nov 2026 (FIX25, FIX26, FIX27) that contradict older documentation across `code/`:

1. **Preview Runs (FIX25, 17 Nov 2026):**
   - *Worklog:* `code/docs/WORKLOG.md:798-803` and `code/docs/specs/FIX25_preview_runs.md:1-73` implemented preview runs (`preview: true`, `PreviewState`, `show_preview`), bypassing wallet signing.
   - *Stale docs:*
     - `code/README.md:17-23,105-108`: States wallet presents and signs each request, omitting preview mode.
     - `code/docs/modules/web.md:15-34` and `code/docs/bridge_protocol.md:40`: Omit `prompt.preview` and preview lifecycle.
     - `code/docs/modules/dag.md:8-16`: Files list omits `src/access_layer/dag/preview_state.py`.
     - `code/docs/submission/TODO_FOR_CODE.md:51-57` (T3) and `code/docs/submission/handoffs/00_CONTEXT.html:27,125`: Continue calling explain/prepare mode an unbuilt todo, contradicted by `code/docs/WORKLOG.md:802`.

2. **Token Caps and Wording Refinements (FIX26, 17 Nov 2026):**
   - *Worklog:* `code/docs/specs/FIX26_example_caps_and_wording.md:1-39` added caps for USDC, USDT, DAI, and WETH to `code/examples/send_eth/policy.json:1-23` and updated README data flow tables.
   - *Stale docs:*
     - `code/docs/submission/TODO_FOR_CODE.md:112-119` (T8): Still lists missing token caps as an open defect, resolved by FIX26.
     - `code/docs/submission/handoffs/00_CONTEXT.html:88-89`: Claims `code/README.md` wallet and search rows are stale, resolved by FIX26 in `code/README.md:172-173`.

3. **Plan-Against-Request Checks and Protection Switches (FIX27, 17 Nov 2026):**
   - *Worklog:* `code/docs/WORKLOG.md:804-823` and `code/docs/specs/FIX27_plan_request_check_and_switches.md:1-94` added `policy/plan_request.py` (checking `contact_not_paid`, `over_request_cap_total`, `token_not_requested`, `action_not_requested`, `duplicate_action`) and test-only switches (`protections_off={"static_checks", "policy_verify", "plan_request_check"}`).
   - *Stale docs:*
     - `code/README.md:9-15`: Omits `plan_request_check` in pipeline.
     - `code/docs/modules/policy.md:8-25` and `code/docs/modules/app.md:20-30`: Omit `policy/plan_request.py`, `protections_off`, and plan-request error codes.
     - `code/docs/submission/TODO_FOR_CODE.md:16-39,94-110` (T1, T7): Still lists `static_checks`/`policy_verify` switches and TAM tampering cases as open needs, despite evaluation in `code/evidence/attack_suite_v1/results/fix27_17nov/COMPARISON.md`.
     - `code/docs/submission/handoffs/00_CONTEXT.html:27,135`: Asserts `plan_request_check` is pending approval and only visibility filter can be switched off, ignoring `--off` (`code/docs/WORKLOG.md:804`).

## 5. Could Not Check

1. **Host Hardware Specifications:** Could not determine CPU, RAM, or VRAM for 33–42s planning latency in `code/README.md:27-30`, as this was unrecorded (`code/docs/submission/handoffs/R2_resource_usage.html:43`).
2. **Interactive Wallet UI Signing:** Could not verify live extension signature popups under automated read-only execution; relied on recorded tests in `code/docs/WORKLOG.md` and test suites.
3. **Live Cloud Model Execution:** Live external API calls (e.g. Gemini Flash via `ACCESS_LAYER_LLM_API_KEY`) could not be validated due to read-only constraints and lack of live API credentials.
4. **Model Server Memory Footprint:** Resident memory and VRAM of `llama-server` running `gemma-4-E4B-it-Q4_K_M.gguf` could not be evaluated as neither tests nor docs captured process metrics.
