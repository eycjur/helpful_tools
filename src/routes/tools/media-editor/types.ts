import type { AudioSetting, ProbeInfo, VideoSetting } from './media-edit';

/** 読み込んだ素材。音の処理・映像の向きは素材ごとに持ち、書き出し時にその素材の区間すべてにかける */
export type Material = {
	id: number;
	file: File;
	/** ブラウザでのプレビュー用の Object URL */
	url: string;
	/** 長さなどを読み取るまでは null */
	probe: ProbeInfo | null;
	error: string;
	/** 音量のグラフ。作成中・音声なしは null */
	levels: Float32Array | null;
	audio: AudioSetting;
	video: VideoSetting;
	/** 音の処理をした音声（試聴とシーケンスのプレビューに使う）。設定を変えたら作り直す */
	preview: { url: string; audio: AudioSetting; levels: Float32Array | null } | null;
	previewing: boolean;
	previewError: string;
	/** 無音を除いた区間を探している間 true */
	detecting: boolean;
};

/** ドラッグで運ぶデータの種類（素材をシーケンスへ落とす） */
export const MATERIAL_DRAG_TYPE = 'application/x-media-editor-material';

/** 処理後の音の中身が同じになる設定か（倍率は再生時にかけるので比べない） */
export function sameAudio(a: AudioSetting, b: AudioSetting): boolean {
	return (
		a.noise.method === b.noise.method &&
		a.noise.strength === b.noise.strength &&
		a.highpass === b.highpass &&
		a.gate === b.gate
	);
}

/** 音の中身を変える処理をする（処理後の音を作る必要がある）か。倍率だけなら作らない */
export function needsProcessing(audio: AudioSetting): boolean {
	return audio.noise.method !== 'none' || audio.highpass || audio.gate;
}

/** 処理後の音が、いまの設定で作ったものか */
function isCurrent(
	material: Material
): material is Material & { preview: NonNullable<Material['preview']> } {
	const { preview } = material;
	return (
		needsProcessing(material.audio) && preview !== null && sameAudio(preview.audio, material.audio)
	);
}

/** いまの設定で処理した音声があればその URL。処理なし・作成中・設定が古いなら null */
export function processedAudioUrl(material: Material): string | null {
	return isCurrent(material) ? material.preview.url : null;
}

/** 音量のグラフに使う値。いまの設定で処理した音があればその音量、なければ元の音量（倍率は描くときにずらす） */
export function displayLevels(material: Material): Float32Array | null {
	return isCurrent(material) && material.preview.levels ? material.preview.levels : material.levels;
}

/**
 * プレビューで映像の向きを直す CSS の transform。直さないなら空。
 * CSS は右の変換から順にかかるため、書き出し（回転してから反転）と同じ順になるよう反転を左に書く。
 * 90°・270° は縦横が入れ替わって枠からはみ出すため、枠に収まるよう縮める（width・height は回転前の大きさ）
 */
export function orientStyle(
	{ rotate, flip }: VideoSetting,
	width: number | null,
	height: number | null
): string {
	const parts: string[] = [];
	if (flip) parts.push('scaleX(-1)');
	if (rotate) parts.push(`rotate(${rotate}deg)`);
	if ((rotate === 90 || rotate === 270) && width && height)
		parts.push(`scale(${(Math.min(width, height) / Math.max(width, height)).toFixed(4)})`);
	return parts.join(' ');
}

const MATERIAL_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

/** 素材ごとの色。素材カードとシーケンスの区間で同じ色にして、どの素材の区間か分かるようにする */
export function materialColor(materialId: number): string {
	return MATERIAL_COLORS[materialId % MATERIAL_COLORS.length];
}
