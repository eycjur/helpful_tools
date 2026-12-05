/**
 * 縦横に倍率をかけた大きさ（拡大はしない）。
 * 縮小する場合は、H.264 で録画に失敗するブラウザがあるため縦横とも偶数に丸める
 */
export function scaleSize(
	width: number,
	height: number,
	scale: number
): { width: number; height: number } {
	if (scale >= 1) return { width, height };
	const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
	return { width: even(width * scale), height: even(height * scale) };
}
