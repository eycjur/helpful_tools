/**
 * 動画圧縮のレベル（弱・中・強・最大）の定義。カスタムでは選んでいたレベルの設定を初期値として項目ごとに変更できる。
 * MediaRecorder は品質を直接指定できないため、レベルは解像度とビットレートの組み合わせで表す
 */

export type VideoCompressSettings = {
	/** 元の縦横に掛ける倍率（1 なら縮小しない） */
	scale: number;
	videoBitsPerSecond: number;
	audioBitsPerSecond: number;
};

export type LevelKey = 'low' | 'medium' | 'high' | 'max';

type Level = { label: string; note: string; settings: VideoCompressSettings };

export const LEVELS: Record<LevelKey, Level> = {
	low: {
		label: '弱',
		note: '元の大きさのまま・映像4 Mbps・音声128 kbps。画質を優先',
		settings: { scale: 1, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 128_000 }
	},
	medium: {
		label: '中（推奨）',
		note: '縦横を元の50%・映像2 Mbps・音声128 kbps。画面で見る・共有する用途向け',
		settings: { scale: 0.5, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 128_000 }
	},
	high: {
		label: '強',
		note: '縦横を元の33%・映像1 Mbps・音声96 kbps。メール添付・チャット送信向け',
		settings: { scale: 0.33, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 96_000 }
	},
	max: {
		label: '最大',
		note: '縦横を元の20%・映像500 kbps・音声64 kbps。とにかく小さくしたい場合。動きの多い場面は粗くなります',
		settings: { scale: 0.2, videoBitsPerSecond: 500_000, audioBitsPerSecond: 64_000 }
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
		scale: Number(custom.scale),
		videoBitsPerSecond: Number(custom.videoBitsPerSecond),
		audioBitsPerSecond: Number(custom.audioBitsPerSecond)
	};
}
