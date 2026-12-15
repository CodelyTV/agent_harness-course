#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

apm init --yes --name codely-atelier --target claude
