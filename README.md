# 困った時のツール集

SvelteKit + TypeScript + Tailwind CSSで構築された便利ツール集のWebアプリケーションです。

## 🚀 今すぐ使う

**👉 https://eycjur.github.io/helpful_tools/ 👈**

日常的によく使うオンラインツールを一箇所にまとめ、快適なユーザー体験を提供します。ブックマークして日々の作業効率アップにお役立てください！

**主な特徴:**

- 📱 レスポンシブサイドバーナビゲーション
- 📂 カテゴリ別ツール分類表示
- ⚡ 自動コピー機能搭載（変換ツール）
- 🎨 Iconifyアイコンシステム採用
- 🌟 モダンなUI/UXデザイン

## 機能

利用可能なツール一覧は **https://eycjur.github.io/helpful_tools/** で確認できます。

主要機能（8カテゴリ、38ツール）：

- 📝 **Markdown・表の変換**: HTML/リッチテキスト → Markdown、Markdown → Notion、CSV/Excel → LaTeX表、表の転置
- ✏️ **テキスト編集・比較**: 文字数カウンタ、記号検索、正規表現テスター、Diffチェッカー、コード整形
- 🔑 **エンコード・暗号**: HTML/URLエンコーダ、エンコード文字列デコーダ、Base64⇄画像変換、JWTデコーダ、ハッシュ値計算、暗号解読（Caesar/XOR/Atbash等）
- 🎨 **画像・動画・音声**: 画像形式変換、画像サイズ変更、メディア圧縮（画像・動画・音声）、音声・動画編集（カット・結合・ノイズ軽減）、動画→音声変換、動画逆再生、画像メタデータ表示（EXIF/GPS）
- 📄 **PDF**: PDF編集（結合・分割・ページ操作）、PDF圧縮、PDFメタデータ・セキュリティ情報
- 📱 **QR・パスワード生成**: 汎用QR、XプロフィールQR（ロゴオーバーレイ対応）、パスワード生成
- 🔧 **開発・デバッグ**: 構造化データビューアー、curlビルダー、クリップボード検査、Pythonコード解析、Hexダンプ、Unixtime変換、ULIDタイムスタンプ抽出
- 🌐 **ネットワーク**: 接続元情報、Whois/ドメイン調査、Pcap解析（パケット統計・プロトコル分布・パケットビューア）
- ⚡ **共通機能**: 自動コピー、カテゴリ別表示、検索機能

## 開発

[全ツールの動作確認と修正結果](docs/tool-audit.md)に、確認したケースと残る制約を記載しています。

### 依存関係のインストール

```bash
npm install
```

### 開発サーバー起動

```bash
npm run dev

# ブラウザで自動的に開く場合
npm run dev -- --open
```

### その他のコマンド

```bash
# プロダクションビルド
npm run build

# プロダクションビルドのプレビュー（表示されたURLの /helpful_tools/ を開く）
npm run preview

# TypeScript型チェック
npm run check

# 型チェック（監視モード）
npm run check:watch

# コードフォーマット
npm run format

# リンターチェック（Prettier + ESLint）
npm run lint
```

## 技術スタック

- **フレームワーク**: SvelteKit（Svelte 5）
- **言語**: TypeScript
- **スタイリング**: Tailwind CSS v4 + カスタムCSS
- **アイコン**: @iconify/svelte + Material Design Icons (MDI)
- **ビルドツール**: Vite
- **リンター**: ESLint + Prettier
- **フォント**: @fontsource (Noto Sans JP, Noto Serif JP, Fira Mono)
- **外部ライブラリ**: Quill（リッチテキストエディター）, Turndown（HTML→Markdown変換）
- **デプロイ**: 静的サイトジェネレーション（@sveltejs/adapter-static）

## アーキテクチャ

### ツール管理システム

- `src/lib/data/tools.ts` - 全ツールの中央定義
- ホームページで動的にツール一覧を表示
- ファイルベースルーティング（`src/routes/tools/[tool-name]/+page.svelte`）

### レスポンシブサイドバー

高機能なサイドバーナビゲーションを実装：

- **デスクトップ**: 固定位置に表示（ボタンで隠せる）
- **モバイル**: ハンバーガーメニューでオーバーレイ表示
- **機能**: カテゴリ別ツール表示、現在ページハイライト、キーボード操作対応（ESC）
- **表示形式**: 最初はカテゴリだけを表示し、クリックで中のツールを開く（表示中のツールのカテゴリは開いた状態）

### 新しいツールの追加方法

1. `src/lib/data/tools.ts`にツール情報を追加:

   ```typescript
   {
     nameJa: 'ツール名',
     name: 'tool-slug',
     description: '機能説明',
     icon: 'mdi:icon-name',
     category: 'カテゴリ名' // categories に定義した名前
   }
   ```

2. `src/routes/tools/[tool-slug]/+page.svelte`でツールページを作成:

   ```svelte
   <script lang="ts">
   	import { tools } from '$lib/data/tools';
   	import Icon from '@iconify/svelte';
   	const tool = tools.find((t) => t.name === 'tool-slug');
   </script>

   <div class="mx-auto max-w-2xl">
   	<div class="mb-6 flex items-center">
   		{#if tool?.icon}<Icon icon={tool.icon} class="mr-4 h-10 w-10" />{/if}
   		<h1 class="text-3xl font-bold">{tool?.nameJa}</h1>
   	</div>
   	<!-- ツール実装 -->
   </div>
   ```

## 主な技術的特徴

- **自動コピー機能**: 変換ツールで結果を自動的にクリップボードにコピー（エラーハンドリング付き）
- **Clipboard API活用**: `navigator.clipboard.read()`でHTMLとプレーンテキストを自動判定
- **アイコン管理**: @iconify/svelteで型安全なアイコン表示、条件付きレンダリングでundefined対策
- **ローディング状態管理**: 外部API呼び出し時の適切なUXフィードバック
- **レスポンシブデザイン**: 日本語UIに最適化されたモバイル対応
- **静的サイト生成**: GitHub Pages等での高速ホスティング対応

## デプロイメント

- ビルド出力: `build/` ディレクトリ
- 静的ホスティング対応（GitHub Pages、Netlify、Vercel等）
- SEO最適化済み（適切なメタタグ、セマンティックHTML）
