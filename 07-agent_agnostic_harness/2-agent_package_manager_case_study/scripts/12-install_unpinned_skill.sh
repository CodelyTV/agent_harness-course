#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm install --policy apm-policy.yml "CodelyTV/agent-harness#main" --skill git-commit
