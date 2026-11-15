# FIX13 Surfaced Items — Per-Request Cloud Reader Toggle

## Design choices & protocol details surfaced

1. **`BridgeServer(..., cloud_reader_available: Optional[bool] = None)` default for standalone callers**:
   - In the wire protocol (`docs/bridge_protocol.md`), `access_layer.app` configures `cloud_reader_available` on `BridgeServer` (`BridgeServer(cloud_reader_available=cloud_llm is not None)` and `AppSession.__init__` calling `bridge.set_cloud_reader_available(self.cloud_llm is not None)`).
   - When `cloud_reader_available` is `bool` (`True` or `False`), every accepted page `hello` (both with a wallet address and with `address: null`) receives `{"v": 1, "type": "hello", "cloud_reader_available": true | false}`, and `set_cloud_reader_available()` immediately pushes the same frame if a page is already connected.
   - When `BridgeServer` is instantiated directly without setting `cloud_reader_available` (left `None`, e.g., standalone `BridgeSubmitter` or bridge-level unit tests), no `hello` reply is sent so existing single-run callers that expect `request`/`question`/`status` immediately after `hello` remain unaffected.

2. **Planner routing unchanged when `reader="cloud"`**:
   - Per the spec ("The rule that picks the planner does not change"), selecting `reader: "cloud"` changes only `extract_cb` (`self._extractor_factory(self.cloud_llm)`) for that run; planner routing (`self.llm` with `cloud_llm` fallback and `cloud_threshold`) keeps its existing rules.

3. **Explicit user opt-in bypasses `extractor_not_local` / `allow_remote_extractor` only for that run**:
   - On a `reader="cloud"` run, `AppSession` records and emits `"reader_cloud"` once in `tagging` (`status.detail.warnings`) and suppresses `"extractor_not_local"` (in both `tagging` and `checking`) so the page does not show duplicate remote-extractor warnings for the same run.
   - `cloud_llm.base_url` is assumed non-local by definition when explicitly opted into via `"Cloud model"`; there is no separate loopback check or `allow_remote_extractor` gate blocking explicit per-request `reader="cloud"` runs.

4. **Checks not run in this environment**:
   - Shell commands were not permitted in this work package, so `pytest`, `tsc --noEmit`, `npm run build`, and Playwright UI interaction were not executed here and remain to be run by the verification environment.
