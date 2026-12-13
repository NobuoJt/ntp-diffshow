# AGENTS.md

AI エージェントがこのリポジトリを触るときの要点。全体規約は `~/server-build/docs/PROJECT-RULES.md`（§4 Git / §8 Definition of Done / §11 Web フロントエンド）。

## このリポジトリについて

- NTP サーバーとの時刻差分を表示するツール。**フロント** / **API** / **native（PC）** の 3 部構成。
- フロント: Vite + React の静的サイト。Cloudflare Pages（`https://ntpdiff.nobuo.pgw.jp/`）。
- API: `server.js`（Express）。`127.0.0.1:3001` を待受し、`nobuo-ntp-diffshow-api.service` で常駐する。
- native: `native/` の Rust コア + CLI。API を介さず端末から NTP へ直接問い合わせる。
- ドキュメント入口は `docs/README.md`。

## コマンド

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
cd app && cargo run   # Tauri（要 webkit2gtk-4.1）
../build-android.sh --target aarch64   # Android release（低負荷）
../build-windows.sh                    # Windows x64（cargo-xwin）
```

- 検証は `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build` の順で通す。
- native は `cargo fmt` → `cargo clippy` → `cargo test` の順で通す。
- `npm` / `yarn` / Docker を使わない。

## 構成

| パス | 役割 |
|---|---|
| `src/` | フロントの UI |
| `server.js` | NTP 差分 API（Express） |
| `native/core` | SNTP クライアントと差分統計（依存クレートなし） |
| `native/cli` | 端末向け `ntp-diffshow` |
| `native/app` | Tauri v2 のデスクトップ / Android 版（表・グラフ・統計・CSV） |
| `test/` | `node --test` のテスト |
| `.github/workflows/ci.yml` | フロントと native の CI |

## 触る前に

- API はループバック限定（`127.0.0.1:3001`）。`0.0.0.0` に広げない。
- CORS の許可元は `server.js` の固定リストと正規表現で管理している。変更時は `~/server-build/docs/SERVICE.md` §4 と揃える。
- `native/core` は UI・OS に依存させない。Tauri / Android の両方から使う。
  プロトコルの検証は `core/tests/mock_server.rs`（ローカル UDP）で行い、実ネットワークに依存させない。
- `native/app` は Tauri v2。`webkit2gtk-4.1` が前提。ワークスペース外なので CI ではビルドしない
  （`cargo test` / `clippy` は `core` / `cli` だけ）。
- Android は `native/app/gen/android` の Gradle プロジェクト。ビルドには `ANDROID_HOME` /
  `NDK_HOME` / `JAVA_HOME`（17）と `cargo-ndk` が要る。手順は `native/README.md`。
- Windows は `cargo-xwin` + LLVM で Linux からクロスビルドする。`icons/icon.ico` が要る。
- `gen/android/keystore.properties` と署名鍵はコミットしない。鍵は
  `~/.local/share/ntp-diffshow/release.keystore` に置く。
- 秘密情報・`.env`・鍵・`node_modules`・`dist`・`native/target` をコミットしない。

## 変更後

- コード・UI・設定を変えたら `package.json` の patch を +1 する。
  後方互換の機能追加は minor。`native/` のクレート版は独立した semver で、製品版とは連動しない。
- `README.md` と `docs/README.md` を同じコミットで更新する。
- コミットは Conventional Commits。push は指示があるまでしない。

## 肥大化の抑制

- 追加より先に削る。置き換えた記述、使わなくなった script / flag / 依存 / 互換コードは同じコミットで削除する。
- 日付入りの分析は結論だけ本体へ、詳細は `docs/archive/YYYY/` へ移す。
- 予算・archive・削除の手順: `~/server-build/docs/PROJECT-RULES.md` §16 と `~/server-build/docs/runbooks/hygiene.md`。
  検出は `~/server-build/scripts/nobuo-hygiene`、スキルは `repo-hygiene`。
