import { describe, expect, it } from 'vitest';
import { mediaKind, pickFiles } from './media-kind';

const file = (name: string, type: string) => new File(['x'], name, { type });

describe('mediaKind', () => {
	it('画像・動画・音声を判定し、それ以外はnull', () => {
		expect(mediaKind(file('a.png', 'image/png'))).toBe('image');
		expect(mediaKind(file('a.mov', ''))).toBe('video');
		expect(mediaKind(file('a.m4a', 'audio/mp4'))).toBe('audio');
		expect(mediaKind(file('a.avif', ''))).toBe('image');
		expect(mediaKind(file('a.svg', 'image/svg+xml'))).toBeNull();
		expect(mediaKind(file('a.m4v', ''))).toBe('video');
		expect(mediaKind(file('a.pdf', 'application/pdf'))).toBeNull();
	});
});

describe('pickFiles', () => {
	it('最初の対応ファイルの種類に合わせ、画像はすべて、動画・音声は1つ目だけにする', () => {
		const pdf = file('a.pdf', 'application/pdf');
		const png = file('a.png', 'image/png');
		const jpg = file('b.jpg', 'image/jpeg');
		const mp3 = file('c.mp3', 'audio/mpeg');
		const wav = file('d.wav', 'audio/wav');
		expect(pickFiles([pdf, png, mp3, jpg])).toEqual({
			kind: 'image',
			files: [png, jpg],
			skipped: 2
		});
		expect(pickFiles([mp3, png, wav])).toEqual({ kind: 'audio', files: [mp3], skipped: 2 });
		expect(pickFiles([pdf])).toBeNull();
	});
});
