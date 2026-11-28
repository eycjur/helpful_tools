import { isVideoFile } from '../_shared/video-file';
import { isAudioFile } from '../_shared/audio-file';

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.bmp', '.avif'];

export const imageFileAccept = ['image/*', ...IMAGE_EXTENSIONS].join(',');

/** SVG は createImageBitmap で読めないため対象外。種類が空のときは拡張子で判定する */
function isImageFile(file: Pick<File, 'name' | 'type'>): boolean {
	if (file.type === 'image/svg+xml') return false;
	if (file.type.startsWith('image/')) return true;
	if (file.type !== '' && file.type !== 'application/octet-stream') return false;
	const name = file.name.toLowerCase();
	return IMAGE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

export type MediaKind = 'image' | 'video' | 'audio';

export function mediaKind(file: Pick<File, 'name' | 'type'>): MediaKind | null {
	if (isImageFile(file)) return 'image';
	if (isVideoFile(file)) return 'video';
	if (isAudioFile(file)) return 'audio';
	return null;
}

/**
 * 処理するファイルを選ぶ。最初に見つかった対応ファイルの種類に合わせ、
 * 画像はその種類をすべて、動画・音声は1つ目だけを対象にする（skipped は対象外にした件数）
 */
export function pickFiles(
	files: File[]
): { kind: MediaKind; files: File[]; skipped: number } | null {
	const kind = files.map(mediaKind).find((k) => k !== null);
	if (!kind) return null;
	const same = files.filter((f) => mediaKind(f) === kind);
	const picked = kind === 'image' ? same : same.slice(0, 1);
	return { kind, files: picked, skipped: files.length - picked.length };
}
