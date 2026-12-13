#!/usr/bin/env bash
# Android ビルドを低負荷で回す。既定は cargo 2 ジョブ / Gradle 2 worker / nice 10。
# 環境変数 JOBS ではなく CARGO_BUILD_JOBS / GRADLE_WORKERS / NICE_LEVEL で調整する。
set -euo pipefail

cd "$(dirname "$0")/app"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export NDK_HOME="${NDK_HOME:-$ANDROID_HOME/ndk/28.2.13676358}"
export JAVA_HOME="${JAVA_HOME:-$HOME/.local/opt/jdk-17.0.21.1+2}"
export PATH="$JAVA_HOME/bin:$HOME/.cargo/bin:$PATH"

export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
export GRADLE_OPTS="${GRADLE_OPTS:-} -Dorg.gradle.workers.max=${GRADLE_WORKERS:-2} -Dorg.gradle.parallel=false"

exec nice -n "${NICE_LEVEL:-10}" pnpm dlx @tauri-apps/cli@2 android build --apk "$@"
