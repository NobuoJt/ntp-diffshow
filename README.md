# NTP Diff Show

指定した NTP サーバーとの時刻差分を表示するツール。Web 版と、サーバーを介さず
端末から直接 NTP へ問い合わせるネイティブ版（Windows / Android）がある。

- Web: <https://ntpdiff.nobuo.pgw.jp/>
- ダウンロード: <https://github.com/NobuoJt/ntp-diffshow/releases>

## 機能

- サーバーごとの差分・遅延・stratum・参照 ID
- サーバー間の統計（平均 / σ / 1σ内平均 / 最速 / 最遅 / 幅）と分布グラフ
- 「ローカル + 1σ内平均」による推定現在時刻（リアルタイム）
- 複数サンプルから遅延最小を採用（ネイティブ）
- CSV 出力（Web は画面表示、ネイティブはファイル保存 / クリップボード）
- UI テーマとカラーモード（Web）
- 日本語 UI

## ダウンロード

| 版 | 入手方法 |
|---|---|
| Web | <https://ntpdiff.nobuo.pgw.jp/> |
| Windows x64 | Releases の `ntp-diffshow-windows-x64.zip` |
| Android (arm64) | Releases の `ntp-diffshow-arm64-release.apk` |

- Windows は WebView2 同梱の Windows 10 / 11 で動く。署名なしのため、初回起動時に
  SmartScreen の警告が出る場合がある。
- Android は 8.0（API 24）以上。モバイル回線では UDP 123 が遮断されることがあるため、
  Wi-Fi での利用を推奨する。

## 使い方

1. サーバー一覧（既定は `public/ntp_servers.json` の 13 台）から取得する。
2. 「差分」はサーバー時刻 − ローカル時刻。正ならローカルが遅れている。
3. ネイティブ版は「サンプル」回数だけ問い合わせ、遅延が最小のサンプルを採用する。
4. 推定現在時刻は「ローカル + 1σ内平均 diff」。表の「推定時刻」もサーバーごとの diff で動く。
5. CSV は Web では画面に表示、Windows では保存ダイアログ、Android ではクリップボードへコピーする。

詳しい操作とトラブルシューティングは [docs/user-guide.md](docs/user-guide.md)。

## 構成

| パス | 内容 |
|---|---|
| `src/` | Web フロント（Vite + React） |
| `server.js` / `lib/ntp.js` | NTP 差分 API（Express）と SNTP クライアント |
| `native/core` | Rust の SNTP クライアントと統計（依存クレートなし） |
| `native/cli` | 端末向け CLI |
| `native/app` | Tauri v2（Windows / Linux / Android） |
| `test/` | Node.js のテスト |

## 開発

```sh
pnpm install
pnpm dev        # Web
pnpm test       # Web / API
pnpm build
```

```sh
cd native
cargo test
cd app && cargo run   # デスクトップ
```

- Windows 版: `native/build-windows.sh`（cargo-xwin + LLVM）
- Android 版: `native/build-android.sh`（Android SDK / NDK / JDK 17）

前提・詳細は [docs/development.md](docs/development.md)、リリース手順は
[docs/release.md](docs/release.md)。

## ライセンス

- 本プロジェクト: MIT（[LICENSE](LICENSE)）
- 同梱 OSS: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)、
  Web は `src/generated/licenses.json`、ネイティブは `native/third-party-licenses.txt`
- 方針と再生成方法: [docs/licenses.md](docs/licenses.md)
