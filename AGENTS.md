# AGENTS.md

AI エージェントがこのリポジトリを触るときの要点。全体規約は `~/server-build/docs/PROJECT-RULES.md`（§4 Git / §8 Definition of Done / §11 Web フロントエンド）。

## このリポジトリについて

- NTP サーバーとの時刻差分を表示するツール。**フロント**と **API** の 2 部構成。
- フロント: Vite + React の静的サイト。Cloudflare Pages（`https://ntpdiff.nobuo.pgw.jp/`）。
- API: `server.js`（Express）。`127.0.0.1:3001` を待受し、`nobuo-ntp-diffshow-api.service` で常駐する。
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

- 検証は `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build` の順で通す。
- `npm` / `yarn` / Docker を使わない。

## 構成

| パス | 役割 |
|---|---|
| `src/` | フロントの UI |
| `server.js` | NTP 差分 API（Express） |
| `test/` | `node --test` のテスト |
| `.github/workflows/ci.yml` | lint / typecheck / build / test |

## 触る前に

- API はループバック限定（`127.0.0.1:3001`）。`0.0.0.0` に広げない。
- CORS の許可元は `server.js` の固定リストと正規表現で管理している。変更時は `~/server-build/docs/SERVICE.md` §4 と揃える。
- 秘密情報・`.env`・鍵・`node_modules`・`dist` をコミットしない。

## 変更後

- コード・UI・設定を変えたら `package.json` の patch を +1 する。
- `README.md` と `docs/README.md` を同じコミットで更新する。
- コミットは Conventional Commits。push は指示があるまでしない。

## 肥大化の抑制

- 追加より先に削る。置き換えた記述、使わなくなった script / flag / 依存 / 互換コードは同じコミットで削除する。
- 日付入りの分析は結論だけ本体へ、詳細は `docs/archive/YYYY/` へ移す。
- 予算・archive・削除の手順: `~/server-build/docs/PROJECT-RULES.md` §16 と `~/server-build/docs/runbooks/hygiene.md`。
  検出は `~/server-build/scripts/nobuo-hygiene`、スキルは `repo-hygiene`。
