# AGENTS.md

AI エージェントがこのリポジトリで作業するときの要点。

## 構成

| パス | 内容 |
|---|---|
| `src/` | Web フロント（Vite + React） |
| `server.js` | NTP 差分 API（Express、`127.0.0.1:3001`） |
| `lib/ntp.js` | SNTP クライアント（Node、依存なし） |
| `native/core` | SNTP クライアントと統計（Rust、依存クレートなし） |
| `native/cli` | 端末向け CLI |
| `native/app` | Tauri v2（Windows / Linux / Android） |
| `test/` | Node.js のテスト |
| `docs/` | ユーザー・開発・ライセンス・リリース |

## コマンド

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

```sh
cd native
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cd app && cargo test
```

- Windows: `native/build-windows.sh`
- Android: `native/build-android.sh --target aarch64`

## 規約

- pnpm と Conventional Commits を使う。
- 版は `package.json` が正。ネイティブアプリの版も揃える。
- ライセンス: 本プロジェクトは MIT。GPL / AGPL を配布物に含めない。
  依存を変えたら `pnpm run licenses` と `native/licenses.sh` を実行する。
- テストはローカルの UDP モックで行い、実ネットワークに依存させない。
- 秘密情報をコミットしない。公開リポジトリのため、履歴に鍵を残さない。
- 挙動を変えたら README / docs を同じコミットで更新する。
- リリース手順は `docs/release.md`。
