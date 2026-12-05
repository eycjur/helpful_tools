/**
 * 画像のサイズ変更。Canvas で描き直すため、EXIF などのメタデータは残らない
 */

export type Size = { width: number; height: number };
export type OutputFormat = 'original' | 'png' | 'jpeg' | 'webp';

/** 1辺の上限（Safari の Canvas の上限に合わせる） */
export const MAX_SIDE = 16384;
/** 面積の上限（Chrome の Canvas の上限） */
export const MAX_PIXELS = 268_435_456;

const ENCODABLE = ['image/png', 'image/jpeg', 'image/webp'];

const EXTENSIONS: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp'
};

/** 元の縦横比を保ったときの、幅に対する高さ */
export function heightFor(width: number, original: Size): number {
	return Math.max(1, Math.round((width * original.height) / original.width));
}

/** 元の縦横比を保ったときの、高さに対する幅 */
export function widthFor(height: number, original: Size): number {
	return Math.max(1, Math.round((height * original.width) / original.height));
}

/** 元の大きさを percent % にした大きさ */
export function scaleSize(original: Size, percent: number): Size {
	return {
		width: Math.max(1, Math.round((original.width * percent) / 100)),
		height: Math.max(1, Math.round((original.height * percent) / 100))
	};
}

/** 入力された幅・高さを書き出せないときの理由（書き出せるなら null） */
export function sizeError(width: number | null, height: number | null): string | null {
	if (width === null || height === null) return '幅と高さを入力してください';
	if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
		return '幅と高さは1以上の整数で入力してください';
	if (width > MAX_SIDE || height > MAX_SIDE)
		return `幅と高さは${MAX_SIDE.toLocaleString()}px以下にしてください`;
	if (width * height > MAX_PIXELS) return '画像が大きすぎます。幅か高さを小さくしてください';
	return null;
}

/** 出力するMIMEタイプ。original で Canvas が書き出せない形式（GIF・BMP等）は、透過を保てる PNG にする */
export function outputMime(inputType: string, format: OutputFormat): string {
	if (format === 'png') return 'image/png';
	if (format === 'jpeg') return 'image/jpeg';
	if (format === 'webp') return 'image/webp';
	return ENCODABLE.includes(inputType) ? inputType : 'image/png';
}

/** 「_幅x高さ」を付け、拡張子を出力形式に合わせたファイル名 */
export function outputName(name: string, mime: string, size: Size): string {
	const base = name.replace(/\.[^.]+$/, '') || 'image';
	return `${base}_${size.width}x${size.height}.${EXTENSIONS[mime] ?? 'png'}`;
}

/** 画像を指定の大きさに描き直して書き出す */
export async function resizeImage(
	image: ImageBitmap,
	size: Size,
	mime: string,
	quality: number
): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	try {
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvasの初期化に失敗しました。大きさを小さくしてください');
		// JPEG は透過を持てないため、白で合成する
		if (mime === 'image/jpeg') {
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(0, 0, size.width, size.height);
		}
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(image, 0, 0, size.width, size.height);
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
		if (!blob) throw new Error('書き出しに失敗しました。大きさを小さくしてください');
		// 非対応の形式を指定すると PNG で返るブラウザがある
		if (blob.type !== mime)
			throw new Error(`お使いのブラウザでは${EXTENSIONS[mime].toUpperCase()}で保存できません`);
		return blob;
	} finally {
		// 画素バッファをすぐ解放する
		canvas.width = 0;
		canvas.height = 0;
	}
}
