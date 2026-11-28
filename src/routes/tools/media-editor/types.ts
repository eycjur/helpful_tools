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
	/** ノイズ軽減した音声（試聴とシーケンスのプレビューに使う）。設定を変えたら作り直す */
	preview: { url: string; noise: NoiseSetting; levels: Float32Array | null } | null;
	previewing: boolean;
	previewError: string;
};

/** ドラッグで運ぶデータの種類（素材をシーケンスへ落とす） */
export const MATERIAL_DRAG_TYPE = 'application/x-media-editor-material';

export function sameNoise(a: NoiseSetting, b: NoiseSetting): boolean {
	return a.method === b.method && a.strength === b.strength;
}

/** いまの設定でノイズ軽減した音声があればその URL。なし・作成中・設定が古いなら null */
export function processedAudioUrl(material: Material): string | null {
	const { noise, preview } = material;
	return noise.method !== 'none' && preview && sameNoise(preview.noise, noise) ? preview.url : null;
}

/** 音量のグラフに使う値。いまの設定でノイズ軽減した音があればその音量、なければ元の音量 */
export function displayLevels(material: Material): Float32Array | null {
	const { noise, preview } = material;
	if (noise.method !== 'none' && preview?.levels && sameNoise(preview.noise, noise))
		return preview.levels;
	return material.levels;
}

const MATERIAL_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

/** 素材ごとの色。素材カードとシーケンスの区間で同じ色にして、どの素材の区間か分かるようにする */
export function materialColor(materialId: number): string {
	return MATERIAL_COLORS[materialId % MATERIAL_COLORS.length];
}
