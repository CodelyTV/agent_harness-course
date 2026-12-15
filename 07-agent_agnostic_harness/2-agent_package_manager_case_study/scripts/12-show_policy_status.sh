#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm policy status --policy-source apm-policy.yml
