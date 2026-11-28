import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO } from './media-edit';
import SequencePlayer from './SequencePlayer.svelte';
import { makeClip, makeMaterial } from './test-fixtures';

afterEach(() => vi.restoreAllMocks());

function elements(container: HTMLElement) {
	const [audio1, audio2] = container.querySelectorAll('audio');
	return { video: container.querySelector('video')!, audio1, audio2 };
}

it('映像は消音で流し、各音声トラックの音を並べて流す。向きは CSS で直す', async () => {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	const material = makeMaterial({ video: { rotate: 90, flip: false } });
	const bgm = makeMaterial({ id: 2, url: 'blob:bgm', audio: DEFAULT_AUDIO, preview: null });
	const { container } = render(SequencePlayer, {
		clips: [
			makeClip({ id: 1, track: 'video', start: 1, end: 5, link: 7 }),
			makeClip({ id: 2, track: 'audio1', start: 1, end: 5, link: 7 }),
			makeClip({ id: 3, materialId: 2, track: 'audio2', at: 0, start: 0, end: 3 })
		],
		materials: new Map([
			[1, material],
			[2, bgm]
		]),
		playhead: 0.5
	});
	const { video, audio1, audio2 } = elements(container);
	// 映像は元のファイル、音声1は処理後の音、音声2は BGM のファイル
	await vi.waitFor(() => expect(video.getAttribute('src')).toBe('blob:video'));
	expect(video.muted).toBe(true);
	expect(audio1.getAttribute('src')).toBe('blob:processed');
	expect(audio2.getAttribute('src')).toBe('blob:bgm');
	for (const el of [video, audio1, audio2]) el.dispatchEvent(new Event('loadedmetadata'));
	// 素材の 1 秒から使う区間なので、シーケンスの 0.5 秒は素材の 1.5 秒
	expect(audio1.currentTime).toBe(1.5);
	expect(audio2.currentTime).toBe(0.5);
	expect(video.style.transform).toBe('rotate(90deg) scale(0.7500)');

	await fireEvent.click(screen.getByRole('button', { name: 'シーケンスを再生' }));
	await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(3));
});

it('区間のないところでは、その要素を止める（間は映像を黒くする）', async () => {
	vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	const { container, rerender } = render(SequencePlayer, {
		clips: [makeClip({ id: 1, track: 'video', at: 2, end: 4 })],
		materials: new Map([[1, makeMaterial()]]),
		playhead: 0
	});
	const { video } = elements(container);
	expect(video.getAttribute('src')).toBeNull();
	expect(video.style.opacity).toBe('0');
	await rerender({ playhead: 3 });
	await vi.waitFor(() => expect(video.getAttribute('src')).toBe('blob:video'));
	expect(pause).not.toHaveBeenCalled();
});
