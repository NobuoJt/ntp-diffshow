#!/usr/bin/env bash
# Rust 依存クレートのライセンス一覧を生成する。jq が必要。
set -euo pipefail
cd "$(dirname "$0")"
cargo metadata --manifest-path app/Cargo.toml --format-version 1 --locked \
  | jq -r '.packages[] | select(.source != null) | "\(.name) \(.version) — \(.license // "UNKNOWN") — \(.repository // "")"' \
  | sort -u > third-party-licenses.txt
wc -l third-party-licenses.txt
