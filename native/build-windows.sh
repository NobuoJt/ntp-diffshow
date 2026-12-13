#!/usr/bin/env bash
# Windows x64 (MSVC) を Linux からクロスビルドする。
# 前提: rustup の x86_64-pc-windows-msvc、cargo-xwin、LLVM (clang/lld/llvm-rc)。
#
# この機は本番サーバー兼用のため、cargo 1 ジョブ / nice 10 / ionice idle と
# cgroup のメモリ上限（既定 4G）の中でビルドする。詳細は build-guard.sh。
set -euo pipefail

cd "$(dirname "$0")/app"
source ../build-guard.sh

export PATH="$HOME/.cargo/bin:$PATH"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-1}"

build_guard_run cargo xwin build --release --target x86_64-pc-windows-msvc "$@"

echo "exe: $(pwd)/target/x86_64-pc-windows-msvc/release/ntp-diffshow-app.exe"
