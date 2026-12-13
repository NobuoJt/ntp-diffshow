# NTP Diff Show

> 詳細・運用メモ: [docs/README.md](docs/README.md)

このアプリは、指定したNTPサーバーから一回限り正確な時刻を取得し、ローカル時刻と比較・統計・グラフ・CSV出力を行うWebアプリです。

## 主な機能

- NTPサーバーリスト（別ファイル指定）から時刻を取得
- 毎秒更新のローカル時刻表示
- サーバーごとに取得時刻・diff・偏差・シグマ（色分け）・グラフ表示
- 2シグマ・1シグマ外を排除した偏差表示
- 取得時メタデータの表示
- すべてのデータをCSVで出力
- 設定（UI テーマ / カラーモード）とヘルプ（バージョン・ライセンス・OSS 一覧）

## 設定・ヘルプ・ライセンス

- 画面右上とフッターの「設定」から、UI テーマ（オリジナル / マテリアルデザイン / デジタル庁 / smartHR）と
  カラーモード（自動 / ライト / ダーク）を選べる。選択内容は `localStorage` に保存し、
  `data-theme` / `data-color-mode` と `color-scheme` / `<meta name="theme-color">` に反映する。
  テーマ定義は `src/theme.ts`、配色は `src/index.css` の CSS 変数に集約している。
- 「ヘルプ」には使い方、本体バージョン、`Service Worker: なし`、`© 2026 NobuoJt`、
  本体ライセンス（`package.json` の `license`）、使用 OSS の折りたたみ一覧を表示する。
- OSS 一覧は手書きせず `pnpm licenses`（`pnpm licenses list --prod --json > src/generated/licenses.json`）
  で生成し、`src/generated/licenses.json` をコミットする。
- 現在の本体バージョンは `package.json` の `version`（2.8.0）。

## ネイティブ版（PC / Android）

サーバー API を介さず、端末から NTP へ直接問い合わせる Rust 実装を `native/` に置いている。

```sh
cd native
cargo run --release -- --samples 3 ntp.nict.jp   # CLI
cd app && cargo run                              # Tauri（表・グラフ・統計・CSV）
```

- `native/core`: SNTP クライアントと差分統計（依存クレートなし）。
- `native/cli`: 端末向け `ntp-diffshow`。既定のサーバー一覧は `public/ntp_servers.json`。
- `native/app`: Tauri v2。PC（Linux / Windows）と Android で同じ UI（表・グラフ・推定現在時刻・CSV）。
  Windows は `native/build-windows.sh`、Android は `native/build-android.sh`（どちらも低負荷）。

## 現在

### クライアント部分: Cloudflare Pages

- Vite + React でビルドした静的ファイルを Cloudflare Pages で配信。
- `https://ntpdiff.nobuo.pgw.jp/` でアクセス可能。

### API部分: systemd で直接実行

API部分 `server.js` はコンテナ化せず、systemd で直接実行する。

- unit: `nobuo-ntp-diffshow-api.service`
- 待受: `127.0.0.1:3001`（要ループバック限定化）
- nginx: `nobuo-ntp.conf`
- endpoint: `https://ntp.nobuo.pgw.jp/v2?host=ntp.nict.jp`

## 開発・起動方法

```sh
git clone git@github.com:NobuoJt/ntp-diffshow.git
cd ntp-diffshow
pnpm install
pnpm run dev
```

検証と生成:

```sh
pnpm run lint
pnpm run typecheck
pnpm test
pnpm run build
pnpm licenses   # OSS 一覧を src/generated/licenses.json へ更新
```

API を直接動かす場合:

```sh
node server.js
```

---

## React + TypeScript + Vite テンプレート情報

このテンプレートは、ViteでReactを動作させるための最小限の設定を提供し、HMR（ホットモジュールリプレースメント）やいくつかのESLintルールが含まれています。

現在、2つの公式プラグインが利用可能です：

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) は、Fast Refreshのために[Babel](https://babeljs.io/)を使用します
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) は、Fast Refreshのために[SWC](https://swc.rs/)を使用します

## ESLint設定の拡張

本番アプリケーションを開発している場合、型に基づいたLintルールを有効にするために設定を更新することをお勧めします：

```js
export default tseslint.config({
  extends: [
    // ...tseslint.configs.recommendedを削除し、これに置き換えます
    ...tseslint.configs.recommendedTypeChecked,
    // より厳密なルールを使用するには、これを代わりに使用します
    ...tseslint.configs.strictTypeChecked,
    // オプションで、スタイルに関するルールを追加するには、これを追加します
    ...tseslint.configs.stylisticTypeChecked,
  ],
  languageOptions: {
    // 他のオプション...
    parserOptions: {
      project: ['./tsconfig.node.json', './tsconfig.app.json'],
      tsconfigRootDir: import.meta.dirname,
    },
  },
})
```

また、React専用のLintルールのために、[eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x)と[eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom)をインストールすることもできます：

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default tseslint.config({
  plugins: {
    // react-xとreact-domプラグインを追加
    'react-x': reactX,
    'react-dom': reactDom,
  },
  rules: {
    // 他のルール...
    // 推奨されるTypeScriptルールを有効にします
    ...reactX.configs['recommended-typescript'].rules,
    ...reactDom.configs.recommended.rules,
  },
})
```

---
