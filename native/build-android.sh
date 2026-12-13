#!/usr/bin/env bash
# Android ビルドを低負荷で回す。既定は cargo 1 ジョブ / Gradle 1 worker / nice 10。
# 環境変数 JOBS ではなく CARGO_BUILD_JOBS / GRADLE_WORKERS / NICE_LEVEL で調整する。
# cgroup のメモリ上限は build-guard.sh を参照（既定 4G）。
set -euo pipefail

cd "$(dirname "$0")/app"
source ../build-guard.sh

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export NDK_HOME="${NDK_HOME:-$ANDROID_HOME/ndk/28.2.13676358}"
export JAVA_HOME="${JAVA_HOME:-$HOME/.local/opt/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$HOME/.cargo/bin:$PATH"

export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-1}"
export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.workers.max=${GRADLE_WORKERS:-1} -Dorg.gradle.parallel=false -Dorg.gradle.jvmargs=-Xmx1024m"

build_guard_run pnpm dlx @tauri-apps/cli@2 android build --apk "$@"
