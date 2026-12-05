# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

「困った時のツール集」は、日常的に使える便利ツール集のWebアプリケーションです。

### 提供ツール（8カテゴリ、39ツール）

- **Markdown・表の変換**: HTML/リッチテキスト → Markdown、Markdown → Notion、CSV/Excel → LaTeX表、表の転置
- **テキスト編集・比較**: 文字数カウンタ、記号検索、正規表現テスター、Diffチェッカー、コード整形
- **エンコード・暗号**: HTML/URLエンコーダ、エンコード文字列デコーダ、Base64⇄画像変換、JWTデコーダ、ハッシュ値計算、暗号解読
- **画像・動画・音声**: 画像形式変換、画像サイズ変更、メディア圧縮（画像・動画・音声）、音声・動画編集（カット・結合・ノイズ軽減）、動画→音声変換、動画逆再生、画像メタデータ表示
- **PDF**: PDF編集（結合・分割・ページ操作）、PDF圧縮、PDFメタデータ・セキュリティ情報
- **QR・パスワード生成**: 汎用QR、XプロフィールQR、パスワード生成
- **開発・デバッグ**: 構造化データビューアー、curlビルダー、クリップボード検査、Pythonコード解析、Hexダンプ、Unixtime変換、ULIDタイムスタンプ抽出
- **ネットワーク**: 接続元情報、Whois/ドメイン調査、Pcap解析

### 主な特徴

- レスポンシブデザインのサイドバーナビゲーション
- カテゴリ別ツール分類表示（ホーム画面・サイドバー）
- 自動コピー機能搭載（変換ツール）
- 統一されたアイコンシステム
- モダンなUI/UXデザイン

## 技術スタック

### フロントエンド

- **SvelteKit** (Svelte 5) + TypeScript
- **Tailwind CSS v4** + カスタム日本語フォント（Noto Sans/Serif JP, Fira Mono）
- **静的サイト生成** (@sveltejs/adapter-static)

### 外部サービス・ライブラリ

