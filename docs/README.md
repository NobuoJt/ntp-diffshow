# ntp-diffshow — docs

このリポジトリのドキュメント入口。フロントの機能・開発手順は `../README.md` を正とする。

## 役割

- NTP サーバーとの時刻差分を表示するツール。**フロント** / **API** / **native（PC）** の 3 部構成。
- フロント: `https://ntpdiff.nobuo.pgw.jp/`（Cloudflare Pages `ntp-diffshow.pages.dev`）。
- API: `https://ntp.nobuo.pgw.jp/v2?host=<FQDN>`。Express で `127.0.0.1:3001` を待受。
- native: `native/` の Rust コア + CLI。API を介さず端末から NTP へ直接問い合わせる。
- 本体バージョン: `../package.json` の `version`（2026-12-13 時点 `2.8.0`）。`native/` は独立 semver。

## 開発

```sh
pnpm install
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm licenses
```

```sh
cd native
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo run --release -- --samples 3 ntp.nict.jp
```

- Node 24 / pnpm。`npm` / `yarn` を使わない。
- CI: `.github/workflows/ci.yml` がフロント（lint → typecheck → build → test）と
  native（fmt → clippy → test）を実行する。
- フロントの配信は Cloudflare Pages。API は systemd で直接動かす。

## 構成

| パス | 内容 |
|---|---|
| `src/` | Vite + React のフロント |
| `server.js` | NTP 差分 API（Express） |
| `native/` | PC 版の Rust コアと CLI（`native/README.md`） |
| `native/app/` | Tauri v2 のデスクトップ（Linux / Windows）/ Android 版（表・グラフ・統計・CSV） |
| `test/` | `node --test` のテスト |
| `../README.md` | 機能、CORS、開発・起動方法 |

## 運用

- API の unit は `nobuo-ntp-diffshow-api.service`、nginx は `nobuo-ntp.conf`。待受は `127.0.0.1:3001`（2026-10-26 実測、ループバック限定化済み）。
- 公開・CORS・TLS の事実は `~/server-build/docs/SERVICE.md` §4「NTP API」を正とする。
- API を直接起動する場合:

```sh
node server.js
```

- フロントのロールバックは Pages のデプロイ履歴、API は `git revert` と unit 再起動で行う。

## 既知の制約

- 詳細な設計書・運用手順はまだ無い。必要になったら `architecture.md` / `operations.md` / `completion-log.md` を追加する。
- CORS の許可元は `server.js` の固定リストと正規表現で管理している。追加時は `~/server-build/docs/SERVICE.md` と揃える。

## 参照

- `../README.md`
- `../AGENTS.md`。全体規約は `~/server-build/docs/PROJECT-RULES.md`
- `~/server-build/docs/SERVICE.md` §4（NTP API）、§2（Pages）
