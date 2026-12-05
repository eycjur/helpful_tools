import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage, scaleSize, outputMime, outputName, uniqueNames } from './image-compress';
import { customFrom, LEVEL_KEYS, LEVELS, resolveSettings } from './levels';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('LEVELS / customFrom / resolveSettings', () => {
	it('レベルが上がるほど縮小後の大きさと品質が下がる', () => {
		const settings = LEVEL_KEYS.map((k) => LEVELS[k].settings);
		for (let i = 1; i < settings.length; i++) {
			const [prev, cur] = [settings[i - 1], settings[i]];
			expect(cur.scale).toBeLessThan(prev.scale);
			expect(cur.quality).toBeLessThan(prev.quality);
		}
	});

	it('最大は縦横を元の20%にする', () => {
		expect(scaleSize(4000, 3000, LEVELS.max.settings.scale)).toEqual({ width: 800, height: 600 });
	});

	it('カスタムで編集しても元のレベル定義を変えず、<select>の文字列を数値に揃える', () => {
		const custom = customFrom('medium');
		(custom as unknown as { quality: string }).quality = '0.3';
		(custom as unknown as { scale: string }).scale = '0.5';
		expect(LEVELS.medium.settings.quality).toBe(0.75);
		expect(resolveSettings('custom', custom)).toEqual({
			scale: 0.5,
			quality: 0.3,
			format: 'original'
		});
		expect(resolveSettings('high', custom)).toBe(LEVELS.high.settings);
	});
});

describe('outputMime', () => {
	it('元の形式のままでは書き出せない形式をPNGにし、指定があればその形式にする', () => {
		expect(outputMime('image/jpeg', 'original')).toBe('image/jpeg');
		expect(outputMime('image/gif', 'original')).toBe('image/png');
		expect(outputMime('image/png', 'jpeg')).toBe('image/jpeg');
		expect(outputMime('image/png', 'webp')).toBe('image/webp');
		expect(outputMime('image/png', 'avif')).toBe('image/avif');
	});
});

describe('scaleSize', () => {
	it('縦横に倍率をかけ、拡大はせず、1px未満にはしない', () => {
		expect(scaleSize(4000, 3000, 0.5)).toEqual({ width: 2000, height: 1500 });
		expect(scaleSize(3000, 4000, 0.33)).toEqual({ width: 990, height: 1320 });
		expect(scaleSize(800, 600, 1)).toEqual({ width: 800, height: 600 });
		expect(scaleSize(3, 3, 0.2)).toEqual({ width: 1, height: 1 });
	});
});

describe('outputName / uniqueNames', () => {
	it('拡張子を出力形式に合わせ、ZIP内の重複には番号を付ける', () => {
		expect(outputName('photo.HEIC.png', 'image/jpeg')).toBe('photo.HEIC_compressed.jpg');
		expect(outputName('a.png', 'image/avif')).toBe('a_compressed.avif');
		expect(outputName('.png', 'image/webp')).toBe('image_compressed.webp');
		expect(uniqueNames(['a.jpg', 'a.jpg', 'b', 'b', 'a.jpg'])).toEqual([
			'a.jpg',
			'a (2).jpg',
			'b',
			'b (2)',
			'a (3).jpg'
		]);
	});
});

describe('compressImage', () => {
	function stubCanvas(outputSize: number, outputType?: string) {
		const close = vi.fn();
		vi.stubGlobal(
			'createImageBitmap',
			vi.fn().mockResolvedValue({ width: 4000, height: 2000, close })
		);
		const ctx = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' };
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
			ctx as unknown as CanvasRenderingContext2D
		);
		const toBlob = vi
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation((callback, type) =>
				callback(new Blob([new Uint8Array(outputSize)], { type: outputType ?? type }))
			);
		return { close, ctx, toBlob };
	}

	const settings = { scale: 0.25, quality: 0.6, format: 'jpeg' as const };

	it('縮小して指定形式・品質で書き出し、JPEGは白で塗ってから描く', async () => {
		const { close, ctx, toBlob } = stubCanvas(10);
		const file = new File([new Uint8Array(100)], 'shot.png', { type: 'image/png' });
		const result = await compressImage(file, settings);
		expect(result).toMatchObject({
			name: 'shot_compressed.jpg',
			original: { width: 4000, height: 2000 },
			output: { width: 1000, height: 500 },
			keptOriginal: false
		});
		expect(result.blob.size).toBe(10);
		expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.6);
		expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 1000, 500);
		expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1000, 500);
		expect(close).toHaveBeenCalled();
	});

	it('元より小さくならなければ元のファイルを返す', async () => {
		stubCanvas(100);
		const file = new File([new Uint8Array(100)], 'small.jpg', { type: 'image/jpeg' });
		const result = await compressImage(file, settings);
		expect(result).toMatchObject({ name: 'small.jpg', keptOriginal: true });
		expect(result.blob).toBe(file);
	});

	it('ブラウザが指定形式で書き出せない場合はエラーにする', async () => {
		stubCanvas(10, 'image/png');
		const file = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
		await expect(compressImage(file, { ...settings, format: 'webp' })).rejects.toThrow(
			'WEBPで保存できません'
		);
	});

	it('読み込めない画像はエラーにする', async () => {
		vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('bad')));
		const file = new File(['x'], 'a.svg', { type: 'image/svg+xml' });
		await expect(compressImage(file, settings)).rejects.toThrow('画像を読み込めませんでした');
	});
});
