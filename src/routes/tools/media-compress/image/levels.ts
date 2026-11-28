/**
 * 画像圧縮のレベル（弱・中・強・最大）の定義。カスタムでは選んでいたレベルの設定を初期値として項目ごとに変更できる
 */

/** original は入力と同じ形式（PNG/JPEG/WebP 以外は PNG）で出力する */
export type OutputFormat = 'original' | 'jpeg' | 'webp' | 'avif';

export type ImageCompressSettings = {
	/** 長辺の上限（px）。null なら縮小しない */
	maxLongEdge: number | null;
	/** JPEG/WebP の品質（0〜1）。PNG には効かない */
	quality: number;
	format: OutputFormat;
};

export type LevelKey = 'low' | 'medium' | 'high' | 'max';

type Level = { label: string; note: string; settings: ImageCompressSettings };

export const LEVELS: Record<LevelKey, Level> = {
	low: {
		label: '弱',
		note: '長辺2560px・品質0.85。画質を優先',
		settings: { maxLongEdge: 2560, quality: 0.85, format: 'original' }
	},
	medium: {
		label: '中（推奨）',
		note: '長辺1920px・品質0.75。画面で見る・共有する用途向け',
		settings: { maxLongEdge: 1920, quality: 0.75, format: 'original' }
	},
	high: {
		label: '強',
		note: '長辺1280px・品質0.6。メール添付・Web掲載向け',
		settings: { maxLongEdge: 1280, quality: 0.6, format: 'original' }
	},
	max: {
		label: '最大',
		note: '長辺1024px・品質0.45。とにかく小さくしたい場合。粗さが目立つことがあります',
		settings: { maxLongEdge: 1024, quality: 0.45, format: 'original' }
	}
};

export const LEVEL_KEYS = Object.keys(LEVELS) as LevelKey[];

/** レベルの設定を、カスタムで編集できる独立したコピーにする */
export function customFrom(level: LevelKey): ImageCompressSettings {
	return { ...LEVELS[level].settings };
}

/** 選択中のレベル（またはカスタム）から、圧縮処理に渡す設定を組み立てる */
export function resolveSettings(
	level: LevelKey | 'custom',
	custom: ImageCompressSettings
): ImageCompressSettings {
	if (level !== 'custom') return LEVELS[level].settings;
	// <select> の値は文字列になりうるため数値に揃える
	return {
		...custom,
		quality: Number(custom.quality),
		maxLongEdge: custom.maxLongEdge === null ? null : Number(custom.maxLongEdge)
	};
}
