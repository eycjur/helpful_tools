/**
 * 動画圧縮のレベル（弱・中・強・最大）の定義。カスタムでは選んでいたレベルの設定を初期値として項目ごとに変更できる。
 * MediaRecorder は品質を直接指定できないため、レベルは解像度とビットレートの組み合わせで表す
 */

export type VideoCompressSettings = {
	/** 短辺の上限（px、720 なら 720p）。null なら縮小しない */
	maxShortEdge: number | null;
	videoBitsPerSecond: number;
	audioBitsPerSecond: number;
};

export type LevelKey = 'low' | 'medium' | 'high' | 'max';

type Level = { label: string; note: string; settings: VideoCompressSettings };

export const LEVELS: Record<LevelKey, Level> = {
	low: {
		label: '弱',
		note: '1080p・映像4 Mbps・音声128 kbps。画質を優先',
		settings: { maxShortEdge: 1080, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 128_000 }
	},
	medium: {
		label: '中（推奨）',
		note: '720p・映像2 Mbps・音声128 kbps。画面で見る・共有する用途向け',
		settings: { maxShortEdge: 720, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 128_000 }
	},
	high: {
		label: '強',
		note: '480p・映像1 Mbps・音声96 kbps。メール添付・チャット送信向け',
		settings: { maxShortEdge: 480, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 96_000 }
	},
	max: {
		label: '最大',
		note: '360p・映像500 kbps・音声64 kbps。とにかく小さくしたい場合。動きの多い場面は粗くなります',
		settings: { maxShortEdge: 360, videoBitsPerSecond: 500_000, audioBitsPerSecond: 64_000 }
	}
};

export const LEVEL_KEYS = Object.keys(LEVELS) as LevelKey[];

/** レベルの設定を、カスタムで編集できる独立したコピーにする */
export function customFrom(level: LevelKey): VideoCompressSettings {
	return { ...LEVELS[level].settings };
}

/** 選択中のレベル（またはカスタム）から、圧縮処理に渡す設定を組み立てる */
export function resolveSettings(
	level: LevelKey | 'custom',
	custom: VideoCompressSettings
): VideoCompressSettings {
	if (level !== 'custom') return LEVELS[level].settings;
	// <select> の値は文字列になりうるため数値に揃える
	return {
		maxShortEdge: custom.maxShortEdge === null ? null : Number(custom.maxShortEdge),
		videoBitsPerSecond: Number(custom.videoBitsPerSecond),
		audioBitsPerSecond: Number(custom.audioBitsPerSecond)
	};
}
