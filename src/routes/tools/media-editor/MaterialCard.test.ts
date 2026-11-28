import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import MaterialCard from './MaterialCard.svelte';
import type { Material } from './types';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function material(overrides: Partial<Material> = {}): Material {
	return {
		id: 1,
		file: new File([], 'a.wav'),
		url: 'blob:original',
		probe: {
			duration: 10,
			hasAudio: true,
			videoCodec: null,
			width: null,
			height: null,
			fps: null,
			audioChannels: 2
		},
		error: '',
		levels: new Float32Array([0.5]),
		noise: { method: 'fft', strength: 'medium' },
		gain: 1,
		preview: null,
		previewing: false,
		previewError: '',
		...overrides
	};
}

const handlers = {
	onNoise: vi.fn(),
	onGain: vi.fn(),
	onPreview: vi.fn(),
	onAdd: vi.fn(),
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
	const noise = { method: 'fft' as const, strength: 'medium' as const };
	await rerender({
		material: material({ preview: { url: 'blob:processed', noise, gain: 1, levels: null } })
	});
	expect(audio.getAttribute('src')).toBe('blob:processed');
	audio.currentTime = 0;
	audio.dispatchEvent(new Event('loadedmetadata'));
	expect(audio.currentTime).toBe(2.5);
});

it('音量の倍率を選ぶと数値で知らせ、上げたときは割れることを注意する', async () => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const onGain = vi.fn();
	const { rerender } = render(MaterialCard, { material: material(), ...handlers, onGain });
	await fireEvent.change(screen.getByLabelText('音量'), { target: { value: '2' } });
	expect(onGain).toHaveBeenCalledWith(2);
	expect(screen.queryByText(/割れる/)).toBeNull();
	await rerender({ material: material({ gain: 2 }) });
	expect(screen.getByText(/割れる（歪む）ことがあります/)).toBeTruthy();
});
