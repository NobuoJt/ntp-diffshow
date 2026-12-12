# native — PC 版（Rust コア + CLI）

サーバー API（`server.js`）を介さず、端末から NTP サーバーへ直接問い合わせる。
`core/` は UI 非依存の SNTP クライアント、`cli/` はその動作確認と常用を兼ねる。

Tauri（GUI）は同じ `core` を呼ぶ予定。Android も同じコアを JNI 経由で使う。

## 構成

| パス | 内容 |
|---|---|
| `core/` | SNTP (RFC 4330) の送受信、時刻変換、差分統計。依存クレートなし |
| `cli/` | 端末向けの実行ファイル `ntp-diffshow` |
| `app/` | Tauri v2 のデスクトップ / Android 版（表・グラフ・統計・CSV） |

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

## Tauri（PC GUI）

`app/` は Tauri v2 のデスクトップ版。表・分布グラフ・統計・CSV 保存を表示する。
フロントは素の HTML / CSS / JS で、`withGlobalTauri` の `invoke` を直接呼ぶ
（Node の依存を増やさない）。

```sh
cd native/app
cargo run            # 起動
cargo test           # 埋め込みサーバー一覧・CSV・丸めのテスト
```

Arch の前提パッケージ:

```sh
sudo pacman -S --needed webkit2gtk-4.1 libappindicator-gtk3 librsvg patchelf
```

- `default_servers` は `public/ntp_servers.json` をビルド時に埋め込む。
- `query_servers` はサーバーごとにスレッドを分け、`core::Client` で問い合わせる。
- 追加ホストは画面の入力欄から。
- 分布グラフは Canvas。0ms を基準に 5ms 刻みで、1σ / filtered 1σ の帯と σ 別の色を描く。
- CSV は Rust 側で生成し、保存ダイアログ（`tauri-plugin-dialog`）で書き出す。
- `app/` はワークスペース外（`exclude = ["app"]`）。CI は `core` / `cli` だけを回す。
- アイコンは `app/icons/icon.png`（SVG から `rsvg-convert` で生成）。

## Android

同じ `core` と UI を Tauri v2 のモバイルターゲットでビルドする。デスクトップと同じ
`native/app` を使い、`src/lib.rs` の `run()` を `tauri::mobile_entry_point` が呼ぶ。

前提（2026-12-13 に導入）:

- Android SDK: `~/Android/Sdk`（platform 37 / build-tools 36）
- NDK: `28.2.13676358`
- JDK 17: `~/.local/opt/jdk-17.0.21.1+2`
- rustup の Android ターゲット: `aarch64-linux-android` ほか
- `cargo-ndk` 4.1.2

初回だけプロジェクトを生成する:

```sh
cd native/app
pnpm dlx @tauri-apps/cli@2 android init --ci --skip-targets-install
```

ビルド:

```sh
cd native/app
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$HOME/Android/Sdk/ndk/28.2.13676358
export JAVA_HOME=$HOME/.local/opt/jdk-17.0.21.1+2
export PATH=$JAVA_HOME/bin:$HOME/.cargo/bin:$PATH
pnpm dlx @tauri-apps/cli@2 android build --apk --debug --target aarch64
```

APK: `gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`

- 実機は `--target aarch64`、エミュレータは `--target x86_64`。
- Android の CSV はクリップボードへコピーする（`copy_csv`。書き込み後に読み戻して一致を確認）。
  SAF の content URI は `FilePath::as_path()` でパスにならないため、ファイル保存は使わない。
- モバイル回線では UDP 123 が遮断されることがある。Wi-Fi で確認する。

リリース APK（署名）:

```sh
# 1. 署名鍵（初回のみ。リポジトリ外に置く）
keytool -genkeypair -v \
  -keystore ~/.local/share/ntp-diffshow/release.keystore \
  -alias ntp-diffshow -keyalg RSA -keysize 4096 -validity 10000

# 2. gen/android/keystore.properties（git 管理外）
cat > native/app/gen/android/keystore.properties <<EOF
storeFile=$HOME/.local/share/ntp-diffshow/release.keystore
storePassword=...
keyAlias=ntp-diffshow
keyPassword=...
EOF

# 3. ビルド（`--debug` を付けない）
pnpm dlx @tauri-apps/cli@2 android build --apk --target aarch64
```

APK: `gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`

- `keystore.properties` が無い場合は未署名の release APK になる。
- 鍵とパスワードは `~/.local/share/ntp-diffshow/` に 600 で保管する。無くすと更新できない。
- `versionName` / `versionCode` は `tauri.conf.json` の `version` から生成される。

## バージョン

`native/` は独立した semver（現在 `0.1.0`）。製品全体の版は `../package.json`。
