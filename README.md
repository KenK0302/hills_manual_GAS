<img src="assets/icon.svg" width="64" height="64" alt="">

# Manual_ — 業務マニュアル・手順書ポータル（GAS Webアプリ）

Google Drive原本連動・ステップ手順書ビルダー・印刷ブロック配置・HTML/CSS取込を備えた業務マニュアルポータル。

- GitHub: https://github.com/KenK0302/hills_manual_GAS.git
- 編集権限: 特定ユーザーのみ（管理スプレッドシートの共有権限・`Editors` シートで一元管理）
- ビュー切替: グリッド / ミニ / テーブル / ツリー / 全体像

## ディレクトリ構成

- [docs/project_summary.md](docs/project_summary.md) — 開発まとめ（機能・設計・リファクタリング・履歴）
- [docs/requirements.md](docs/requirements.md) — 要件定義書
- [docs/ui_design_spec.md](docs/ui_design_spec.md) — UI/UX設計仕様書（`Manual_` 準拠）
- [docs/step_builder_guide.md](docs/step_builder_guide.md) — ステップ手順書ビルダーガイド
- [mockup/manual_portal_mockup_20261230.html](mockup/manual_portal_mockup_20261230.html) — 単一HTMLモックアップ
- `gas/` — `clasp` 連携用GASプロジェクト
  - `gas/appsscript.json` — GASマニフェスト
  - `gas/.clasp.json.example` — Script ID設定テンプレート（実 `.clasp.json` は `.gitignore` 対象）
  - `gas/Code.gs` — サーバ側API（権限判定・Drive連動・DB初期化・画像保存・HTMLサニタイズ）
  - `gas/index.html` — Webアプリフロントエンド

## GAS テストデプロイ手順

1. `gas/` ディレクトリに `.clasp.json` を設定する（`gas/.clasp.json.example` を参照）。
2. `clasp push` を実行し、テストデプロイ（`/dev`）で確認する。
3. 初回のみ GAS エディタで `setupPortalResources()` を実行すると、DBスプレッドシートと画像フォルダが自動作成されます。
