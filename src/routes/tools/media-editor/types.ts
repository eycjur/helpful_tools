import type { NoiseSetting, ProbeInfo } from './media-edit';

/** 読み込んだ素材。ノイズ軽減の設定は素材ごとに持ち、書き出し時にその素材の区間すべてにかける */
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
	noise: NoiseSetting;
	/** 音量の倍率（GAINS のいずれか） */
	gain: number;
	/** ノイズ軽減・音量の変更をした音声（試聴とシーケンスのプレビューに使う）。設定を変えたら作り直す */
	preview: {
		url: string;
		noise: NoiseSetting;
		gain: number;
		levels: Float32Array | null;
	} | null;
	previewing: boolean;
	previewError: string;
};

/** ドラッグで運ぶデータの種類（素材をシーケンスへ落とす） */
export const MATERIAL_DRAG_TYPE = 'application/x-media-editor-material';

export function sameNoise(a: NoiseSetting, b: NoiseSetting): boolean {
	return a.method === b.method && a.strength === b.strength;
}

/** ノイズ軽減か音量の変更をする（処理後の音を作る必要がある）か */
export function needsProcessing(setting: { noise: NoiseSetting; gain: number }): boolean {
	return setting.noise.method !== 'none' || setting.gain !== 1;
}

/** 処理後の音が、いまの設定で作ったものか */
function isCurrent(
	material: Material
): material is Material & { preview: NonNullable<Material['preview']> } {
	const { preview } = material;
	return (
		needsProcessing(material) &&
		preview !== null &&
		sameNoise(preview.noise, material.noise) &&
		preview.gain === material.gain
	);
}

/** いまの設定で処理した音声があればその URL。処理なし・作成中・設定が古いなら null */
export function processedAudioUrl(material: Material): string | null {
	return isCurrent(material) ? material.preview.url : null;
}

/** 音量のグラフに使う値。いまの設定で処理した音があればその音量、なければ元の音量 */
export function displayLevels(material: Material): Float32Array | null {
	return isCurrent(material) && material.preview.levels ? material.preview.levels : material.levels;
}

const MATERIAL_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

/** 素材ごとの色。素材カードとシーケンスの区間で同じ色にして、どの素材の区間か分かるようにする */
export function materialColor(materialId: number): string {
	return MATERIAL_COLORS[materialId % MATERIAL_COLORS.length];
}
