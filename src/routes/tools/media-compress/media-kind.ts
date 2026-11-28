import { isVideoFile } from '../_shared/video-file';
import { isAudioFile } from './audio/audio-compress';

export type MediaKind = 'image' | 'video' | 'audio';

export function mediaKind(file: Pick<File, 'name' | 'type'>): MediaKind | null {
	if (file.type.startsWith('image/')) return 'image';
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