- **アイコンシステム**: @iconify/svelte + Material Design Icons (MDI)
- **外部API**: QRServer API (https://api.qrserver.com/)
- **エディター**: Quill（リッチテキストエディター）
- **変換処理**: Turndown（HTML→Markdown変換）

## 開発コマンド

```bash
# 開発サーバー起動
npm run dev

# プロダクションビルド
npm run build

# プロダクションビルドのプレビュー
npm run preview

# TypeScript型チェック
npm run check

# 型チェック（監視モード）
npm run check:watch

# コードフォーマット
npm run format

# リンターチェック（Prettier + ESLint）
npm run lint

# テスト実行（watch モード）
npm test

# テスト実行（1回のみ、CI用）
npm run test:run

# テスト実行（UIモード）
npm run test:ui
```

## 代表的なフォルダ構成

```
helpful_tools/
├── static/                         # 静的ファイル
│   ├── favicon.svg
│   └── robots.txt
├── src/
│   ├── app.css                     # グローバルCSS
│   ├── app.d.ts                    # TypeScript型定義
│   ├── app.html                    # HTMLテンプレート
│   ├── lib/                        # 共通ライブラリ
│   │   ├── components/             # 再利用可能コンポーネント
│   │   │   └── Sidebar.svelte      # サイドバーナビゲーション
│   │   └── data/                   # データ定義
│   │       └── tools.ts           # ツール一覧定義
│   └── routes/                     # ページルーティング
│       ├── +layout.svelte         # 全体レイアウト
│       ├── +layout.ts             # レイアウト設定
│       ├── +page.svelte           # ホームページ
│       ├── +page.ts              # ホームページ設定
│       └── tools/                 # ツールページ
├── README.md
└── CLAUDE.md
```

## アーキテクチャ

### ツール管理システム

中央集権型のツール管理システムを採用：

- `src/lib/data/tools.ts` - 全ツールの定義配列
- ホームページ（`src/routes/+page.svelte`）が`tools`配列をmapして動的にツール一覧を表示
- 各ツールは`src/routes/tools/[tool-name]/+page.svelte`のファイルベースルーティング
- ツール定義形式： `{ nameJa: '表示名', name: 'url-slug', description: '説明', icon: 'mdi:icon-name', category: 'カテゴリ名' }`
- カテゴリは同ファイルの `categories` で定義し、ホームとサイドバーは `groupByCategory()` でその順にまとめる

### 新しいツールの追加手順

1. `src/lib/data/tools.ts`に新ツールを追加（**カテゴリ順序に沿って配置**）:

   **カテゴリ**: `tools.ts` の `categories`（名前・アイコン・順序）から選び、同じカテゴリのツールの並びに置く。カテゴリは「使いたいこと」で分ける（例: 変換先が Markdown なら「Markdown・表の変換」、エンコード・ハッシュ・暗号は「エンコード・暗号」）

   ```typescript
   {
     nameJa: 'ツール名',
     name: 'tool-slug',
     description: '機能説明',
     icon: 'mdi:icon-name',
     category: 'カテゴリ名'
   }
   ```

2. `src/routes/tools/[tool-slug]/+page.svelte`を作成:

3. **重要**: 新機能追加後は以下を更新:
   - `README.md` - 主要機能セクションのカテゴリ説明を更新（個別ツール記載不要）
   - `CLAUDE.md` - 技術的注意点セクションに新ツール固有の注意点のみ追加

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

### 技術スタック

- **SvelteKit** (Svelte 5) + TypeScript
- **Tailwind CSS v4** + カスタム日本語フォント（Noto Sans/Serif JP, Fira Mono）
- **静的サイト生成** (@sveltejs/adapter-static)
- **アイコンシステム**: @iconify/svelte + Material Design Icons (MDI)
- **外部API**: QRServer API (https://api.qrserver.com/)
- **ライブラリ**: Quill（リッチテキストエディター）, Turndown（HTML→Markdown変換）, pdf-lib（PDF操作）, fflate（PDF圧縮での圧縮レベル指定付きFlate）, harfbuzzjs（PDF圧縮でのフォントのサブセット化、`harfbuzz-subset.wasm`）

### コンポーネント分割とコードの整理

**コード配置の原則**:

1. **Colocation（関連コードを近くに配置）**: ツール専用のコードは `src/routes/tools/<tool-name>/` 内に配置
2. **分割の基準**:
   - `+page.svelte` が **800行以上** の場合は分割を検討
   - **1000行以上** の場合は分割を強く推奨
   - 重複コードがある場合は即座にコンポーネント化

**推奨ファイル構成**:

```
src/routes/tools/<tool-name>/
├── +page.svelte              # メインUI（なるべく簡潔に）
├── <ComponentName>.svelte    # UIコンポーネント（再利用可能な部品）
├── <module-name>.ts          # ビジネスロジック・パーサー・ユーティリティ
└── types.ts                  # 型定義（必要に応じて）
```

**分割例（Pcap解析ツール）**:

```
src/routes/tools/pcap-analyzer/
├── +page.svelte              # メインUI（1348行 → 分割推奨）
├── PacketFilterPanel.svelte  # フィルターUI
├── PacketDetailView.svelte   # パケット詳細表示
├── pcap-parser.ts            # Pcapファイル解析ロジック
└── (将来的に)
    └── pcap-parser.test.ts   # ユニットテスト
```

**分割の利点**:

- ✅ 可読性向上（1ファイル500行以下が理想）
- ✅ 保守性向上（関心の分離）
- ✅ テストしやすい（ロジックとUIの分離）
- ✅ 再利用しやすい（コンポーネント化）
- ✅ ツールごと削除・移動が容易

**`src/lib/` と `tools/<name>/` の使い分け**:

- **`src/lib/`**: サイト全体で使うコード（例: ツール一覧の定義、サイドバー）。ツールの変換・解析処理は置かない。
- **`src/lib/components/`**: **全画面で共通のコンポーネントのみ**（例: `Sidebar.svelte`）
  - ⚠️ **重要**: 特定のツールでのみ使用するコンポーネントは `src/lib/components/` に置かないこと
  - 1つのツールでしか使わないコンポーネントは、そのツールのディレクトリに配置
- **`tools/<name>/`**: そのツール専用のコード（例: pcap-parser.ts, PacketFilterPanel.svelte, JsonViewer.svelte）
- **`tools/_shared/`**: 複数ツールが実際に使う変換・解析処理とそのテスト。将来の共用を見込んだ移動はしない。

**大規模ツールのリファクタリング優先度**:

| ツール             | 行数 | 関数数 | 状態    | 推奨アクション                                                                              |
| ------------------ | ---- | ------ | ------- | ------------------------------------------------------------------------------------------- |
| **pdf-metadata**   | 1683 | 26     | ✅ 完了 | `types.ts`, `pdf-parser.ts`, `findings.ts`に分割済み（+page.svelte: 1683行→752行、55%削減） |
| **whois-lookup**   | 1341 | 15     | ✅ 完了 | `types.ts`, `whois-parser.ts`に分割済み（+page.svelte: 1341行→739行、45%削減）              |
| **pcap-analyzer**  | 1230 | -      | ✅ 完了 | `PacketFilterPanel.svelte`, `PacketDetailView.svelte`, `pcap-parser.ts`に分割済み           |
| **string-decoder** | 984  | 23     | ✅ 完了 | `types.ts`, `decoders.ts`, `auto-detect.ts`に分割済み（+page.svelte: 984行→475行、52%削減） |
| **ctf-cipher**     | 900  | 17     | ✅ 完了 | `types.ts`, `scoring.ts`, `cipher-tools.ts`に分割済み（+page.svelte: 900行→356行、60%削減） |
| **json-formatter** | -    | -      | ✅ 完了 | `JsonViewer.svelte`をツール内に配置済み                                                     |

**現在のコンポーネント分割状況**:

- ✅ **適切に管理されているツール**: json-formatter, pcap-analyzer, ctf-cipher, pdf-metadata, whois-lookup, string-decoder
- ❌ **分割が必要なツール**: なし（800行以上のツールはすべて分割完了）
- ℹ️ **800行未満で分割不要**: diff-checker (671行), video-to-audio (654行), curl-builder (618行)

**ツール別分割推奨プラン**:

**pdf-metadata** ✅ 完了（1683行→752行、55%削減）:

```
src/routes/tools/pdf-metadata/
├── +page.svelte              # メインUI（752行、ファイルアップロード、結果表示）
├── types.ts                  # 型定義（112行、PDFReport, Finding等）
├── pdf-parser.ts             # PDF解析ロジック（849行、parsePDFNonRender等）
└── findings.ts               # Findings生成・分析ロジック（50行）
```

**whois-lookup** ✅ 完了（1341行→739行、45%削減）:

```
src/routes/tools/whois-lookup/
├── +page.svelte              # メインUI（739行、検索UI、結果表示）
├── types.ts                  # 型定義（59行、DNSRecord, IPGeoInfo等）
└── whois-parser.ts           # Whois解析ロジック（456行、performSearch等）
```

**string-decoder** ✅ 完了（984行→475行、52%削減）:

```
src/routes/tools/string-decoder/
├── +page.svelte              # メインUI（475行、デコードUI、結果表示）
├── types.ts                  # 型定義（34行、EncodingFormat, DecodeResult等）
├── decoders.ts               # 18種類のデコーダー関数（229行）
└── auto-detect.ts            # エンコード自動検出ロジック（289行）
```

**ctf-cipher** ✅ 完了（900行→356行、60%削減）:

```
src/routes/tools/ctf-cipher/
├── +page.svelte              # メインUI（356行）
├── types.ts                  # 型定義（DecryptResult, DecryptGroup）
├── cipher-tools.ts           # 暗号解読関数（Caesar, XOR, Rail Fence等、260行）
└── scoring.ts                # 信頼度評価システム（336行）
```

### ツール一覧と技術的注意点

**基本情報**: 全ツールは`src/lib/data/tools.ts`で管理、ファイルベースルーティング採用

**共通機能**:

- 自動コピー機能（変換ツール）
- 自動ダウンロード（ファイルを作るツール）: 音声・動画編集、メディア圧縮（画像は複数ならZIP）、PDF圧縮、動画→音声変換、動画逆再生、画像メタデータの削除は、処理が終わったら結果をダウンロードし、ボタンからもう一度保存できる。複数の形式を同時に作る画像形式変換と、ダウンロード自体が操作のPDF編集・画像サイズ変更は対象外
- Iconifyアイコンシステム
- レスポンシブデザイン

**技術的注意点**:

- **Canvas要素管理**: QRツールでcanvas要素のbindが失われないよう、条件付き表示でも要素は常にDOMに配置
- **Clipboard API**: モダンブラウザの`navigator.clipboard.read()`でHTMLとプレーンテキスト両方取得、HTMLタグ自動判定で適切な処理分岐
- **自動コピー機能**: 変換ツールで結果を自動的にクリップボードにコピー（エラーハンドリング付き）
- **ローディング状態**: 外部API呼び出し時の`isLoading`状態とスピナー表示パターン
- **LaTeX特殊文字エスケープ**: CSV→LaTeXツールで特殊文字（$, &, %, #, ^, \_, {, }, \, ~）を適切にエスケープ

#### 表の転置（新規ツール）

- **入力形式**: クリップボードの `text/plain`（TSV/CSV）または `text/html`（`<table>`）。Excel・スプレッドシートのコピー想定
- **転置**: 行の長さが異なる表は空セルで正規化してから転置。出力は TSV（タブ区切り）で Excel 等へ貼り付け可能
- **自動コピー**: 転置結果を `navigator.clipboard.writeText` で自動コピー

#### 暗号解読

- **Brute forceアプローチ**: Caesar cipher（シフト1〜25）、XOR single-byte（255パターン）など、全パターンを試行して信頼度順にソート
- **信頼度評価システム**: 印字可能文字の割合（30点）、英単語の出現（30点）、文字頻度分析（40点）で平文らしさを0-100で評価
- **XOR brute force**: `TextDecoder`の`fatal: true`オプションでUTF-8デコード失敗時に例外をスロー、印字可能文字（0x20-0x7E）のみをフィルタリング
- **Rail Fence cipher**: レール数2-5のパターンを試行。ジグザグパターンの復号化には、まず各レールに文字を配置し、その後ジグザグ順に読み取る2段階処理
- **Base64多段デコード**: 最大10回までBase64デコードを繰り返し、各段階の結果を保存。無限ループ防止のため、デコード結果が元と同じ場合は中断
- **文字頻度分析**: 英語の文字頻度（ETAOIN...）と比較して上位5文字の一致度を計算。英単語（the, be, to...）の出現も評価
- **パフォーマンス**: 入力は1,048,576コードユニットまで。解析は専用Workerで行い、入力変更・クリア・離脱時に終了する。長い候補は先頭4,096コードユニットを表示し、コピーでは全文を取得する。

#### Base64⇄画像変換

- **クリップボード入力**: 「クリップボードから画像を読み込む」ボタンは`navigator.clipboard.read()`で`image/*`を取得（権限必須）。加えて`<svelte:window on:paste>`でCtrl+V貼り付けにも対応（「画像 → Base64」タブ選択時かつ画像ファイルを含む場合のみ`preventDefault`し、テキスト貼り付けは妨げない）

#### ULIDタイムスタンプ抽出

- **自前デコード**: ULID仕様（Crockford's Base32）のデコードを自前実装。外部ライブラリは未使用。
- **タイムスタンプ抽出**: 先頭10文字（48bit、ミリ秒精度Unixtime）のみをデコード対象とし、残り16文字（ランダム性部分）は文字セット検証のみ行う。

#### Unixtime変換

- **双方向変換**: Unixtime→日時、日時→Unixtimeを独立したセクションとして提供（相互バインディングによる無限ループを回避するため、双方向の自動同期はしない）。
- **タイムゾーン表示**: `Intl.DateTimeFormat`の`timeZone`オプションでUTC/JST等を表示。`datetime-local`入力はブラウザのローカルタイムゾーンとして解釈される点に注意。

#### JWTデコーダ

- **自前デコード**: Base64URLデコード（`-`/`_`→`+`/`/`変換、パディング補完）とJSON.parseによる自前実装。外部ライブラリ（jwt-decode等）は未使用。
- **署名検証なし**: デコードのみでHeader/Payloadの署名検証は行わない旨をUI上に明記。
- **UTF-8対応**: `TextDecoder('utf-8', { fatal: true })`でマルチバイト文字を含むペイロードも正しくデコードし、不正なバイト列は例外として検出。
- **日時クレーム表示**: `exp`/`iat`/`nbf`クレームを検出した場合、Unixtime（秒）からUTC日時に変換して併記。

### レスポンシブサイドバー

プロジェクトには高機能なレスポンシブサイドバーを実装：

- **デスクトップ**: 固定位置に表示。ヘッダーのボタンで隠せ、隠した状態は`localStorage`（`helpful_tools_sidebar_collapsed`）に保存する。隠している間はメイン領域の左上に「サイドバーを表示」のアイコンボタンを出す
- **モバイル**: ハンバーガーメニューでオーバーレイ表示
- **機能**: カテゴリ別ツール表示、現在ページハイライト、キーボード操作対応（ESC）
- **表示形式**: 最初はカテゴリだけを表示し、クリックで中のツールを開く。開くのは1つだけで、ほかを開くと閉じる（ホームも同じ）。表示中のツールのカテゴリは、事前描画のHTMLでも開いた状態にする（`$effect`はブラウザでしか動かないため、`$state`の初期値に入れる）。検索中は一致したツールをすべて開いて表示する。ホームへはサイト名のリンクで戻る
- **カテゴリの色**: `categories`の`color`（アイコンの色と背景）で、操作の色（リンク・選択中）は青に揃える。Tailwindが見つけられるよう完全なクラス名で書き、`src/lib/data/`は`.gitignore`の`data/`に当たるため`app.css`の`@source`で走査させている
- **実装**: `src/lib/components/Sidebar.svelte` + `src/routes/+layout.svelte`

### 重要な技術的注意点

- **Canvas要素管理**: QRツールでcanvas要素のbindが失われないよう、条件付き表示でも要素は常にDOMに配置
- **Clipboard API**: モダンブラウザの`navigator.clipboard.read()`でHTMLとプレーンテキスト両方取得、HTMLタグ自動判定で適切な処理分岐
- **自動コピー機能**: 変換ツールで結果を自動的にクリップボードにコピー（エラーハンドリング付き）
- **ローディング状態**: 外部API呼び出し時の`isLoading`状態とスピナー表示パターン
- **アイコン管理**: @iconify/svelteで型安全なアイコン表示、条件付きレンダリングでundefined対策
- **統一UIパターン**: Iconifyアイコン + `text-3xl font-bold`（タイトル）+ `max-w-*xl mx-auto`（コンテンツ幅）
- **カテゴリ表示システム**: ホーム画面とサイドバーでカテゴリ別ツール分類、検索時は全ツール横断表示に自動切り替え

#### 正規表現テスター（新規）

- **正規表現エンジン**: 専用WorkerでJavaScript RegExpを実行（`u`フラグ既定ON）。応答が1秒を超えた場合と入力変更時はWorkerを終了する。
- **ゼロ幅一致対策**: `g`フラグ時は`matchAll()`を使い、`u`フラグ有効時もUnicodeの文字境界に従って次の一致へ進む。
- **ハイライト**: 一致範囲のみ `<mark>` で着色。オーバーラップは未対応（先着順）。

#### 画像形式変換（新規ツール）

- **透過の扱い**: JPEG出力時は背景色で合成（ユーザー指定可）。
- **MVP形式**: PNG/JPEG/WebPに対応。
- **リソース解放**: `URL.createObjectURL`で作成したURLは使用後に`URL.revokeObjectURL`で解放。
- **バッチ処理**: 大量画像はUIブロック回避のため、段階的にWeb Worker + OffscreenCanvas導入を検討。

#### 画像サイズ変更

- **縦横比の連動**: 幅・高さは`bind:value`にせず`oninput`で編集された側から相手を計算する（`heightFor()`/`widthFor()`、元の縦横比基準）。固定を外すと別々に変えられ、固定に戻すと幅に合わせて高さを戻す。倍率ボタンは`scaleSize()`。
- **上限**: `sizeError()`で1辺16384px・面積268,435,456pxを超える指定を断る（Canvasの上限）。
- **書き出し**: `createImageBitmap`（EXIFの向きを反映）を読み込み時に1回だけ作り、保存ボタンでCanvasに`imageSmoothingQuality: 'high'`で描いて書き出す。メタデータは残らない。JPEGは白で合成し、「元の形式のまま」でCanvasが書き出せない形式はPNGにする。

#### Pythonコード解析（新規ツール）

- **Pyodide使用**: 専用WorkerからCDN上のPyodide (v0.25.0) を読み込む。
- **インジェクション対策**: ユーザーコードは`pyodide.globals.set()`で安全に渡す（`JSON.stringify()`によるインジェクションリスク回避）。
- **実行時間**: 解析・実行が5秒を超えたらWorkerを終了し、次の入力用にPython環境を初期化する。ページ離脱時にもWorkerを終了する。
- **エラーハンドリング**: `instanceof Error`で型安全なエラーメッセージ表示。
- **表示機能**: AST（抽象構文木）とBytecode（dis.Bytecode）の2つの視点でPythonコード解析、実行出力も確認可能。

#### ハッシュ値計算（新規ツール）

- **crypto-js使用**: MD5計算にcrypto-jsを使用（Web Crypto APIでMD5は未サポート）。Uint8Array経由でWordArrayに変換。
- **Web Crypto API**: SHA系のハッシュ計算に使用。HTTPS環境でのみ利用可能なため、利用可能性チェック実施。
- **デバウンス処理**: テキスト入力モードで300msのデバウンス処理により、パフォーマンス改善。
- **リアクティビティ**: Svelte 5の`$state`を使用して、オブジェクトのプロパティ変更を適切に検知。

#### Hexダンプ（新規ツール）

- **メモリ効率**: `file.slice()`で必要な部分のみ読み込み、大きなファイルでもメモリ効率良く処理。
- **表示制限**: 既定1 MiB、最大10 MiBを読み込み、128行ずつ表示する。コピーには設定上限までの全行を含める。
- **xxd形式**: オフセット（8桁16進数）、16進数表示（2バイトごとにスペース）、ASCII表示（印字可能文字のみ）の標準xxdコマンド形式。
- **アクセシビリティ**: マウスイベントハンドラを持つ`<span>`要素に`role="button"`と`tabindex="0"`を追加して支援技術対応。

#### エンコード文字列デコーダ（新規ツール）

- **対応形式**: 手動選択は19種類（URL、HTML Entity、Base64、Unicode、16進数、8進数、Punycode、ROT13、Morse Code等）。自動検出では対応形式の候補を提示する。
- **自動検出機能**: 正規表現パターンマッチングで入力からエンコード形式を自動推定、信頼度スコア付きで複数候補を提示
- **入力サイズ制限**: DoS攻撃対策として10MBの入力サイズ制限を実施、超過時はエラーメッセージを表示
- **非推奨API回避**: `String.prototype.substr()`を`substring()`に置き換え、将来のブラウザ互換性を確保
- **エラーハンドリング**: `instanceof Error`による型安全なエラー処理、各デコード関数で適切な例外スロー
- **HTML文字参照**: ブラウザのHTML解析を使い、文字参照を1段だけデコードする。HTML/URLエンコーダと共通の処理を使う。
- **Quoted-Printable**: UTF-8として復号し、形式名にも明記する。不正なバイト列はエラーにし、メールの文字セット指定は扱わない。

#### メディア圧縮（画像・動画・音声）

- **構成**: `+page.svelte`がドロップされたファイルの種類を`media-kind.ts`の`pickFiles()`で判定し（最初の対応ファイルの種類に合わせ、画像はすべて・動画と音声は1つ目だけ）、`image/ImagePanel.svelte`・`video/VideoPanel.svelte`・`audio/AudioPanel.svelte`のいずれかを表示して`bind:this`経由で`add(files)`を呼ぶ。種類が変わるとパネルを作り直す（前の作業は破棄）。パネルの`isBusy()`が真の間は、作業を失わないよう追加・切り替えを断る。動画のサイズ確認（`acceptVideoSize()`、2GB超は不可・500MB以上は確認）も切り替え前に行う。
- **レベル定義**: 各種類の`levels.ts`に`LEVELS`（弱・中・強・最大）を置き、PDF圧縮と同じく`customFrom()`で直前のレベルを初期値にしてカスタム編集し、`resolveSettings()`で`<select>`の値を数値に揃える。レベルのラジオボタンは共通の`LevelPicker.svelte`。
- **元のまま返す**: どの種類も、結果が元のファイル以上なら元のファイルを返す。

**画像**

- **入力**: `image/*`（SVGは`createImageBitmap`で読めないため除く）と、種類が空のときの拡張子（PNG/JPEG/WebP/GIF/BMP/AVIF）。HEICなどはブラウザが読めるときだけ処理できる。
- **レベル**: 倍率（縦横を等倍・50%・33%・20%）・品質・出力形式の組み合わせ。`scaleSize()`で縮小する（拡大はしない）。出力はJPEG/WebPのほか、`canEncodeAvif()`でCanvasが書き出せると確認できた場合だけAVIFを選べる（カスタムを開いたときに1回だけ調べる）。
- **再エンコード**: `compressImage()`が`createImageBitmap`（EXIFの向きを反映）で読み込み、Canvasで縮小して`toBlob`で書き出す。メタデータは残らない。JPEG出力は白で合成し、「元の形式のまま」でCanvasが書き出せない形式（GIF・BMP等）はPNGにする。ブラウザが指定形式で書き出せない場合（PNGで返る）はエラーにする。
- **メタデータ**: 小さくならず元のまま返した画像にはメタデータが残る（UIにも表示）。
- **複数ファイル**: 1枚ずつ順に処理し、クリアで世代番号を進めて進行中の結果を捨てる。まとめてダウンロードは`fflate`の`zipSync`（level 0、画像は圧縮済みのため）で、`uniqueNames()`で重複名に番号を付ける。

**動画**

- **方式**: 元動画を再生しながらCanvasに描き、`captureStream()`と`MediaRecorder`で録画し直す。処理時間は動画の長さと同じ程度かかる。
- **レベル**: 倍率（縦横を等倍・50%・33%・20%）・映像/音声ビットレートの組み合わせ。出力形式はブラウザの対応状況で選択肢が決まるため、レベルとは別に選ぶ。
- **解像度**: `scaleSize()`で縦横に倍率をかける（拡大はしない）。縮小時はH.264で録画に失敗するブラウザがあるため縦横とも偶数に丸める。

**音声**

- **FFmpeg.wasm**: 動画→音声変換と同じく`_shared/ffmpeg-core.ts`でコアをCDNから読み込む（パネル表示時）。出力はMP3（libmp3lame）・AAC（M4A）。この FFmpeg.wasm（core 0.12.6）の libopus はステレオの音声で落ちる（メモリ違反、またはエラー）ため、Opus は出力に使わない。入力の拡張子はmp3/m4a/aac/wav/flac/ogg/opus/wma/weba/mka/aif(f/c)/caf/amr/ac3/mp2。エンコード失敗後はWASMの状態が壊れうるため、FFmpegを作り直す。
- **引数の検証**: `buildArgs()`は形式・ビットレート・サンプルレートを選択肢（`BITRATES`・`SAMPLE_RATES`）に含まれる値だけ受け付ける。`-vn`でカバー画像は含めず、タグは引き継ぐ。
- **進捗**: FFmpegのログの`Duration:`と`time=`を`parseDuration()`/`parseTime()`で読んで計算する。
- **サンプルレート**: レベルの弱〜強は元のまま。元が低いサンプルレート（22.05 kHz等）だとMP3は160 kbpsを超えられず失敗するため、エラーメッセージでサンプルレートの指定を案内する。

#### 音声・動画編集（カット・結合・ノイズ軽減）

- **構成**: 素材（`MaterialCard.svelte`：音量のグラフ・音の処理・試聴。試聴は処理後の音があればそれ、なければ元の音を1つのプレーヤーで流し、グラフのクリックで再生中も位置を動かせる。流す音が変わったら同じ位置から流し直す。グラフはドラッグでシーケンスへ追加もできる）とシーケンス（`Timeline.svelte`：映像・音声1・音声2の3トラック、`SequencePlayer.svelte`：通しのプレビュー）に分ける。音声と動画の素材は混ぜてよい。読み取れた素材は末尾に自動で並ぶ（動画は映像と音声1、音声は音声1）。
- **シーケンス**: 区間は`{materialId, track, at, start, end, fadeIn, fadeOut, link}`の配列で、`at`はシーケンス上の開始時刻。同じトラックの中では重ならず（`hasOverlap()`）、間は空けてよい。動画の映像と音は同じ`link`を持ち、移動・トリム・分割・フェードは一緒に行う（`withGroups()`）。映像を消すと結んだ音も消え、音だけを選べば音だけ消える（`removeSelection()`）。単独の音声だけ音声1・2の間を移せる。操作はすべて`sequence.ts`の純粋関数で、重なる操作は反映しない（`moveClips()`は変わらなければ元の配列、重なるなら`null`を返し、ページは重なるときだけ知らせる。`trimClip()`は開始を前へ延ばすとき0秒で止める）。プレビューでは、同じ素材で続く区間（分割した区間など）の境界ではシークしない。素材の配置は`placeMaterial()`（指定の位置以降で空いているところへ詰めて置く。音声は音声1がふさがっていれば音声2）。分割（`S`）は選んだ区間、なければ再生位置をまたぐすべての区間を分ける。トラックの何もないところをクリックすると間（`gapAt()`）を選び、Deleteで`closeGap()`が間より後ろをすべてのトラックで前へ詰める（ほかのトラックと重なるなら詰めない）。
- **FFmpegは2つ**: `ffmpeg-runner.ts`の`FfmpegRunner`が1インスタンスで処理を順に実行する。素材の情報・音量のグラフ・試聴は`background`、書き出しは`exporter`で動かし、書き出しが後ろの処理を待たないようにする（`exporter`も最初の素材の追加時に読み込んでおく）。素材は`WORKERFS`で読み取り専用にマウントし（名前は`source.<拡張子>`に付け替える）、メモリへコピーしない。マウントの記録はインスタンスごとに持ち、素材を削除したら`release()`で外す。処理が失敗・中止したらインスタンスを捨て、次の処理で読み込み直す。FFmpegの読み込み中に`cancel()`された処理は、読み込み後に始めずに失敗させる。
- **素材の情報**: 出力なしの`-i`実行のログを`parseProbe()`で読み、長さ・音声の有無・映像のコーデック・回転後の大きさ・フレームレートを得る。
- **音量のグラフ**: `waveform.ts`が8 kHzの16bit PCMをチャンネルを混ぜずに書き出させ（チャンネル数は`parseProbe()`の`audioChannels`）、50点/秒のRMSをチャンネルごとに求めて最大を取る（平均すると片側だけの音が6 dB小さく出るため）。最大振幅では普通の音でも上限に張り付くため、RMSを-60〜0 dBの対数軸で0〜1にする。`Waveform.svelte`はCanvasに1列ごとの最大値を下から描き、拡大時はCanvasの幅を上限（16384px）に抑えてCSSで引き伸ばす。作れなくても編集は続けられる。
- **音の処理（素材ごと）**: `AudioSetting`（ノイズ低減`denoise`・話し声強調`voice`をそれぞれなし・弱・中・強で、倍率`GAINS`（×0.25〜×16の2倍刻み）、低音カット、ゲート）を`audioFilter()`が「`highpass=f=80` → `afftdn`（ノイズ低減。強さで`nr`）→ `arnndn`（話し声強調。強さで`mix`）→ `agate`（話し声の合間の小さな音をさらに約30 dB下げる）→ `volume`」の順のフィルタにする。RNNoiseのモデルは話し声強調があるときだけ使う（`usesRnnoise()`）。素材カードでは`PROCESSING_LEVELS`（なし・弱・中・強）から一式で選び（`RichSelect.svelte`で、開いたリストにだけ処理の内容の補足を出す。ネイティブの`<select>`を`appearance: base-select`にし、`<selectedcontent>`では補足を隠す。Svelte 5.59以上が必要（それ未満は`<select>`内の`<button>`をエラーにする）。非対応のブラウザ（Firefoxなど）では通常のプルダウンになり、括弧を補って「強（…）」のように1行で出る）、個々の設定は折りたたみの「詳細」で変える（どの段階とも違えば`processingLevelOf()`がカスタムを返す）。ゲートはどの段階にも含めず、詳細でだけ選べる。処理後の音の状態（作成中・処理済み・作り直す）は設定の横に短く出す。
- **処理後の音と倍率**: 中身を変える処理がある素材（`needsProcessing()`。倍率は含めない）は、詳細の設定の最後の変更から0.8秒待って（選択肢を続けて試すときに途中の設定まで処理しないため。「音の処理」の段階を選んだときは待たない）処理後の音を作り、試聴・プレビュー・音量のグラフに使う（`sameAudio()`で倍率以外が今と同じときだけ）。倍率は処理後の音に含めず、再生時に`playback-gain.ts`がWeb Audioの`GainNode`でかける（`<audio>`の`volume`は1までのため。要素は一度つなぐと外せないので、倍率が1のままの要素はつながない。再生中の変更は`setTargetAtTime`でなめらかに変える。Safariは操作の中で同期的に`resume()`しないとAudioContextが止まったままになるため、再生ボタンの処理の最初に`resumePlayback()`を呼ぶ）。音量のグラフは倍率のdB分だけ上下にずらして描く。書き出しでは`volume`をかける。倍率を上げると割れうる旨を表示する（リミッターはかけない）。
- **全体の音量を揃える（書き出しの設定）**: `OutputPlan.normalize`なら、結合した後の音声に1回だけ`loudnorm`（-16 LUFS、1回で処理する動的な方式）をかける（映像をコピーするときも音声にはかける）。`loudnorm`は192 kHzで出力するため`aformat=sample_rates=48000:channel_layouts=stereo`で戻す（チャンネル数の違う素材を結合すると途中で配置が変わり、指定しないとフィルタを組み直せず失敗する。`aresample`ではチャンネル配置を決められず失敗する）。そのため揃えるとステレオになる。プレビューには反映されない。
- **映像の向き（素材ごと）**: `VideoSetting`（右回りの回転・左右反転）を`orientFilter()`が`transpose`/`hflip`/`vflip`にし、書き出しでは向きを直した後の1本目の大きさに揃える。プレビューはCSSの`transform`（`orientStyle()`。CSSは右の変換から順にかかるため、書き出しと同じ「回転してから反転」になるよう反転を左に書く。90°・270°は枠に収まるよう縮める）で、向きの設定を変えたらすぐ反映する。
- **無音で分けて追加**: `silenceArgs()`（`silencedetect=noise=-40dB:d=0.5`、`-f null -`）のログを`parseSilences()`で読み、`soundRanges()`が前後0.15秒の余白を残して音のある区間にする（重なればまとめ、0.3秒未満は捨てる）。`insertRanges()`でシーケンスの末尾に足す。検出中は書き出しを止める（終わるとシーケンスが変わるため）。ボタンの文言は短く（「追加」「無音カット」）、詳しい説明はホバーで出す。
- **素材の情報**: ⓘ（ボタン）にホバー・フォーカスしたときだけ、サイズ・長さ・映像・音声の情報を吹き出しで出す。
- **フェード（区間ごと）**: 区間に`fadeIn`/`fadeOut`（`FADES`）を持ち、選択中の区間のパネルで設定する。書き出しは音声に`afade`、映像に`fade`をかけ、イン・アウトの合計が区間より長ければ比率を保って縮める（`fitFades()`。プレビューとタイムラインの表示も同じ計算）。選択中の区間の欄は、選んでいなくても同じ大きさで出し（操作は無効）、配置が動かないようにする。分割ではフェードインを前半、フェードアウトを後半に残す。プレビューは音量と映像の不透明度で再現する。フェード・向きの変更がある区間は映像をコピーしない。
- **元に戻す・やり直し**: `editClips()`がシーケンスの変更前の並びを履歴に積む（最大100）。トリムはドラッグごとの`key`で1回の操作にまとめる。素材の削除は履歴に積まず、その素材の区間を履歴からも除いて、同じ並びになった段を畳む。範囲の端で動かなかったトリムは履歴を増やさない。素材の設定の変更は履歴に含めない。
- **キーボード・選択**: Space再生、←/→で0.1秒（Shiftで1秒）移動、S分割、Ctrl/Cmd+Z・Shift+Z・Yで元に戻す・やり直し、Ctrl/Cmd+Dで選択中の複製（空いているいちばん近い後ろへ）、Delete/Backspaceで選択中の削除か間を詰める、Alt+←/→で選択中を0.1秒（Shiftで1秒）動かす（Spaceは長押しで切り替え続けない）。Shift+クリックで複数選択する。
- **吸着・スクロール**: 再生位置のクリック・ドラッグ、区間の移動・トリム、素材のドロップは、区間の端と再生位置に8px以内なら吸着させる（`snap()`。候補はドラッグ開始時に固定し、動かす区間自身の端は除く）。再生中は再生位置が見えるようにスクロールを追いかける。
- **書き出し**: `buildEditArgs(video, audio, plan)`が区間ごとに入力の`-ss`/`-t`でカットする。映像は時刻順に並べ、間と、音声が映像より後ろまで続く分を`color=c=black`で埋めて`concat`する。音声は区間ごとに処理・フェードをかけ、`aformat=sample_rates=48000:channel_layouts=stereo`で揃えてから`adelay`で開始時刻へずらし、`amix`（`normalize=0`）で重ねる。映像の区間がなければ音声として書き出す。書き出しが終わると自動でダウンロードする（結果欄のボタンからもう一度ダウンロードできる）。
- **映像のコピーと再エンコード**: 映像の区間が1つで、シーケンスと素材の先頭から始まり、元のコーデックを出力形式にそのまま入れられ、向きの変更・フェードがなく、音声がその映像より後ろへはみ出さないときは`-c:v copy`にする（`canCopyVideo()`。HEVCをMP4/MOVにコピーするときは`-tag:v hvc1`）。それ以外は最初の区間の大きさ（偶数に丸める）に`scale`+`pad`で、フレームレートに`fps`で揃える（フレームレートの異なる映像を`concat`するとFFmpeg.wasmが止まるため）。
- **出力形式**: 音声はMP3/M4A/WAV、動画はMP4・MOV・MKV（H.264/AAC）、WebM（VP8/Vorbis。libopus はステレオで落ちるため）、AVI（MPEG-4/MP3）。
- **同時に鳴らさない**: `exclusive-playback.ts`の`claimPlayback()`で、素材の試聴やシーケンスのプレビューを始めると、それまで鳴っていたものを止める。
- **プレビュー再生**: 映像は消音の`<video>`、音声1・2はそれぞれの`<audio>`で流す（動画の音も音声トラックの区間として`<audio>`で流す。処理後の音があればそれ）。要素ではなくシーケンスの時計（`performance.now()`）を基準にし、`setInterval`（非表示のタブでも止まらないよう）で各トラックの区間を探して読み込み・シーク・再生・停止を合わせ、0.25秒以上ずれたら合わせ直す。区間のないところは要素を止め、映像は黒くする。再生中にタイムラインで再生位置を動かしたら、そこから時計を進め直す。フェードは音量と映像の不透明度で再現する。
- **タイムラインの操作**: 区間のドラッグで一緒に動く区間ごと移し（左端か右端を、動かさない区間の端と再生位置に吸着）、縦に動かすと単独の音声は音声1・2の間を移る。トリム中は全体の長さが変わって倍率（px/秒）も変わるため、ドラッグ開始時の倍率で計算する。`pointercancel`では何も確定しない。素材はトラックの行にドロップした時刻・トラックに置く。
- **共通処理**: 音声ファイルの判定（`_shared/audio-file.ts`）とFFmpegのログの読み取り（`_shared/ffmpeg-log.ts`）はメディア圧縮と共用する。

#### 動画→音声変換（新規ツール）

- **FFmpeg.wasm使用**: WebAssembly版FFmpeg（@ffmpeg/ffmpeg）を使用。ブラウザ上で動画から音声を抽出。
- **CDN経由の動的読み込み**: FFmpegコア（ffmpeg-core.js, ffmpeg-core.wasm）はunpkg CDNから読み込み。初回ロードに時間がかかる。
- **対応出力形式**: MP3, AAC (M4A), WAV, OGG Vorbis, FLAC。MP3の22.05 kHzでは160 kbpsを超えるビットレートを選べない。Vorbisはチャンネル数によって使えるビットレートが異なる。
- **コマンドインジェクション対策**: ビットレート・サンプルレート・出力形式をホワイトリストで検証してから使用。
- **ファイルサイズ警告**: 500MB以上のファイルは警告を表示（制限はなし）。大きなファイルはメモリ不足の可能性をユーザーに通知。
- **仮想ファイルシステムのクリーンアップ**: `ffmpeg.writeFile()`で書き込んだファイルは変換後に`ffmpeg.deleteFile()`で削除。
- **型安全性**: `@ffmpeg/ffmpeg`から`FFmpegType`をインポートして型安全に使用。`readFile`の戻り値は`Uint8Array`であることを検証。

#### 画像メタデータ表示（新規ツール）

- **exifr使用**: EXIF/GPS/IPTC/XMPメタデータの抽出に`exifr`ライブラリ（v7.1.3以降）を使用。`translateKeys: true`で数値キーを人間が読める名前に変換。
- **ファイルサイズ警告**: 50MB以上のファイルは警告を表示。大きな画像ファイルでのメモリ不足を防ぐ。
- **C2PAの単独削除**: JPEGではC2PAを格納したJUMBFのAPP11を、PNGではcaBXチャンクを削除する。それ以外の形式は全削除のみ選択できる。
- **GPS警告**: GPS位置情報が含まれる場合、プライバシーリスクについて赤色の強調警告を表示。SNS投稿前のユーザー注意喚起。
- **複数警告の同時表示**: 警告を配列で管理（`warnings: Array<{ message: string; type: 'warning' | 'error' }>`）し、ファイルサイズとGPS警告を同時に表示可能。
- **バイナリデータフィルタリング**: `isBinaryData()`関数で複数の型付き配列（Uint8Array、ArrayBuffer、Int8Array等）を検出し、メタデータ表示から除外。
- **Svelteリアクティビティ**: 配列への追加は`push()`ではなくスプレッド演算子（`[...array, newItem]`）を使用してリアクティビティを確保。
- **型安全性**: `unknown`型を使用してメタデータの型安全性を確保。`formatValue()`関数で適切な型判定と文字列変換を実施。

#### PDFメタデータ・セキュリティ情報（改善版）

- **pdfjs-dist使用**: Mozilla開発の`pdfjs-dist`ライブラリ（v4.0.379以降）でPDF解析。WebWorkerを使用して非同期処理を実現。
- **見た目と無関係な要素にフォーカス**: レンダリング結果に影響しない要素（メタデータ、埋め込みファイル、アクティブ要素、セキュリティ、フォーム）を抽出。
- **解析対象**: `/Info`辞書、XMP、文書ID、添付、OpenAction、Additional Actions、JavaScript、外部参照、フォーム、暗号化・署名・権限を表示。PDF.jsの公開APIと、pdf-libによる間接参照・オブジェクトストリームの解析を併用する。
- **Finding機能**: JavaScript・添付をhigh、暗号化・外部参照をmediumとして分類。署名の暗号学的検証は行わない。
- **SHA-256ハッシュ計算**: Web Crypto APIの`crypto.subtle.digest()`を使用して、JavaScriptコードや埋め込みファイルのハッシュ値を計算。同一性確認や追跡に有用。
- **非同期処理**: `parsePDFNonRender()`は`async`関数で、pdfjs-distの非同期API（`getDocument()`, `getMetadata()`, `getAttachments()`など）を適切に処理。
- **型安全性**: `PDFReport`インターフェースで構造化されたレポート形式を定義。`Finding`型で検出結果の重要度とコードを管理。
- **元データの保持**: PDF.jsのWorkerには`bytes.slice()`を渡し、解析元のバッファを保持する。ファイルサイズ・ハッシュ・pdf-libによる構造解析は元データを使う。
- **CDN経由Worker**: pdf.jsのWebWorkerはunpkg CDNから動的読み込み（`pdf.worker.min.mjs`）。バージョンは`pdfjsLib.version`で自動取得。
- **部分的な解析失敗**: 構造を解析できない場合は`INCOMPLETE_STRUCTURE`のFindingを追加し、検出結果が不完全な可能性を表示する。

#### PDF操作（新規ツール）

- **pdf-lib使用**: ブラウザ上でPDFの結合・分割・ページ編集・圧縮を実行。`PDFDocument.load()`/`copyPages()`/`addPage()`を使用。
- **PDF編集（pdf-edit）**: 結合・分割・ページ編集を1画面に統合。ページは元ファイルへの参照`{srcId, pageIndex}`として保持し、移動・削除・分割・結合は`organizer.ts`の純粋関数で配列操作のみ行う。PDFの組み立ては書き出し時の`assemblePdf()`1回だけ。
- **copyPagesのまとめ呼び出し**: `copyPages`は呼び出し単位で共有リソース（フォント等）をコピーするため、`assemblePdf()`では元ファイルごとに1回だけ呼び、出力サイズの肥大化を防ぐ。
- **ドラッグの種別判定**: ページ・ファイル並び替えのドラッグ中は`drag`状態を持ち、OSからのファイルドロップと区別する。
- **圧縮（pdf-compress）**: `copyPages`で新規文書に移さず、元の文書を直接最適化する（しおり・フォーム等を保つため）。処理順は `compress.ts` の `compressPdfFile()` を参照: 付加データ削除（サムネイル・PieceInfo・XMP・添付）→ 辞書と中身が一致するストリームの重複排除 → Root/Infoから到達不能なオブジェクトの削除 →（任意）画像再圧縮 → ストリームの再圧縮 → `useObjectStreams: true`で保存。結果が元以上なら元ファイルを返す。
- **ストリームの再圧縮**: `recompressStreams()`で描画命令・フォント・図などを`fflate`の`zlibSync`（level 9）で圧縮し直す（`CompressionStream`は圧縮レベルを指定できないため）。Filterなし・汎用フィルタ（Flate/LZW/ASCIIHex/ASCII85/RunLength）のみのストリームは完全に復号してFlate 1段にする。単一DCTDecodeのJPEGには、小さくなる場合だけ可逆のFlateを重ねる（`[/FlateDecode /DCTDecode]`）。予測子付きの単一FlateDecodeは、pdf-libが予測子を戻さないことを利用して予測済みのデータを圧縮し直し、`DecodeParms`を保つ。XMPメタデータは非圧縮推奨のため対象外。
- **画像の配置解析**: `image-placement.ts`の`collectImagePlacements()`がページの描画命令を字句解析し、`q`/`Q`/`cm`で変換行列を追って、`Do`で描かれる画像の紙面上の大きさ（インチ、軸ごとの最大値）を求める。Form XObjectは`/Matrix`を掛けて再帰（循環・深さ制限あり、復号結果はキャッシュ）、注釈の外観（`/AP /N`）は`/BBox`を`/Rect`に合わせて配置、`/UserUnit`も反映する。インライン画像のバイナリは読み飛ばす。画像の`/SMask`にも親と同じ配置を記録する。タイリングパターン・Type3フォント内の画像は大きさを追えないため無限大（縮小しない）として記録する。`Do`の総数が`MAX_DO_OPERATIONS`を超えたら`null`を返し、呼び出し側はページの長辺基準で扱う。
- **容量の内訳**: `analyzeSpace()`でストリームを画像・フォント・描画命令・Form XObject・添付・XMP・サムネイルに分類。画像の実効ppiは最も大きく描かれた箇所での値（配置不明なら「—」）。
- **画像再圧縮**: DeviceRGB/DeviceGray・成分数3/1のICCBased、8bpc、単一フィルタ（DCT/Flate）または`[/FlateDecode /DCTDecode]`のみ対象。`/ImageMask`・`/Mask`・`/Decode`付き、Canvasの面積上限（`MAX_CANVAS_PIXELS`）超えは除外。実効ppiが上限を超える画像を、どちらの軸も上限を下回らない範囲で縮小する（配置不明の画像はページの長辺いっぱいに描かれるものとみなす）。CanvasのJPEG出力は常に3成分のため、JPEG化はRGB系を基本とし、Grayは`jpegGray`有効時のDeviceGrayのみ（`/ColorSpace`を`DeviceRGB`に書き換え。ICC付きGrayは階調が変わるため常に除外）。SMaskは1成分である必要があるため常に可逆（Flate）で、親画像の配置に合わせて縮小し、`/Matte`付きは親・マスクとも対象外。色数256以下のFlate画像（スクリーンショット・図）は`jpegFewColors`無効時はJPEGにせず、縮小時のみFlateで再符号化。JPEGの復号は`createImageBitmap`に`imageOrientation: 'none'`・`colorSpaceConversion: 'none'`を指定（PDFビューアはEXIFの向き・ICCを使わないため）。
- **フォントのサブセット化**: `font-subset.ts`がまるごと埋め込まれた Type0（`/Identity-H`・`/Identity-V`）+ CIDFontType2（`/FontFile2`）を、使用字形だけに減らす。字形番号を保つ（HarfBuzz の`RETAIN_GIDS`）ため描画命令は書き換えない。使用字形はページ・Form・注釈の全外観・タイリングパターン・Type3の描画命令の`Tf`と`Tj`/`TJ`/`'`/`"`から集め、Formにはテキスト状態（現在のフォント）を引き継ぐ。走査しなかったリソース辞書（`/DR`など）から参照されるフォントは対象外。サブセット後は名前に6文字の接頭辞を付け、`/CIDSet`を削除する。`hb-subset.ts`は`harfbuzz-subset.wasm`のC APIを直接呼ぶ。WASM（約680KB）は対象フォントがある場合だけ`hb-wasm.ts`で取得する。
- **フォントの最適化**: `optimizeFontPrograms()`が CIDFontType2 だけが使う TrueType（`/FontFile2`）から、描画に使わない表（`CID_UNUSED_TABLES`：GSUB・GPOS・cmap・post など。OS/2・name は一部の印刷系が参照しうるため残す）を全字形を残したまま削る。PDF仕様で TrueType に必要なのは head hhea loca maxp cvt prep glyf hmtx fpgm で、cmap は単純な TrueType でのみ使うため、単純な TrueType と共有するファイル（`/Type` の有無によらず、CIDFontType2 以外のディスクリプタから参照されるもの）は対象外。`removeHinting`（強・最大）ではヒンティング（`NO_HINTING`）も削る。サブセット化（`subsetFonts()`）でも同じ表を削る。
- **座標の丸め**: `content-precision.ts`がパス構築の演算子（`m` `l` `c` `v` `y` `re`）のオペランドだけを、紙面上の誤差が`roundTolerancePt`以内になる桁数に丸める（`cm`・色・文字位置は触らない。強0.1pt・最大0.25pt）。桁数はその時点の変換行列の拡大率から決め、Form XObjectは`collectPlacements()`で集めた全配置の最大拡大率を基準にする。拡大率を追えないForm（パターン・Type3・ExtGStateのソフトマスク内、深さ超過は`Infinity`）・複数箇所で共有されるページのContents・走査量超過の文書は対象外。Contentsが演算子の途中で分割されていたら（`scanContent()`の戻り値が残ったオペランド数）、そのページの以降のストリームは触らない。字句解析が返すオペランドの位置（spans）で元データを部分的に書き換える。
- **圧縮レベル**: `levels.ts`の`LEVELS`（画質を維持・弱・中・強・最大。最大のみ添付ファイルも削除）で付加データの削除と画像設定を一式で定義する。カスタムは`customFrom()`で直前のレベルを初期値にし、`resolveSettings()`で処理用の設定に変換する（`<select>`の値は数値に揃える）。UIは`CompressOptions.svelte`（レベル・カスタム設定）と`SpaceBreakdown.svelte`（圧縮前後の内訳）に分割。
- **Web Worker**: 解析・圧縮は`compress.worker.ts`で実行し、`worker-client.ts`がジョブごとにWorkerを作って完了・失敗・キャンセル（`terminate()`）で破棄する。`compressPdfFile()`は進捗コールバックで段階（読み込み・整理・フォント・座標・画像・ストリーム・保存・解析）と件数を通知し、UIは1本の進捗バーで、各段階に均等な区間（1/8ずつ）を割り当て、その中を段階内の件数で埋める。画像の再圧縮では使い終えた`OffscreenCanvas`の幅・高さを0にして画素バッファをすぐ解放する。Workerには`document`がないため、画像の再圧縮は`OffscreenCanvas`（`convertToBlob`）を使う。設定は`$state.snapshot()`でProxyを外してから送る（Proxyは構造化クローンできない）。
- **メモリ使用量**: 結合・分割・編集・圧縮とも大きなファイルはメモリ使用量に注意。

#### Pcap解析（新規ツール）

- **自作バイナリパーサー**: pcap/pcapngファイルのバイナリ解析を`DataView`で実装。マジックナンバー（0xa1b2c3d4）でエンディアン判定し、ビッグ/リトルエンディアン両対応。
- **時刻とリンク層**: pcapのマイクロ秒・ナノ秒、pcapngのインターフェースごとの時刻単位とオフセットを扱う。時刻なしのパケットは不明として表示する。Windows LSOv2の全長0のTCPは、記録されたフレーム内で解析する。
- **階層的プロトコル解析**: Ethernet（14バイト）→ IPv4（可変長）→ TCP/UDP（可変長）と段階的にヘッダーをデコード。各層で必要なバイト数を検証して不完全パケットでもクラッシュしない設計。
- **統計情報の効率的集計**: パケット配列を1回走査でプロトコル分布・IPアドレス分布・ポート分布をすべて計算。`Record<string|number, number>`型でカウント集計。
- **パケットビューア機能**: タブ切り替えで統計表示とパケット一覧を切り替え。プロトコル・IP・ポート・ペイロード検索の柔軟なフィルタリング。
- **インタラクティブ詳細表示**: パケットクリックでEthernet→IPv4→TCP/UDPの階層構造を展開表示。TCPフラグ（SYN/ACK/FIN等）を人間が読める形式で表示。
- **16進ダンプ最適化**: 最大512バイトまで表示してDOM描画負荷を軽減。`xxd`コマンドと同じフォーマット（オフセット8桁、16進数、ASCII）で表示。
- **パフォーマンス最適化**: パケット一覧は最大1000パケットまで表示制限。
- **正規表現フォールバック**: ペイロード検索で正規表現エラー時は自動的に文字列検索にフォールバック。
- **A11y対応**: フィルター入力欄の`label`に`for`/`id`属性を追加してアクセシビリティ確保。

## 開発時の注意点

### 開発の進め方

新機能追加や大きな変更を行う際は、以下の手順に従ってください：

- **計画を立てる**: 新機能追加前に、どのような実装が必要かを明確にする
- **ドキュメント化する**: 必要に応じて実装計画や設計をドキュメント化します
- **タスクを分割する**: 実装が必要な機能を小さなタスクに分割し、1つずつ実装する
- **計画の見直し**: 実装中は、各タスクが完了したら、毎回計画を見直す
- **難易度の高いタスク**: 難易度が高いタスクの場合は、`codex exec <prompt>`を使用して、codexと対話を行いながら実装を進める

### コードスタイルと品質

コードの品質を保つため、以下のガイドラインに従ってください

- **テストを書く**: 新機能追加時はユニットテストを作成する
- **実装前に大まかな設計を行う**: どのように実装するかを事前に考え、大まかなドメインモデルを作成する

### コードレビューとコミット

コードの生成が完了したら、必ず以下の手順でコードレビューとコミットを行ってください。

1. **コードレビュー**: CLAUDEの`code-reviewer`エージェントを使用して、生成されたコードの品質とセキュリティを確認します。この手順は、レビューの指摘がなくなるまで繰り返します。
2. **セキュリティチェック**: 生成されたコードにセキュリティ上の問題がありうる場合は、`/security-review`コマンドを使用して、セキュリティの脆弱性を確認します。セキュリティ上の問題が検出された場合は、修正を行います。
3. **ドキュメントの更新**: 生成されたコードに関連するドキュメント（README.mdやCLAUDE.mdなど）を必要に応じて更新します。特に、新しいツールを追加した場合は、`src/lib/data/tools.ts`の更新と合わせて、ドキュメントも更新してください。
4. **コミット**: レビューが完了したら、変更をGitにコミットします。git管理されていないリポジトリの場合は不要です。huskyを用いて、エラーが検出された場合は修正を行います。

## CI/CD

### GitHub Actions

プロジェクトではGitHub Actionsを使用して、以下の自動チェックを実行しています：

**`.github/workflows/ci.yml`** - メインのCIパイプライン:

- **トリガー**: `main`ブランチへのpush、PRのopen/update
- **実行内容**:
  1. **Linter** (`npm run lint`): Prettier + ESLint
  2. **Type Check** (`npm run check`): TypeScript型チェック
  3. **Tests** (`npm run test:run`): Vitest による337個のユニットテスト

**テストカバレッジ**:

- ツールの純粋関数と、入力・設定変更・非同期処理を確かめるコンポーネントテストを配置。ツール間で共用する処理のテストは`tools/_shared/`に置く。
- コアロジックに絞った実用的なテスト戦略
- 外部依存やブラウザAPIに依存する部分は除外

**その他のワークフロー**:

- **`gh-pages.yml`**: GitHub Pagesへのデプロイ
- **`claude.yml`**: Claude Code統合（存在する場合）
