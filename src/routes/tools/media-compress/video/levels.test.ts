import { describe, expect, it } from 'vitest';
import { customFrom, LEVEL_KEYS, LEVELS, resolveSettings } from './levels';

describe('LEVELS', () => {
	it('レベルが上がるほど解像度とビットレートが下がる（または同じ）', () => {
		const settings = LEVEL_KEYS.map((k) => LEVELS[k].settings);
		for (let i = 1; i < settings.length; i++) {
			expect(settings[i].scale).toBeLessThan(settings[i - 1].scale);
			expect(settings[i].videoBitsPerSecond).toBeLessThan(settings[i - 1].videoBitsPerSecond);
			expect(settings[i].audioBitsPerSecond).toBeLessThanOrEqual(
				settings[i - 1].audioBitsPerSecond
			);
		}
	});
});

describe('customFrom / resolveSettings', () => {
	it('カスタムで編集しても元のレベル定義を変えず、<select>の文字列を数値に揃える', () => {
		const custom = customFrom('medium');
		const raw = custom as unknown as Record<string, string | null>;
		raw.scale = '0.33';
		raw.videoBitsPerSecond = '750000';
		expect(LEVELS.medium.settings.scale).toBe(0.5);
		expect(resolveSettings('custom', custom)).toEqual({
			scale: 0.33,
			videoBitsPerSecond: 750_000,
			audioBitsPerSecond: 128_000
		});
		expect(resolveSettings('low', custom)).toBe(LEVELS.low.settings);
	});
});
