import { describe, expect, it } from 'vitest';
import { buildArgs, outputName } from './audio-compress';
import { customFrom, LEVEL_KEYS, LEVELS, resolveSettings } from './levels';

describe('LEVELS / resolveSettings', () => {
	it('レベルが上がるほどビットレートが下がる', () => {
		const rates = LEVEL_KEYS.map((k) => LEVELS[k].settings.bitrateKbps);
		for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeLessThan(rates[i - 1]);
	});

	it('カスタムで編集しても元のレベル定義を変えず、<select>の文字列を数値に揃える', () => {
		const custom = customFrom('max');
		const raw = custom as unknown as Record<string, unknown>;
		raw.bitrateKbps = '96';
		raw.sampleRate = '48000';
		expect(LEVELS.max.settings.bitrateKbps).toBe(64);
		expect(resolveSettings('custom', custom)).toEqual({
			format: 'mp3',
			bitrateKbps: 96,
			mono: true,
			sampleRate: 48000
		});
		expect(resolveSettings('medium', custom)).toBe(LEVELS.medium.settings);
	});
});

describe('buildArgs', () => {
	it('形式・ビットレート・モノラル・サンプルレートを引数にする', () => {
		expect(buildArgs('input.wav', 'output.mp3', LEVELS.max.settings)).toEqual([
			'-i',
			'input.wav',
			'-vn',
			'-c:a',
			'libmp3lame',
			'-b:a',
			'64k',
			'-ac',
			'1',
			'-ar',
			'44100',
			'output.mp3'
		]);
		expect(
			buildArgs('in.mp3', 'out.m4a', {
				format: 'aac',
				bitrateKbps: 128,
				mono: false,
				sampleRate: null
			})
		).toEqual(['-i', 'in.mp3', '-vn', '-c:a', 'aac', '-b:a', '128k', 'out.m4a']);
	});

	it('選択肢にない値は引数に入れずエラーにする', () => {
		const base = LEVELS.medium.settings;
		expect(() => buildArgs('i', 'o', { ...base, bitrateKbps: 100 })).toThrow('ビットレート');
		expect(() => buildArgs('i', 'o', { ...base, sampleRate: 12345 })).toThrow('サンプルレート');
		expect(() =>
			buildArgs('i', 'o', { ...base, format: 'toString' as unknown as typeof base.format })
		).toThrow('出力形式');
	});
});

describe('outputName', () => {
	it('出力名とOpusの引数は形式に合わせる', () => {
		expect(outputName('rec.wav', 'opus')).toBe('rec_compressed.opus');
		const opus = { format: 'opus' as const, bitrateKbps: 64, mono: false, sampleRate: null };
		expect(buildArgs('in.wav', 'out.opus', opus)).toEqual([
			'-i',
			'in.wav',
			'-vn',
			'-c:a',
			'libopus',
			'-b:a',
			'64k',
			'out.opus'
		]);
		expect(buildArgs('in.wav', 'out.opus', { ...opus, sampleRate: 48000 })).toContain('48000');
		expect(() => buildArgs('in.wav', 'out.opus', { ...opus, sampleRate: 44100 })).toThrow();
		expect(outputName('rec.wav', 'aac')).toBe('rec_compressed.m4a');
	});
});
