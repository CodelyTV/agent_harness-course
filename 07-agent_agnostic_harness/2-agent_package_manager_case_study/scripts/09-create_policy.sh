#!/usr/bin/env bash
cd "$(dirname "$0")/.." || exit

cat > apm-policy.yml <<'EOF'
name: codely
version: "1.0"
enforcement: block
dependencies:
  allow:
    - CodelyTV/**
  require_pinned_constraint: true
mcp:
  allow:
    - io.github.vercel/*
EOF
