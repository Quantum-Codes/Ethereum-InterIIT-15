# `access_layer.front` Module Documentation (Moved)

This module doc has been consolidated into [`../agent_anchors/CODEBASE_AND_MODULES.md`](../agent_anchors/CODEBASE_AND_MODULES.md).

- Architecture drift & Option C decisions: [`../agent_anchors/ARCHITECTURE_DRIFT.md`](../agent_anchors/ARCHITECTURE_DRIFT.md)
- Master docs index: [`../INDEX.md`](../INDEX.md)

<!-- Legacy test contract preserved for tests/pytest/test_front.py:1728-1729 -->
## Notes for components that are not built yet

- Optional `0.5B` PII remover remains unbuilt (evaluated and rejected in `remover_bench_v2`); `<paste>` spans stay in `<user>` text, and attachment manifests use `[attached: documentN.ext (<doc_N>) ...]`.
