#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm install --policy apm-policy.yml anthropics/skills/skills/pdf
