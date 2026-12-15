#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm install "CodelyTV/agent-harness#v1.1.0" --skill deterministify
