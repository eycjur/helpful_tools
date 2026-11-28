/**
 * 画像1枚の縮小・再エンコード。Canvas で描き直すため、EXIF などのメタデータは残らない
 */
import type { ImageCompressSettings, OutputFormat } from './levels';

const ENCODABLE = ['image/jpeg', 'image/png', 'image/webp'];

const EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/avif': 'avif'
};

/** 出力するMIMEタイプ。original で Canvas が書き出せない形式（GIF・BMP等）は、透過を保てる PNG にする */
export function outputMime(inputType: string, format: OutputFormat): string {
	if (format === 'jpeg') return 'image/jpeg';
	if (format === 'webp') return 'image/webp';
	if (format === 'avif') return 'image/avif';
	return ENCODABLE.includes(inputType) ? inputType : 'image/png';
}

let avifEncodable: Promise<boolean> | undefined;

/** ブラウザの Canvas が AVIF で書き出せるか（書き出せないと PNG で返る） */
export function canEncodeAvif(): Promise<boolean> {
	avifEncodable ??= new Promise<boolean>((resolve) => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 1;
		canvas.toBlob((blob) => resolve(blob?.type === 'image/avif'), 'image/avif');
	});
	return avifEncodable;
}

/** 縦横比を保ち、長辺が上限以下になる大きさ（拡大はしない） */
export function fitLongEdge(
	width: number,
	height: number,
	maxLongEdge: number | null
): { width: number; height: number } {
	if (maxLongEdge === null) return { width, height };
	const scale = Math.min(1, maxLongEdge / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale))
	};
}

/** 「_compressed」を付け、拡張子を出力形式に合わせたファイル名 */
export function outputName(name: string, mime: string): string {
	const base = name.replace(/\.[^.]+$/, '') || 'image';
	return `${base}_compressed.${EXTENSIONS[mime] ?? 'png'}`;
}

/** ZIP内で名前が重複しないよう、2つ目以降に「 (2)」のような番号を付ける */
export function uniqueNames(names: string[]): string[] {
	const used = new Set<string>();
	return names.map((name) => {
		let candidate = name;
		const dot = name.lastIndexOf('.');
		const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
		for (let i = 2; used.has(candidate); i++) candidate = `${base} (${i})${ext}`;
		used.add(candidate);
		return candidate;
	});
}

export type CompressedImage = {
	name: string;
	blob: Blob;
	original: { width: number; height: number };
	output: { width: number; height: number };
	/** 圧縮しても小さくならなかったため、元のファイルを返した */
	keptOriginal: boolean;
};

export async function compressImage(
	file: File,
	settings: ImageCompressSettings
): Promise<CompressedImage> {
	let bitmap: ImageBitmap;
	try {
		// 既定の imageOrientation: 'from-image' で EXIF の向きを反映して描く（メタデータは消えるため）
		bitmap = await createImageBitmap(file);
	} catch {
		throw new Error('画像を読み込めませんでした');
	}
	try {
		const original = { width: bitmap.width, height: bitmap.height };
		const output = fitLongEdge(original.width, original.height, settings.maxLongEdge);
		const mime = outputMime(file.type, settings.format);
		const canvas = document.createElement('canvas');
		canvas.width = output.width;
		canvas.height = output.height;
		try {
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('Canvasの初期化に失敗しました');
			// JPEG は透過を持てないため、白で合成する
			if (mime === 'image/jpeg') {
				ctx.fillStyle = '#ffffff';
				ctx.fillRect(0, 0, output.width, output.height);
			}
			ctx.drawImage(bitmap, 0, 0, output.width, output.height);
			const blob = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob(resolve, mime, settings.quality)
			);
			if (!blob) throw new Error('エンコードに失敗しました');
			// 非対応の形式を指定すると PNG で返るブラウザがある
			if (blob.type !== mime)
				throw new Error(`お使いのブラウザでは${EXTENSIONS[mime].toUpperCase()}で保存できません`);
			if (blob.size >= file.size)
				return { name: file.name, blob: file, original, output: original, keptOriginal: true };
			return { name: outputName(file.name, mime), blob, original, output, keptOriginal: false };
		} finally {
			// 画素バッファをすぐ解放する
			canvas.width = 0;
			canvas.height = 0;
		}
	} finally {
		bitmap.close();
	}
}
