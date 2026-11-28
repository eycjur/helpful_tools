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
		preview: null,
		previewing: false,
		previewError: '',
		...overrides
	};
}

const handlers = { onNoise: vi.fn(), onPreview: vi.fn(), onAdd: vi.fn(), onRemove: vi.fn() };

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
		material: material({ preview: { url: 'blob:processed', noise, levels: null } })
	});
	expect(audio.getAttribute('src')).toBe('blob:processed');
	audio.currentTime = 0;
	audio.dispatchEvent(new Event('loadedmetadata'));
	expect(audio.currentTime).toBe(2.5);
});
