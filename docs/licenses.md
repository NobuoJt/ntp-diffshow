# ライセンス

## 本プロジェクト

MIT License（[LICENSE](../LICENSE)）。© 2026 NobuoJt。

## 方針

- 配布物（Web / Windows / Android）に **GPL / AGPL** のコードを含めない。
- MPL-2.0 は改変せずに同梱し、著作権表示と入手先を残す。
- デュアル / トリプルライセンスは MIT または Apache-2.0 を選ぶ。
- 依存を追加・更新したら、一覧を再生成して同じコミットに含める。

## Web / API

```sh
pnpm run licenses   # src/generated/licenses.json を更新
```

- 2026-12-13 時点: MIT 65 / ISC 4 / BSD-3-Clause 1。
- Web の「ヘルプ」はこの JSON を表示する。
- 以前の API は GPL-3.0 の `ntpclient` を使っていた。現在は `lib/ntp.js` の
  MIT 実装に置き換えている。

## ネイティブ

```sh
cd native
./licenses.sh       # third-party-licenses.txt を更新（jq が必要）
```

- 2026-12-13 時点: 450 クレート。主に MIT / Apache-2.0 / BSD。
- MPL-2.0（未改変で同梱）: `cssparser`, `cssparser-macros`, `dtoa-short`,
  `option-ext`, `selectors`。
- アプリのフッター「サードパーティ ライセンス」はこの一覧を表示する。
- 一覧は名前・版・ライセンス式・リポジトリのみ。各ライセンス全文は配布元を参照する。

## リリース時のチェック

- [ ] `LICENSE` と `THIRD_PARTY_NOTICES.md` がある
- [ ] `src/generated/licenses.json` と `native/third-party-licenses.txt` が最新
- [ ] GPL / AGPL が混入していない
- [ ] 配布物にライセンス表示（Web はヘルプ、ネイティブはフッター）がある
