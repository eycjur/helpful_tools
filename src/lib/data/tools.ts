// color: カテゴリのアイコンの色。Tailwind はクラス名をそのまま見つけたものだけ生成するため、
// 組み立てずに完全なクラス名で書く（このディレクトリは .gitignore に当たるため app.css の @source で走査させている）
export const categories = [
	{
		name: 'Markdown・表の変換',
		icon: 'mdi:language-markdown',
		color: { text: 'text-violet-600', tile: 'bg-violet-50 text-violet-600' }
	},
	{
		name: 'テキスト編集・比較',
		icon: 'mdi:text-box',
		color: { text: 'text-sky-600', tile: 'bg-sky-50 text-sky-600' }
	},
	{
		name: 'エンコード・暗号',
		icon: 'mdi:key-variant',
		color: { text: 'text-amber-600', tile: 'bg-amber-50 text-amber-600' }
	},
	{
		name: '画像・動画・音声',
		icon: 'mdi:image-multiple',
		color: { text: 'text-emerald-600', tile: 'bg-emerald-50 text-emerald-600' }
	},
	{
		name: 'PDF',
		icon: 'mdi:file-pdf-box',
		color: { text: 'text-rose-600', tile: 'bg-rose-50 text-rose-600' }
	},
	{
		name: 'QR・パスワード生成',
		icon: 'mdi:qrcode',
		color: { text: 'text-fuchsia-600', tile: 'bg-fuchsia-50 text-fuchsia-600' }
	},
	{
		name: '開発・デバッグ',
		icon: 'mdi:wrench',
		color: { text: 'text-slate-600', tile: 'bg-slate-50 text-slate-600' }
	},
	{
		name: 'ネットワーク',
		icon: 'mdi:network',
		color: { text: 'text-cyan-600', tile: 'bg-cyan-50 text-cyan-600' }
	},
] as const;

export type CategoryName = (typeof categories)[number]['name'];

export interface Tool {
	nameJa: string;
	name: string;
	description: string;
	icon: string;
	category: CategoryName;
}

export type ToolGroup = (typeof categories)[number] & { tools: Tool[] };

/** categories の順にツールをまとめる（ツールのないカテゴリは除く） */
export function groupByCategory(toolList: Tool[]): ToolGroup[] {
	return categories
		.map((c) => ({ ...c, tools: toolList.filter((t) => t.category === c.name) }))
		.filter((g) => g.tools.length > 0);
}

