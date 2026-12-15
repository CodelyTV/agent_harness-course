#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm config set target claude,codex
