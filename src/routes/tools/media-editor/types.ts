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
	/** ノイズ軽減の試聴用の音声。設定を変えたら作り直す */
	preview: { url: string; noise: NoiseSetting } | null;
	previewing: boolean;
	previewError: string;
};

/** ドラッグで運ぶデータの種類（素材をシーケンスへ落とす） */
export const MATERIAL_DRAG_TYPE = 'application/x-media-editor-material';
