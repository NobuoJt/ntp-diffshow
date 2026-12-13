#!/usr/bin/env bash
# Windows x64 (MSVC) を Linux からクロスビルドする。
# 前提: rustup の x86_64-pc-windows-msvc、cargo-xwin、LLVM (clang/lld/llvm-rc)。
set -euo pipefail

cd "$(dirname "$0")/app"

export PATH="$HOME/.cargo/bin:$PATH"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"

nice -n "${NICE_LEVEL:-10}" cargo xwin build --release --target x86_64-pc-windows-msvc "$@"

echo "exe: $(pwd)/target/x86_64-pc-windows-msvc/release/ntp-diffshow-app.exe"
