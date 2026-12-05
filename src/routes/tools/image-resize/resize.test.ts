import { describe, expect, it } from 'vitest';
import { heightFor, outputMime, outputName, scaleSize, sizeError, widthFor } from './resize';

const original = { width: 4000, height: 3000 };

describe('縦横比の計算', () => {
	it('幅・高さから元の縦横比を保った相手の値を求める', () => {
		expect(heightFor(1000, original)).toBe(750);
		expect(widthFor(600, original)).toBe(800);
	});

	it('丸めても1px未満にはしない', () => {
		expect(heightFor(1, { width: 5000, height: 10 })).toBe(1);
		expect(widthFor(1, { width: 10, height: 5000 })).toBe(1);
	});

	it('倍率で縦横を揃えて変える', () => {
		expect(scaleSize(original, 50)).toEqual({ width: 2000, height: 1500 });
		expect(scaleSize({ width: 3, height: 3 }, 25)).toEqual({ width: 1, height: 1 });
	});
});

describe('sizeError', () => {
	it('書き出せる大きさなら null', () => {
		expect(sizeError(1, 1)).toBeNull();
		expect(sizeError(16384, 16384)).toBeNull();
	});

	it('空・整数でない値・0以下・上限超えを断る', () => {
		expect(sizeError(null, 100)).toContain('入力');
		expect(sizeError(10.5, 100)).toContain('整数');
		expect(sizeError(0, 100)).toContain('整数');
		expect(sizeError(16385, 100)).toContain('16,384px以下');
	});
});

describe('出力形式とファイル名', () => {
	it('元の形式のままでは、Canvasで書き出せない形式をPNGにする', () => {
		expect(outputMime('image/jpeg', 'original')).toBe('image/jpeg');
		expect(outputMime('image/gif', 'original')).toBe('image/png');
		expect(outputMime('image/png', 'webp')).toBe('image/webp');
	});

	it('大きさを付け、拡張子を出力形式に合わせる', () => {
		expect(outputName('photo.HEIC', 'image/jpeg', { width: 800, height: 600 })).toBe(
			'photo_800x600.jpg'
		);
		expect(outputName('.png', 'image/png', { width: 1, height: 2 })).toBe('image_1x2.png');
	});
});
