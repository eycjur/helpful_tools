/**
 * 縦横比を保ち、短辺が上限以下になる大きさ（拡大はしない）。縦長の動画でも 720p は短辺 720px を指す。
 * 縮小する場合は、H.264 で録画に失敗するブラウザがあるため縦横とも偶数に丸める
 */
export function fitShortEdge(
	width: number,
	height: number,
	maxShortEdge: number | null
): { width: number; height: number } {
	if (maxShortEdge === null) return { width, height };
	const scale = maxShortEdge / Math.min(width, height);
	if (scale >= 1) return { width, height };
	const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
	return { width: even(width * scale), height: even(height * scale) };
}
