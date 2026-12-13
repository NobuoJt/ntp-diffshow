#!/usr/bin/env bash
# ビルドを低優先度・メモリ上限つきで走らせる共通処理。
#
# この開発機は本番サーバーを兼ねている。重いビルドが常駐サービスのメモリを
# 食い、OOM killer が systemd 側を巻き込む事故が起きているため、
# 「時間はかかってよい／最適化は落とさない／システムリソースを最優先」で
# ビルド側に上限を寄せる。
#
# 上限は cgroup (systemd-run --scope) で課す。上限に達したときに落ちるのは
# ビルドだけで、常駐サービスには波及しない。user systemd が使えない環境では
# nice / ionice のみで実行する。
#
# 環境変数（すべて任意）:
#   NICE_LEVEL              nice 値（既定 10）
#   BUILD_MEMORY_HIGH       cgroup MemoryHigh（既定 3G、超えると回収が始まる）
#   BUILD_MEMORY_MAX        cgroup MemoryMax（既定 4G、超えるとビルドが OOM）
#   BUILD_MEMORY_SWAP_MAX   cgroup MemorySwapMax（既定 2G）
#   BUILD_CPU_WEIGHT        cgroup CPUWeight（既定 20、既定 100 より低い）
#
# 使い方:
#   source "$(dirname "$0")/build-guard.sh"
#   build_guard_run cargo build --release

build_guard_run() {
  local nice_level="${NICE_LEVEL:-10}"
  local high="${BUILD_MEMORY_HIGH:-3G}"
  local max="${BUILD_MEMORY_MAX:-4G}"
  local swap_max="${BUILD_MEMORY_SWAP_MAX:-2G}"
  local cpu_weight="${BUILD_CPU_WEIGHT:-20}"

  if systemd-run --user --scope --quiet true >/dev/null 2>&1; then
    nice -n "$nice_level" ionice -c3 systemd-run --user --scope --quiet \
      -p "MemoryHigh=$high" \
      -p "MemoryMax=$max" \
      -p "MemorySwapMax=$swap_max" \
      -p "CPUWeight=$cpu_weight" \
      -- "$@"
    return $?
  fi

  echo "build-guard: user systemd が無いため nice/ionice のみで実行する" >&2
  nice -n "$nice_level" ionice -c3 "$@"
}
