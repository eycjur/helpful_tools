import { describe, expect, it } from 'vitest';
import { customFrom, LEVEL_KEYS, LEVELS, resolveSettings } from './levels';

describe('LEVELS', () => {
	it('レベルが上がるほど解像度とビットレートが下がる（または同じ）', () => {
		const settings = LEVEL_KEYS.map((k) => LEVELS[k].settings);
		for (let i = 1; i < settings.length; i++) {
			expect(settings[i].maxShortEdge!).toBeLessThan(settings[i - 1].maxShortEdge!);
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
		raw.maxShortEdge = '480';
		raw.videoBitsPerSecond = '750000';
		expect(LEVELS.medium.settings.maxShortEdge).toBe(720);
		expect(resolveSettings('custom', custom)).toEqual({
			maxShortEdge: 480,
			videoBitsPerSecond: 750_000,
			audioBitsPerSecond: 128_000
		});
		raw.maxShortEdge = null;
		expect(resolveSettings('custom', custom).maxShortEdge).toBeNull();
		expect(resolveSettings('low', custom)).toBe(LEVELS.low.settings);
	});
});
