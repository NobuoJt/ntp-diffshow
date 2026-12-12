# native — PC 版（Rust コア + CLI）

サーバー API（`server.js`）を介さず、端末から NTP サーバーへ直接問い合わせる。
`core/` は UI 非依存の SNTP クライアント、`cli/` はその動作確認と常用を兼ねる。

Tauri（GUI）は同じ `core` を呼ぶ予定。Android も同じコアを JNI 経由で使う。

## 構成

| パス | 内容 |
|---|---|
| `core/` | SNTP (RFC 4330) の送受信、時刻変換、差分統計。依存クレートなし |
| `cli/` | 端末向けの実行ファイル `ntp-diffshow` |

## ビルドと実行

```sh
cd native
cargo build --release
./target/release/ntp-diffshow --samples 3 --timeout 2 ntp.nict.jp
./target/release/ntp-diffshow --json > result.json   # public/ntp_servers.json を使う
```

`--help` に全オプション。既定のサーバー一覧は `public/ntp_servers.json`。

## 仕様

- 問い合わせは SNTP client mode。応答は mode=server、かつ origin timestamp が
  送信値と一致するものだけ採用する（オフパス攻撃対策）。
- 1 サーバーにつき `--samples` 回問い合わせ、**遅延が最小のサンプル**を代表値にする
  （RFC 5905 の最小遅延フィルタ）。
- 統計（avg / σ / 1σ 内 avg・σ / 最速 / 最遅 / 幅）は Web 版 `calcStats` と同じ定義。
- leap indicator 3・stratum 0（Kiss-o'-Death）・stratum 16 以上はエラー。
- 名前解決は A レコード（IPv4）を優先する。グローバル IPv6 を持たない環境向け。
- タイムスタンプは 2036 年の 32 ビット秒ラップ（era）を補正する。

## テスト

```sh
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
```

`core/tests/mock_server.rs` はローカル UDP サーバーを立て、オフセット・KoD・LI・
origin 不一致・複数サンプルを検証する。実ネットワークには出ない。

## Tauri（未着手）

GUI は Tauri v2 で `core` を呼ぶ。このマシンには `webkit2gtk-4.1` が無いため、
まだ作っていない。Arch の前提パッケージ:

```sh
sudo pacman -S --needed webkit2gtk-4.1 libappindicator-gtk3 librsvg patchelf
```

そのあと `native/app/` に Tauri の雛形を置き、`core::Client` をコマンド経由で呼ぶ。
UI は既存 Web 版の表・統計・グラフを踏襲する。

## バージョン

`native/` は独立した semver（現在 `0.1.0`）。製品全体の版は `../package.json`。
