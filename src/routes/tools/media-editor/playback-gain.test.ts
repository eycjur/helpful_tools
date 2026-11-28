import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

it('倍率1の要素はつながず、1以外で一度だけ GainNode につなぎ、止まっていれば動かす', async () => {
	const gain = { value: 1, setTargetAtTime: vi.fn() };
	const source = { connect: vi.fn(() => ({ connect: vi.fn() })) };
	const created = vi.fn();
	const resume = vi.fn().mockResolvedValue(undefined);
	vi.stubGlobal(
		'AudioContext',
		class {
			state = 'suspended';
			currentTime = 3;
			destination = {};
			resume = resume;
			constructor() {
				created();
			}
			createGain = () => ({ gain });
			createMediaElementSource = vi.fn(() => source);
		}
	);
	const { setPlaybackGain, resumePlayback } = await import('./playback-gain');
	const el = document.createElement('audio');

	setPlaybackGain(el, 1);
	expect(created).not.toHaveBeenCalled();

	setPlaybackGain(el, 4);
	expect(created).toHaveBeenCalledTimes(1);
	expect(source.connect).toHaveBeenCalledTimes(1);
	expect(gain.value).toBe(4);
	expect(resume).toHaveBeenCalled();

	// 2回目以降はつなぎ直さず、なめらかに変える
	setPlaybackGain(el, 1);
	expect(source.connect).toHaveBeenCalledTimes(1);
	expect(gain.setTargetAtTime).toHaveBeenCalledWith(1, 3, 0.01);

	resume.mockClear();
	resumePlayback();
	expect(resume).toHaveBeenCalledTimes(1);
});
