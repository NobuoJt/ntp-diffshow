# リリース

## バージョン

- 製品版は `package.json` の `version`。タグは `v<version>`。
- ネイティブアプリは `native/app/Cargo.toml` と `native/app/tauri.conf.json` を同じ値にする。
- `native/core` / `native/cli` は内部向けの独立 semver（現在 `0.1.0`）。

## 手順

1. `package.json` とネイティブアプリの版を上げ、README / docs の版表記を更新する。
2. 検証する。

   ```sh
   pnpm lint && pnpm typecheck && pnpm test && pnpm build
   cd native && cargo fmt --all -- --check && cargo clippy --all-targets -- -D warnings && cargo test
   cd app && cargo test
   ```

3. 成果物を作る。

   ```sh
   pnpm build                                   # Web（Cloudflare Pages 用）
   native/build-windows.sh                      # Windows x64
   native/build-android.sh --target aarch64     # Android release APK
   ```

4. Windows は `app/target/x86_64-pc-windows-msvc/release/ntp-diffshow-app.exe` を
   `ntp-diffshow.exe` として zip にまとめる。
5. コミットしてタグを打つ。

   ```sh
   git commit -am "chore(release): v2.9.0"
   git tag v2.9.0
   git push origin main --tags
   ```

6. GitHub Release を作る。

   ```sh
   gh release create v2.9.0 \
     --title "v2.9.0" \
     --notes-file /tmp/release-notes.md \
     ~/Downloads/ntp-diffshow-windows-x64.zip \
     ~/Downloads/ntp-diffshow-arm64-release.apk
   ```

7. `gh release view v2.9.0` で成果物と本文を確認する。

## 公開前チェック

- [ ] `git rev-list --all --objects | grep -i '\.pem'` が空
- [ ] `.env` / `*.pem` / `keystore.properties` / `*.jks` が履歴に無い
- [ ] `LICENSE` / `THIRD_PARTY_NOTICES.md` / `docs/licenses.md` がある
- [ ] README のリンク（Web / Releases / docs）が生きている
- [ ] GitHub の可視性を public に変更する

可視性の変更は `gh repo edit NobuoJt/ntp-diffshow --visibility public` で行う。
履歴に秘密情報が残っている場合は、公開前に履歴を書き換えて force push する。
