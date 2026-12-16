# 開発

## 前提

| 用途 | 必要なもの |
|---|---|
| Web / API | Node.js 24 / pnpm 12 |
| ネイティブ（Linux） | Rust 1.85+、`webkit2gtk-4.1` / `libappindicator-gtk3` / `librsvg` / `patchelf` |
| Windows 版（Linux から） | LLVM（clang / lld / llvm-rc）、`cargo-xwin`、`x86_64-pc-windows-msvc` |
| Android 版 | Android SDK 37、NDK 28.2、JDK 17、`cargo-ndk`、rustup の Android ターゲット |

## Web / API

```sh
pnpm install
pnpm dev        # Vite
pnpm lint
pnpm typecheck
pnpm test       # node --test test/
pnpm build
```

API を単体で動かす場合:

```sh
node server.js  # 127.0.0.1:3001
```

| パス | 内容 |
|---|---|
| `GET /v2?host=<FQDN>` | NTP へ問い合わせて時刻と `api_version` を返す |
| `GET /healthz` | 死活確認。NTP へは問い合わせない（外形監視用） |
| `GET /` | 案内（404 JSON） |

許可しない `Origin` からのリクエストは CORS エラー（403 JSON、`api_version` 付き）で拒否する。

## ネイティブ

```sh
cd native
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo run --release -- --samples 3 ntp.nict.jp   # CLI
```

```sh
cd native/app
cargo test
cargo run          # デスクトップ
```

- Windows x64: `native/build-windows.sh`
- Android: `native/build-android.sh --target aarch64`
- どちらも cargo 1 ジョブ / Gradle 1 worker / `nice -n 10` / `ionice -c3` に絞り、
  cgroup のメモリ上限（既定 4G）の中でビルドする。開発機が本番サーバーを兼ねるため、
  時間より常駐サービスを守ることを優先する。最適化度は落とさない。
  `CARGO_BUILD_JOBS` / `GRADLE_WORKERS` / `NICE_LEVEL` / `BUILD_MEMORY_MAX` で調整する。
- 詳細は [native/README.md](../native/README.md)。

## 構成

| パス | 内容 |
|---|---|
| `src/` | Web フロント（Vite + React） |
| `server.js` | NTP 差分 API（Express） |
| `lib/ntp.js` | SNTP クライアント（Node、依存なし） |
| `native/core` | SNTP クライアントと統計（Rust、依存クレートなし） |
| `native/cli` | 端末向け CLI |
| `native/app` | Tauri v2（Windows / Linux / Android） |
| `test/` | Node.js のテスト |

## 規約

- パッケージマネージャは pnpm。`npm` / `yarn` を混在させない。
- コミットは Conventional Commits: `<type>(<scope>): <要約>`。
- コードを変えたら `package.json` の版本を semver で上げる（機能追加は minor）。
  ネイティブアプリの版も `native/app` の `Cargo.toml` / `tauri.conf.json` に揃える。
- 依存を追加したら [licenses.md](licenses.md) の手順で一覧を再生成する。
- 秘密情報（`.env`、keystore、鍵、トークン）をコミットしない。
- テストはネットワークに依存させない。SNTP はローカルの UDP モックで検証する。

## CI

`.github/workflows/ci.yml` が Web（lint → typecheck → build → test）と
native（fmt → clippy → test）を実行する。ネイティブ GUI と Android は CI ではビルドしない。
