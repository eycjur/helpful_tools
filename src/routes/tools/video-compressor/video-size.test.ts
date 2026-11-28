import { describe, expect, it } from 'vitest';
import { fitShortEdge } from './video-size';

describe('fitShortEdge', () => {
	it('横長・縦長とも短辺を上限に合わせる', () => {
		expect(fitShortEdge(1920, 1080, 720)).toEqual({ width: 1280, height: 720 });
		expect(fitShortEdge(1080, 1920, 720)).toEqual({ width: 720, height: 1280 });
	});

	it('縮小する場合は縦横とも偶数に丸める', () => {
		expect(fitShortEdge(1366, 768, 720)).toEqual({ width: 1280, height: 720 });
		expect(fitShortEdge(1000, 999, 333)).toEqual({ width: 334, height: 334 });
	});

	it('上限より小さい動画と「縮小しない」は元の大きさのまま', () => {
		expect(fitShortEdge(640, 360, 720)).toEqual({ width: 640, height: 360 });
		expect(fitShortEdge(3840, 2160, null)).toEqual({ width: 3840, height: 2160 });
	});
});
