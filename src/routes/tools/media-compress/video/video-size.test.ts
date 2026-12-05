import { describe, expect, it } from 'vitest';
import { scaleSize } from './video-size';

describe('scaleSize', () => {
	it('横長・縦長とも縦横に倍率をかける', () => {
		expect(scaleSize(1920, 1080, 0.5)).toEqual({ width: 960, height: 540 });
		expect(scaleSize(1080, 1920, 0.5)).toEqual({ width: 540, height: 960 });
	});

	it('縮小する場合は縦横とも偶数に丸め、2px未満にはしない', () => {
		expect(scaleSize(1920, 1080, 0.33)).toEqual({ width: 634, height: 356 });
		expect(scaleSize(1366, 768, 0.75)).toEqual({ width: 1024, height: 576 });
		expect(scaleSize(4, 4, 0.2)).toEqual({ width: 2, height: 2 });
	});

	it('「縮小しない」は元の大きさのまま', () => {
		expect(scaleSize(3840, 2160, 1)).toEqual({ width: 3840, height: 2160 });
	});
});
