# Log excerpts (app terminal, 1 Dec 2026)

Taken from app_terminal_part1.log (before the key fix) and app_terminal_part2.log (after the 11:40 restart). Full logs are in this folder.

## `PDF visibility\|hidden_text_ignored`
```
2026-12-01 12:01:15,871 WARNING access_layer.app: PDF visibility findings: hidden=1 unresolved=0 flags=low_contrast_text
2026-12-01 12:01:15,871 WARNING access_layer.app: Run run-a2a3e9f71d06 warning: hidden_text_ignored
```

## `custom token LINK`
```
2026-12-01 12:09:22,587 INFO access_layer.app: Page setup added custom token LINK (0x779877A7B0D9E8603169DdbD7836e478b4624789, 18 decimals) on chain 11155111
```

## `Search API key\|TAVILY\|Tavily key\|search key`
```
2026-12-01 11:36:24,538 INFO access_layer.app: Updated search API key in TAVILY_API_KEY and C:\Users\Ankit 
2026-12-01 11:40:53,812 INFO access_layer.app: Loaded from C:\Users\Ankit Sinha\AppData\Local\Temp\claude\c6e889722ed14821\9d56ab40-5cfd-4de7-8264-4b5ea6ffc58b\scratchpad\run\.env: SAYIT_PIN_HASH, TAVILY_API_KEY
2026-12-01 12:06:34,290 INFO access_layer.app: Run run-1fb2a0e1a32a done egress: records=7 local_model_calls=0 hosts=['ethereum-sepolia-rpc.publicnode.com', 'generativelanguage.googleapis.com', 'api.tavily.com']
2026-12-01 12:06:34,297 INFO access_layer.app: Run run-1fb2a0e1a32a egress item [sent by access layer]: search host=api.tavily.com disclosed=User IP address and search query
2026-12-01 12:06:34,299 INFO access_layer.app: Run run-1fb2a0e1a32a egress item [sent by access layer]: dns host=api.tavily.com disclosed=The site name, from your IP address (your DNS server, usually your router or internet provider)
2026-12-01 12:10:53,223 INFO access_layer.app: Cleared search API key in TAVILY_API_KEY and C:\Users\Ankit Sinha\AppData\Local\Temp\claude\c6e889722ed14821\9d56ab40-5cfd-4de7-8264-4b5ea6ffc58b\scratchpad\run\.env (not written to settings file)
```

## `Updated API key`
```
2026-12-01 11:37:45,380 INFO access_layer.app: Updated API key in ACCESS_LAYER_LLM_API_KEY and C:\Users\Ankit 
```

## `address book for chain`
```
2026-12-01 11:33:23,894 INFO access_layer.app: Page setup updated the address book for chain 11155111 (4 contacts)
2026-12-01 11:33:27,012 INFO access_layer.app: Page setup updated the address book for chain 11155111 (5 contacts)
2026-12-01 11:33:28,461 INFO access_layer.app: Page setup updated the address book for chain 11155111 (6 contacts)
2026-12-01 11:33:29,026 INFO access_layer.app: Page setup updated the address book for chain 11155111 (5 contacts)
2026-12-01 11:33:30,906 INFO access_layer.app: Page setup updated the address book for chain 11155111 (4 contacts)
2026-12-01 11:33:31,309 INFO access_layer.app: Page setup updated the address book for chain 11155111 (3 contacts)
```

Errors (tor_blocked, HTTP 400, unsupported_action, missing_api_key) are not printed in the app terminal; they are in the run records (see run_records_table.md).
