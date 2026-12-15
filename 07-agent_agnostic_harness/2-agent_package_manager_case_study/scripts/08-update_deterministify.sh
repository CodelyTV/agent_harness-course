#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm install "CodelyTV/agent-harness#v1.2.0" --skill deterministify