export const tools: Tool[] = [
	// ============================================================
	// 1. Markdown・表の変換
	// ============================================================
	{
		nameJa: 'HTML → Markdown',
		name: 'html-to-markdown',
		description: 'HTMLをMarkdown形式に変換します',
		icon: 'mdi:sync',
		category: 'Markdown・表の変換'
	},
	{
		nameJa: 'リッチテキスト → Markdown',
		name: 'richtext-to-markdown',
		description: 'リッチテキストをMarkdown形式に変換します',
		icon: 'mdi:file-document',
		category: 'Markdown・表の変換'
	},
	{
		nameJa: 'Markdown → Notion',
		name: 'markdown-to-notion',
		description: 'MarkdownをNotion形式に変換します',
		icon: 'mdi:swap-horizontal',
		category: 'Markdown・表の変換'
	},
	{
		nameJa: 'CSV/Excel → LaTeX表',
		name: 'csv-to-latex',
		description: 'CSV/ExcelデータをLaTeX表形式に変換します',
		icon: 'mdi:table-arrow-right',
		category: 'Markdown・表の変換'
	},
	{
		nameJa: '表の転置',
		name: 'clipboard-table-transpose',
		description: 'クリップボードの表（Excel等）の行と列を入れ替えてコピーします',
		icon: 'mdi:table-pivot',
		category: 'Markdown・表の変換'
	},

	// ============================================================
	// 2. テキスト編集・比較
	// ============================================================
	{
		nameJa: '文字数カウンタ',
		name: 'character-counter',
		description: 'テキストの文字数をリアルタイムでカウントします',
		icon: 'mdi:numeric',
		category: 'テキスト編集・比較'
	},
	{
		nameJa: '記号検索',
		name: 'symbol-search',
		description: '日本語名で記号を検索してコピーできます（イコール、矢印など）',
		icon: 'mdi:symbol',
		category: 'テキスト編集・比較'
	},
	{
		nameJa: '正規表現テスター',
		name: 'regex-tester',
		description: 'JavaScript正規表現で一致箇所・グループを確認',
		icon: 'mdi:regex',
		category: 'テキスト編集・比較'
	},
	{
		nameJa: 'Diffチェッカー',
		name: 'diff-checker',
		description: 'テキストの差分を視覚的に表示・比較します',
		icon: 'mdi:file-compare',
		category: 'テキスト編集・比較'
	},
	{
		nameJa: 'コード整形',
		name: 'code-formatter',
		description: 'プログラミングコードの不要な空白を削除します',
		icon: 'mdi:code-braces',
		category: 'テキスト編集・比較'
	},

	// ============================================================
	// 3. エンコード・暗号
	// ============================================================
	{
		nameJa: 'HTML/URL エンコーダ',
		name: 'html-url-encoder',
		description: 'HTML特殊文字やURLの文字列をエンコード・デコードします',
		icon: 'mdi:code-tags',
		category: 'エンコード・暗号'
	},
	{
		nameJa: 'エンコード文字列デコーダ',
		name: 'string-decoder',
		description: '19種類のエンコード形式に対応し、入力に合う形式を自動推定します',
		icon: 'mdi:file-code-outline',
		category: 'エンコード・暗号'
	},
	{
		nameJa: 'Base64⇄画像変換',
		name: 'base64-converter',
		description: '画像ファイルやクリップボードの画像とBase64文字列を相互に変換します',
		icon: 'mdi:swap-vertical',
		category: 'エンコード・暗号'
	},
	{
		nameJa: 'JWTデコーダ',
		name: 'jwt-decoder',
		description: 'JWTのHeader/Payloadをデコードして表示します（署名検証はしません）',
		icon: 'mdi:key-chain',
		category: 'エンコード・暗号'
	},
	{
		nameJa: 'ハッシュ値計算',
		name: 'hash-calculator',
		description: 'ファイルやテキストのハッシュ値を計算（MD5/SHA-1/SHA-256/SHA-384/SHA-512）',
		icon: 'mdi:fingerprint',
		category: 'エンコード・暗号'
	},
	{
		nameJa: '暗号解読',
		name: 'ctf-cipher',
		description: 'Caesar、XOR、Base64などの簡易暗号を自動解読します',
		icon: 'mdi:shield-key',
		category: 'エンコード・暗号'
	},

	// ============================================================
	// 4. 画像・動画・音声
	// ============================================================
	{
		nameJa: '画像形式変換',
		name: 'image-converter',
		description: '画像をPNG/JPEG/WebPに変換',
		icon: 'mdi:image-sync',
		category: '画像・動画・音声'
	},
	{
		nameJa: '画像サイズ変更',
		name: 'image-resize',
		description: '縦横比を固定して、または幅と高さを自由に指定して画像の大きさを変更します',
		icon: 'mdi:resize',
		category: '画像・動画・音声'
	},
	{
		nameJa: 'メディア圧縮（画像・動画・音声）',
		name: 'media-compress',
		description: '画像・動画・音声のファイルサイズを圧縮レベルを選んで削減します',
		icon: 'mdi:package-down',
		category: '画像・動画・音声'
	},
	{
		nameJa: '音声・動画編集（カット・結合・ノイズ軽減）',
		name: 'media-editor',
		description: 'タイムラインで音声・動画をカット・結合し、素材ごとにノイズを軽減して書き出します',
		icon: 'mdi:movie-edit',
		category: '画像・動画・音声'
	},
	{
		nameJa: '動画→音声変換',
		name: 'video-to-audio',
		description: '動画ファイルから音声を抽出してMP3/WAV/AAC等に変換します',
		icon: 'mdi:waveform',
		category: '画像・動画・音声'
	},
	{
		nameJa: '動画逆再生',
		name: 'video-reverse',
		description: '時間軸を反転し、最後から先へ再生できるMP4に変換します',
		icon: 'mdi:backup-restore',
		category: '画像・動画・音声'
	},
	{
		nameJa: '画像メタデータ表示・削除',
		name: 'image-metadata',
		description: 'EXIF・C2PAメタデータを表示し、AI生成メタデータを検出・削除します',
		icon: 'mdi:image-search',
		category: '画像・動画・音声'
	},

	// ============================================================
	// 5. PDF
	// ============================================================
	{
		nameJa: 'PDF編集（結合・分割・ページ操作）',
		name: 'pdf-edit',
		description: '複数PDFの結合・分割、ページの並び替え・削除をまとめて行えます',
		icon: 'mdi:file-document-edit-outline',
		category: 'PDF'
	},
	{
		nameJa: 'PDF圧縮',
		name: 'pdf-compress',
		description: 'PDFのファイルサイズを軽量化します',
		icon: 'mdi:package-variant',
		category: 'PDF'
	},
	{
		nameJa: 'PDFメタデータ・セキュリティ情報',
		name: 'pdf-metadata',
		description: 'PDFのメタデータ、JavaScript、セキュリティ設定を表示します',
		icon: 'mdi:file-pdf-box',
		category: 'PDF'
	},

	// ============================================================
	// 6. QR・パスワード生成
	// ============================================================
	{
		nameJa: 'QRコードジェネレーター',
		name: 'qrcode-generator',
		description: 'テキストからQRコードを生成します',
		icon: 'mdi:qrcode',
		category: 'QR・パスワード生成'
	},
	{
		nameJa: 'X プロフィール QR',
		name: 'x-qrcode-generator',
		description: 'X（旧Twitter）プロフィール用のQRコードを生成します',
		icon: 'mdi:twitter',
		category: 'QR・パスワード生成'
	},
	{
		nameJa: 'パスワード生成',
		name: 'password-generator',
		description: '安全なランダムパスワードを生成します',
		icon: 'mdi:lock-reset',
		category: 'QR・パスワード生成'
	},

	// ============================================================
	// 7. 開発・デバッグ
	// ============================================================
	{
		nameJa: '構造化データビューアー',
		name: 'json-formatter',
		description: 'JSON・Pythonオブジェクトを解析して見やすいツリー形式で表示します',
		icon: 'mdi:file-tree',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'curlコマンドビルダー',
		name: 'curl-builder',
		description: 'HTTPリクエスト用のcurlコマンドを視覚的に構築します',
		icon: 'mdi:console-network',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'クリップボードインスペクタ',
		name: 'clipboard-inspector',
		description: 'クリップボードの中身を詳細に表示・検証します',
		icon: 'mdi:clipboard-text',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'Pythonコード解析',
		name: 'python-analyzer',
		description: 'PythonコードのAST・Bytecode・実行トレースを確認',
		icon: 'mdi:language-python',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'Hexダンプ',
		name: 'hex-dump',
		description: 'バイナリファイルを16進数ダンプ形式で表示',
		icon: 'mdi:file-code',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'Unixtime変換',
		name: 'unixtime-converter',
		description: 'UnixtimeとUTC/JSTなど各タイムゾーンの日時を相互変換します',
		icon: 'mdi:clock-time-eight-outline',
		category: '開発・デバッグ'
	},
	{
		nameJa: 'ULIDタイムスタンプ抽出',
		name: 'ulid-timestamp',
		description: 'ULIDに埋め込まれたタイムスタンプをUTC/JSTで表示します',
		icon: 'mdi:identifier',
		category: '開発・デバッグ'
	},

	// ============================================================
	// 8. ネットワーク
	// ============================================================
	{
		nameJa: '接続元情報表示',
		name: 'connection-info',
		description: 'IPアドレスやブラウザなどの接続元情報を詳細表示します',
		icon: 'mdi:ip-network',
		category: 'ネットワーク'
	},
	{
		nameJa: 'Whois・ドメイン情報',
		name: 'whois-lookup',
		description: 'ドメインのDNSレコードとIPアドレスの地理・ネットワーク情報を調査します',
		icon: 'mdi:dns',
		category: 'ネットワーク'
	},
	{
		nameJa: 'Pcap解析',
		name: 'pcap-analyzer',
		description: 'Pcapファイルを解析してパケット統計・プロトコル分布を表示します',
		icon: 'mdi:network-outline',
		category: 'ネットワーク'
	}
];
