import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import MaterialCard from './MaterialCard.svelte';
import { DEFAULT_AUDIO } from './media-edit';
import { makeMaterial, VIDEO_PROBE } from './test-fixtures';
import type { Material } from './types';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function material(overrides: Partial<Material> = {}): Material {
	return makeMaterial({
		file: new File([], 'a.wav'),
		url: 'blob:original',
		probe: { ...VIDEO_PROBE, duration: 10, videoCodec: null, width: null, height: null, fps: null },
		levels: new Float32Array([0.5]),
		audio: { ...DEFAULT_AUDIO, noise: { method: 'fft', strength: 'medium' } },
		preview: null,
		...overrides
	});
}

const handlers = {
	onAudio: vi.fn(),
	onVideo: vi.fn(),
	onPreview: vi.fn(),
	onAdd: vi.fn(),
	onAddSound: vi.fn(),
	onRemove: vi.fn()
};

it('音量のグラフをクリックした位置へ動かし、軽減後の音ができたら同じ位置から切り替える', async () => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	const { container, rerender } = render(MaterialCard, { material: material(), ...handlers });
	const audio = container.querySelector('audio')!;
	expect(audio.getAttribute('src')).toBe('blob:original');

	await fireEvent.click(screen.getByRole('button', { name: '素材を再生' }));
	expect(play).toHaveBeenCalled();

	const graph = screen.getByTitle(/クリックで再生位置を移動/);
	vi.spyOn(graph, 'getBoundingClientRect').mockReturnValue({
		left: 100,
		width: 200
	} as DOMRect);
	await fireEvent.click(graph, { clientX: 150 });
	expect(audio.currentTime).toBe(2.5);
	expect(screen.getByText('0:02.5')).toBeTruthy();

	// 軽減後の音ができたら、その音に切り替えて同じ位置から流す
	const audioSetting = {
		...DEFAULT_AUDIO,
		noise: { method: 'fft' as const, strength: 'medium' as const }
	};
	await rerender({
		material: material({ preview: { url: 'blob:processed', audio: audioSetting, levels: null } })
	});
	expect(audio.getAttribute('src')).toBe('blob:processed');
	audio.currentTime = 0;
	audio.dispatchEvent(new Event('loadedmetadata'));
	expect(audio.currentTime).toBe(2.5);
});

it('音量の倍率・低音カットを変えると知らせ、音量を上げたときは割れることを注意する', async () => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const onAudio = vi.fn();
	const { rerender } = render(MaterialCard, { material: material(), ...handlers, onAudio });
	await fireEvent.change(screen.getByLabelText('音量'), { target: { value: '2' } });
	expect(onAudio).toHaveBeenCalledWith({ gain: 2 });
	await fireEvent.click(screen.getByLabelText('低音カット'));
	expect(onAudio).toHaveBeenLastCalledWith({ highpass: true });
	expect(screen.queryByText(/割れる/)).toBeNull();
	// 音声だけの素材には映像の設定を出さない
	expect(screen.queryByLabelText('回転')).toBeNull();
	await rerender({ material: material({ audio: { ...DEFAULT_AUDIO, gain: 2 } }) });
	expect(screen.getByText(/割れる（歪む）ことがあります/)).toBeTruthy();
});

it('素材の情報は ⓘ の吹き出しに出し、動画には回転と左右反転を出す', async () => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const onVideo = vi.fn();
	render(MaterialCard, { material: makeMaterial(), ...handlers, onVideo });
	expect(screen.getByRole('tooltip').textContent).toContain('映像: h264・320×240・30 fps');
	expect(screen.getByRole('tooltip').textContent).toContain('音声: 2 チャンネル');
	await fireEvent.change(screen.getByLabelText('回転'), { target: { value: '90' } });
	expect(onVideo).toHaveBeenCalledWith({ rotate: 90 });
	await fireEvent.click(screen.getByLabelText('左右反転'));
	expect(onVideo).toHaveBeenLastCalledWith({ flip: true });
});
