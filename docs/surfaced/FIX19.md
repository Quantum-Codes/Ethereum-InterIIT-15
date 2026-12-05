# Surfaced Items - FIX19 (`What left this computer` Panel)

### 1. Custom injected `planner` doubles without `make_llm`
- **Where**: [src/access_layer/app/session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py), [src/access_layer/front/llm.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/front/llm.py), and [src/access_layer/front/planner.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/front/planner.py)
- **What**: Existing tests in `tests/pytest/test_app.py` assert Python object identity (`planner_llm is local_llm` and `planner_cloud_llm is cloud_llm`), so `AppSession` passes the raw `self.llm` and `self.cloud_llm` callables into `self.planner` and uses `observe_llm_calls` (populated by `front.planner.plan` and `front.llm.make_llm`) instead of wrapping planner LLM objects.
- **Impact**: Real production runs (`make_llm` + `plan`) and any test using `plan` or `make_llm` record every planner model call cleanly; only synthetic unit tests that pass both a custom `planner` callable and bare lambda `llm`/`cloud_llm` doubles bypass planner egress capture.
- **Assumption / Question**: Is retaining raw `llm`/`cloud_llm` object identity for custom test `planner` hooks acceptable, or should a future cleanup migrate `tests/pytest/test_app.py` identity assertions?

### 2. Optional `detail.egress` omission on pre-egress `error` statuses
- **Where**: [src/access_layer/app/session.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/src/access_layer/app/session.py) (`AppSession.run_once`) and [docs/bridge_protocol.md](file:///D:/Code/0%20InterIIT%20Ethereum/code/docs/bridge_protocol.md)
- **What**: `status` `"done"` always includes `detail["egress"]`; `status` `"error"` includes `detail["egress"]` whenever any outbound record or local model call occurred during the run, and omits `detail["egress"]` when neither occurred (preserving exact dict equality in existing `error` tests where no model or remote call ran). The frontend treats missing `egress` on `"error"` as zero outbound records (`0` calls).
- **Impact**: On `"error"` after any outbound or local call, exact sent records are preserved; on `"error"` before any model/RPC call (e.g. prompt/wallet validation), the UI shows `"Nothing left this computer. Planning ran on this computer's model (0 calls)."`.
- **Assumption / Question**: Is omitting `detail["egress"]` when `records == []` and `local_model_calls == 0` on `"error"` satisfactory, or would explicit `"Planning did not start"` phrasing on 0-call errors be clearer in a future UI pass?

### 3. Headless browser DOM verification not executed
- **Where**: [web/src/components/WhatLeftPanel.tsx](file:///D:/Code/0%20InterIIT%20Ethereum/code/web/src/components/WhatLeftPanel.tsx) and [tests/pytest/test_egress.py](file:///D:/Code/0%20InterIIT%20Ethereum/code/tests/pytest/test_egress.py)
- **What**: Verified frontend compilation (`tsc --noEmit && vite build`) and static source invariants (`test_web_what_left_panel_contract_and_plain_text_rendering`); no headless browser test runner is installed or run in this package.
- **Impact**: Runtime React layout/focus rendering is verified by TypeScript + manual code inspection rather than live Chromium execution.
- **Assumption / Question**: None required within FIX19 scope; interactive verification happens when running the bridge page locally.
