#!/usr/bin/env bash
cd "$(dirname "$0")/../.." || exit 1
agy -p "Read docs/specs/DOCS_17nov_readfirst_status.md in full and do exactly what it says. The project folder is the parent of this folder; READ_FIRST.html is at ../READ_FIRST.html." --model gemini-4-hydrogen-medium --print-timeout 3000s > docs/agent_logs/DOCS17.log 2>&1
touch docs/agent_logs/DOCS17_DONE
