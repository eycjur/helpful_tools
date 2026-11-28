/**
 * 音声圧縮のレベル（弱・中・強・最大）の定義。カスタムでは選んでいたレベルの設定を初期値として項目ごとに変更できる
 */

export type AudioFormat = 'mp3' | 'aac' | 'opus';

export type AudioCompressSettings = {
	format: AudioFormat;
	bitrateKbps: number;
	mono: boolean;
	/** null なら元のサンプルレートのまま */
	sampleRate: number | null;
};

export type LevelKey = 'low' | 'medium' | 'high' | 'max';

type Level = { label: string; note: string; settings: AudioCompressSettings };

export const LEVELS: Record<LevelKey, Level> = {
	low: {
		label: '弱',
		note: 'MP3・192 kbps。音楽を高音質で残したい場合',
		settings: { format: 'mp3', bitrateKbps: 192, mono: false, sampleRate: null }
	},
	medium: {
		label: '中（推奨）',
		note: 'MP3・128 kbps。音楽・音声とも一般的な用途向け',
		settings: { format: 'mp3', bitrateKbps: 128, mono: false, sampleRate: null }
	},
	high: {
		label: '強',
		note: 'MP3・96 kbps。会議の録音・ポッドキャスト向け',
		settings: { format: 'mp3', bitrateKbps: 96, mono: false, sampleRate: null }
	},
	max: {
		label: '最大',
		note: 'MP3・64 kbps・モノラル・44.1 kHz。話し声の録音をとにかく小さくしたい場合',
		settings: { format: 'mp3', bitrateKbps: 64, mono: true, sampleRate: 44100 }
	}
};

export const LEVEL_KEYS = Object.keys(LEVELS) as LevelKey[];

/** カスタムで選べる値（FFmpeg の引数に使うため、この中の値だけを受け付ける） */
export const BITRATES = [320, 256, 192, 160, 128, 96, 64, 48, 32];
export const SAMPLE_RATES = [48000, 44100, 32000];

/** レベルの設定を、カスタムで編集できる独立したコピーにする */
export function customFrom(level: LevelKey): AudioCompressSettings {
	return { ...LEVELS[level].settings };
}

/** 選択中のレベル（またはカスタム）から、圧縮処理に渡す設定を組み立てる */
export function resolveSettings(
	level: LevelKey | 'custom',
	custom: AudioCompressSettings
): AudioCompressSettings {
	if (level !== 'custom') return LEVELS[level].settings;
	// <select> の値は文字列になりうるため数値に揃える
	return {
		...custom,
		bitrateKbps: Number(custom.bitrateKbps),
		sampleRate: custom.sampleRate === null ? null : Number(custom.sampleRate)
	};
}
