# コントリビュート

個人開発のプロジェクトです。Issue / Pull Request は歓迎しますが、応答は保証しません。

## 開発環境

- Node.js 24 / pnpm 12
- Rust 1.85+
- ネイティブの前提は [docs/development.md](docs/development.md) を参照。

## 変更前チェック

```sh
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
```

## ルール

- pnpm を使う（`npm` / `yarn` を混在させない）。
- コミットは Conventional Commits: `<type>(<scope>): <要約>`。
- 依存を追加したら [docs/licenses.md](docs/licenses.md) の手順で一覧を再生成する。
  GPL / AGPL の依存は追加しない。
- 秘密情報（`.env`、鍵、keystore、トークン）をコミットしない。
- テストはネットワークに依存させない。
- 挙動を変えたら README / docs を同じコミットで更新する。
