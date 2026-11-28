import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import type { ProbeInfo } from './media-edit';
import SequencePlayer from './SequencePlayer.svelte';
import { displayLevels, processedAudioUrl, type Material } from './types';

const probe: ProbeInfo = {
	duration: 5,
	hasAudio: true,
	videoCodec: 'h264',
	width: 320,
	height: 240,
	fps: 30,
	audioChannels: 2
};

function material(overrides: Partial<Material>): Material {
	return {
		id: 1,
		file: new File([], 'a.mp4'),
		url: 'blob:video',
		probe,
		error: '',
		levels: null,
		noise: { method: 'rnnoise', strength: 'medium' },
		gain: 1,
		preview: {
			url: 'blob:processed',
			noise: { method: 'rnnoise', strength: 'medium' },
			gain: 1,
			levels: null
		},
		previewing: false,
		previewError: '',
		...overrides
	};
}

afterEach(() => vi.restoreAllMocks());

it('ノイズ軽減後の音は、設定が今のものと同じときだけ使う', () => {
	expect(processedAudioUrl(material({}))).toBe('blob:processed');
	expect(
		processedAudioUrl(material({ noise: { method: 'rnnoise', strength: 'high' } }))
	).toBeNull();
	expect(processedAudioUrl(material({ noise: { method: 'none', strength: 'medium' } }))).toBeNull();
	expect(processedAudioUrl(material({ preview: null }))).toBeNull();
});

it('音量のグラフは、いまの設定で軽減した音の音量があればそれを使う', () => {
	const original = new Float32Array([1]);
	const processed = new Float32Array([0.5]);
	const preview = {
		url: 'blob:p',
		noise: { method: 'fft' as const, strength: 'low' as const },
		gain: 1
	};
	const noise = preview.noise;
	expect(
		displayLevels(material({ levels: original, noise, preview: { ...preview, levels: processed } }))
	).toBe(processed);
	// 設定が変わった・軽減しない・軽減後のグラフがないときは元の音量
	expect(
		displayLevels(
			material({
				levels: original,
				noise: { method: 'fft', strength: 'high' },
				preview: { ...preview, levels: processed }
			})
		)
	).toBe(original);
	expect(
		displayLevels(
			material({
				levels: original,
				noise: { method: 'none', strength: 'low' },
				preview: { ...preview, levels: processed }
			})
		)
	).toBe(original);
	// 音量だけを変えたときも、その設定で作った処理後の音を使う
	expect(
		processedAudioUrl(
			material({
				noise: { method: 'none', strength: 'low' },
				gain: 2,
				preview: { ...preview, noise: { method: 'none', strength: 'low' }, gain: 2, levels: null }
			})
		)
	).toBe('blob:p');
	expect(
		processedAudioUrl(material({ noise, gain: 3, preview: { ...preview, levels: null } }))
	).toBeNull();
	expect(
		displayLevels(material({ levels: original, noise, preview: { ...preview, levels: null } }))
	).toBe(original);
});

it('動画では映像を消音にし、ノイズ軽減後の音を並べて再生する', async () => {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	const m = material({});
	const { container, rerender } = render(SequencePlayer, {
		kind: 'video',
		clips: [{ id: 1, materialId: 1, start: 1, end: 4 }],
		materials: new Map([[1, m]]),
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

	await fireEvent.click(screen.getByRole('button', { name: 'シーケンスを再生' }));
	await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
	expect(screen.getByText('ノイズ軽減・音量を設定した素材は、処理後の音で再生します')).toBeTruthy();

	// 再生中にノイズ軽減を外すと、今の位置から元の音で流し直す
	await rerender({
		materials: new Map([[1, material({ noise: { method: 'none', strength: 'medium' } })]])
	});
	await vi.waitFor(() => expect(video.muted).toBe(false));
	expect(pause).toHaveBeenCalled();
});

it('音声では元の音を軽減後の音に差し替え、まだなければ元の音で再生する', async () => {
	const { container, rerender } = render(SequencePlayer, {
		kind: 'audio',
		clips: [{ id: 1, materialId: 1, start: 0, end: 4 }],
		materials: new Map([[1, material({ preview: null, previewing: true })]]),
		playhead: 0
	});
	const audio = container.querySelector('audio')!;
	await vi.waitFor(() => expect(audio.getAttribute('src')).toBe('blob:video'));
	expect(screen.getByText('処理後の音を作成中の素材は、元の音で再生します')).toBeTruthy();
	audio.dispatchEvent(new Event('loadedmetadata'));

	await rerender({ materials: new Map([[1, material({})]]), playhead: 0.5 });
	await vi.waitFor(() => expect(audio.getAttribute('src')).toBe('blob:processed'));
});
