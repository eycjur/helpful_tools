import { expect, it } from 'vitest';
import { computeLevels, PEAKS_PER_SECOND, WAVE_SAMPLE_RATE, waveformChannels } from './waveform';

it('一定時間ごとの RMS を -60〜0 dB で 0〜1 にし、奇数の位置から始まるデータも読める', () => {
	const size = WAVE_SAMPLE_RATE / PEAKS_PER_SECOND;
	const samples = new Int16Array(size * 3);
	// 1区間目: 最大振幅の矩形波（0 dB）、2区間目: 1/1000（-60 dB）、3区間目: 1/10 の振幅（-20 dB）
	for (let i = 0; i < size; i++) {
		samples[i] = i % 2 ? 32767 : -32768;
		samples[size + i] = i % 2 ? 33 : -33;
		samples[size * 2 + i] = i % 2 ? 3277 : -3277;
	}
	const levels = computeLevels(new Uint8Array(samples.buffer));
	expect(levels).toHaveLength(3);
	expect(levels[0]).toBeCloseTo(1, 3);
	expect(levels[1]).toBeCloseTo(0, 1);
	expect(levels[2]).toBeCloseTo(2 / 3, 3);
	expect(computeLevels(new Uint8Array(size * 2))[0]).toBe(0);

	const shifted = new Uint8Array(samples.byteLength + 1);
	shifted.set(new Uint8Array(samples.buffer), 1);
	expect(Array.from(computeLevels(shifted.subarray(1)))).toEqual(Array.from(levels));
});

it('チャンネルごとに求めて大きいほうを使う（片側だけの音も小さくならない）', () => {
	const size = WAVE_SAMPLE_RATE / PEAKS_PER_SECOND;
	const samples = new Int16Array(size * 2);
	// 左は無音、右だけ 1/10 の振幅（-20 dB）
	for (let f = 0; f < size; f++) samples[f * 2 + 1] = f % 2 ? 3277 : -3277;
	const levels = computeLevels(new Uint8Array(samples.buffer), 2);
	expect(levels).toHaveLength(1);
	expect(levels[0]).toBeCloseTo(2 / 3, 3);
	expect(waveformChannels(null)).toBe(2);
	expect(waveformChannels(6)).toBe(6);
	expect(waveformChannels(24)).toBe(2);
});
