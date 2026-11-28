import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO } from './media-edit';
import SequencePlayer from './SequencePlayer.svelte';
import { makeClip, makeMaterial } from './test-fixtures';

afterEach(() => vi.restoreAllMocks());

it('動画では映像を消音にし、処理後の音を並べて再生する。向きは CSS で直す', async () => {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	const { container, rerender } = render(SequencePlayer, {
		kind: 'video',
		clips: [makeClip({ start: 1 })],
		materials: new Map([[1, makeMaterial({ video: { rotate: 90, flip: false } })]]),
		playhead: 0
	});
	const video = container.querySelector('video')!;
	const dub = container.querySelector('audio')!;
	// jsdom はメディアを読み込まないため、読み込み完了を知らせる
	await vi.waitFor(() => expect(dub.getAttribute('src')).toBe('blob:processed'));
	video.dispatchEvent(new Event('loadedmetadata'));
	dub.dispatchEvent(new Event('loadedmetadata'));
	await vi.waitFor(() => expect(video.muted).toBe(true));
	expect(video.getAttribute('src')).toBe('blob:video');
	expect(dub.currentTime).toBe(1);
	expect(video.style.transform).toBe('rotate(90deg) scale(0.7500)');

	// 向きを変えたら、再生位置を動かさなくてもすぐ反映する
	await rerender({
		materials: new Map([[1, makeMaterial({ video: { rotate: 180, flip: false } })]])
	});
	expect(video.style.transform).toBe('rotate(180deg)');

	await fireEvent.click(screen.getByRole('button', { name: 'シーケンスを再生' }));
	await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
	expect(screen.getByText('ノイズ軽減・音量を設定した素材は、処理後の音で再生します')).toBeTruthy();

	// 再生中にノイズ軽減を外すと、今の位置から元の音で流し直す
	await rerender({ materials: new Map([[1, makeMaterial({ audio: DEFAULT_AUDIO })]]) });
	await vi.waitFor(() => expect(video.muted).toBe(false));
	expect(pause).toHaveBeenCalled();
});

it('音声では元の音を処理後の音に差し替え、まだなければ元の音で再生する', async () => {
	const { container, rerender } = render(SequencePlayer, {
		kind: 'audio',
		clips: [makeClip()],
		materials: new Map([[1, makeMaterial({ preview: null, previewing: true })]]),
		playhead: 0
	});
	const audio = container.querySelector('audio')!;
	await vi.waitFor(() => expect(audio.getAttribute('src')).toBe('blob:video'));
	expect(screen.getByText('処理後の音を作成中の素材は、元の音で再生します')).toBeTruthy();
	audio.dispatchEvent(new Event('loadedmetadata'));

	await rerender({ materials: new Map([[1, makeMaterial()]]), playhead: 0.5 });
	await vi.waitFor(() => expect(audio.getAttribute('src')).toBe('blob:processed'));
});
