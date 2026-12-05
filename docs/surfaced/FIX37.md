# FIX37 / F2 Report: Refuse .md attachments; fix example endpoints and key templates; Helios allow_http

## Test and Build Results
- **pytest before**: `876 passed in 9.90s`
- **pytest after**: `901 passed in 10.51s`
- **Page build (`npm --prefix web run build`) last line**: `✓ built in 2.39s`
- **Attack suite validate**: `124 cases loaded, 0 invalid`
- **Attack suite fixed-plan run**: Only TAM-008, TAM-009, MAL-006 fail (stated limits) plus expected known failures; MAL-011 passes.

## Files Changed
- `src/access_layer/bridge/server.py`: removed `text/markdown` from `_ALLOWED_DOC_MIMES`; reject `.md` and `.markdown` doc attachment names with `unsupported_attachment_type`.
- `src/access_layer/app/session.py`: removed `text/markdown` from `_TEXT_DOC_MIMES`; reject `.md`/`.markdown` attachment names with `unsupported_attachment_type` in `_execute_prompt`; updated `RpcOption.effective_url` to support `{key}` and `<key>` URL templates; updated `_parse_helios_settings` to support `allow_http: bool` allowing `http://` consensus URLs; added start-up classifier loading for F5.
- `src/access_layer/app/helios.py`: added `allow_http: bool = False` to `HeliosSettings`.
- `src/access_layer/app/egress.py`: updated `record_consensus_rpc` to mark `http://` consensus URLs as unencrypted (`unencrypted: True` and label `Helios consensus RPC (unencrypted)`).
- `web/src/components/ComposerPanel.tsx`: removed `.md` from `EXT_TO_MIME`; updated file picker `accept=".txt,.csv,.pdf"`; updated error message to allow `.txt (text/plain), .csv (text/csv), and .pdf (application/pdf)`.
- `web/src/state.ts`: updated `unsupported_attachment_type` message to `.txt, .csv, and .pdf.`.
- `web/src/types.ts`: added `unencrypted?: boolean` to `EgressRecord`.
- `examples/app_settings.json`: configured `ANKR_API_KEY` for Ankr Sepolia, `DRPC_API_KEY` for keyed dRPC Sepolia (`https://lb.drpc.org/ogrpc?network=sepolia&dkey={key}`), and Nimbus Sepolia beacon with `allow_http: true`.
- `examples/app_settings.cloud.json`: identical endpoint updates as `app_settings.json`.
- `README.md`: updated allowed attachment types to `.txt, .csv, .pdf`, documented endpoint keys and `allow_http`.
- `tests/pytest/test_fix37.py`: new test file with 13 tests covering F2 and F5.
- `tests/pytest/test_bridge.py`: updated `_ALLOWED_DOC_MIMES` assertion to exclude `text/markdown`.
- `tests/pytest/test_app.py`: updated `test_default_doc_text_formats_and_errors` to assert `text/markdown` raises `unsupported_attachment_type`.
- `evidence/attack_suite_v1/cases/malicious_content/MAL-011_markdown_attachment_refused.yaml`: fixed-plan attack case verifying `.md` / `text/markdown` attachment refusal.

## Tests Added (`tests/pytest/test_fix37.py`)
1. `test_bridge_refuses_markdown_mime_attachment`
2. `test_bridge_refuses_markdown_extension_with_text_plain_mime`
3. `test_bridge_accepts_txt_csv_pdf_attachments`
4. `test_ankr_and_drpc_urls_built_with_env_keys`
5. `test_api_keys_never_appear_in_hello_logs_or_egress`
6. `test_helios_consensus_url_http_refused_without_allow_http`
7. `test_helios_consensus_url_http_accepted_with_allow_http`
8. `test_helios_consensus_url_http_marked_unencrypted_in_egress`
9. `test_example_settings_endpoints_and_allow_http`
10. `test_classifier_startup_refuses_on_bad_path`
11. `test_classifier_startup_succeeds_when_null`
12. `test_classifier_startup_succeeds_with_good_fake_classifier`
13. `test_web_composer_and_state_refuse_md_attachments`

## Unsupported-type Code Reused
- `unsupported_attachment_type` (reused across bridge, session, and web).

## How Keys are Put Into Ankr and dRPC URLs
- Ankr Sepolia (`url: "https://rpc.ankr.com/eth_sepolia"`, `api_key_env: "ANKR_API_KEY"`): key is read from `os.environ["ANKR_API_KEY"]` and appended as `f"{self.url.rstrip('/')}/{self.api_key}"` -> `https://rpc.ankr.com/eth_sepolia/<key>`.
- dRPC Sepolia (`url: "https://lb.drpc.org/ogrpc?network=sepolia&dkey={key}"`, `api_key_env: "DRPC_API_KEY"`): key is read from `os.environ["DRPC_API_KEY"]` and `{key}` (or `{api_key}` / `<key>`) is replaced with `self.api_key` in `RpcOption.effective_url()` -> `https://lb.drpc.org/ogrpc?network=sepolia&dkey=<key>`.
- Keys are added to `AppSettings.all_secrets` for redaction, never sent in bridge `hello`, never written to logs or egress records.
