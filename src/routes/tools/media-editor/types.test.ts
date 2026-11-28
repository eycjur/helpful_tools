import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO } from './media-edit';
import { makeMaterial, RNNOISE_AUDIO } from './test-fixtures';
import { displayLevels, needsProcessing, orientStyle, processedAudioUrl } from './types';

describe('処理後の音と音量のグラフ', () => {
	it('処理後の音は、設定が今のものと同じときだけ使う', () => {
		expect(processedAudioUrl(makeMaterial())).toBe('blob:processed');
		expect(
			processedAudioUrl(
				makeMaterial({
					audio: { ...RNNOISE_AUDIO, noise: { method: 'rnnoise', strength: 'high' } }
				})
			)
		).toBeNull();
		// 倍率は再生しながらかけるので、倍率だけ違っても同じ処理後の音を使う
		expect(processedAudioUrl(makeMaterial({ audio: { ...RNNOISE_AUDIO, gain: 2 } }))).toBe(
			'blob:processed'
		);
		expect(processedAudioUrl(makeMaterial({ audio: { ...RNNOISE_AUDIO, gate: true } }))).toBeNull();
		expect(
			processedAudioUrl(makeMaterial({ audio: { ...RNNOISE_AUDIO, highpass: true } }))
		).toBeNull();
		expect(processedAudioUrl(makeMaterial({ audio: DEFAULT_AUDIO }))).toBeNull();
		expect(processedAudioUrl(makeMaterial({ preview: null }))).toBeNull();
	});

	it('低音カット・ゲートだけでも処理後の音を作り、倍率だけなら作らない', () => {
		expect(needsProcessing(DEFAULT_AUDIO)).toBe(false);
		expect(needsProcessing({ ...DEFAULT_AUDIO, gain: 2 })).toBe(false);
		expect(needsProcessing({ ...DEFAULT_AUDIO, highpass: true })).toBe(true);
		expect(needsProcessing({ ...DEFAULT_AUDIO, gate: true })).toBe(true);
		const audio = { ...DEFAULT_AUDIO, highpass: true };
		expect(
			processedAudioUrl(makeMaterial({ audio, preview: { url: 'blob:h', audio, levels: null } }))
		).toBe('blob:h');
	});

	it('音量のグラフは、いまの設定で処理した音の音量があればそれを使う', () => {
		const original = new Float32Array([1]);
		const processed = new Float32Array([0.5]);
		const preview = { url: 'blob:p', audio: RNNOISE_AUDIO, levels: processed };
		expect(displayLevels(makeMaterial({ levels: original, preview }))).toBe(processed);
		expect(
			displayLevels(
				makeMaterial({ levels: original, preview, audio: { ...RNNOISE_AUDIO, highpass: true } })
			)
		).toBe(original);
		expect(
			displayLevels(makeMaterial({ levels: original, preview: { ...preview, levels: null } }))
		).toBe(original);
	});

	it('プレビューで映像の向きを CSS で直す', () => {
		expect(orientStyle({ rotate: 0, flip: false }, 1920, 1080)).toBe('');
		// 書き出しと同じく「回転してから反転」になるよう、反転を左に書く。横倒しは枠に収まるよう縮める
		expect(orientStyle({ rotate: 90, flip: true }, 1920, 1080)).toBe(
			'scaleX(-1) rotate(90deg) scale(0.5625)'
		);
		expect(orientStyle({ rotate: 180, flip: false }, 1920, 1080)).toBe('rotate(180deg)');
	});
});
