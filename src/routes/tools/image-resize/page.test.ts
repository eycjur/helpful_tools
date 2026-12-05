import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Page from './+page.svelte';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('縦横比を固定して幅を変えると高さが追従し、固定を外すと別々に変えられる', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:x');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'createImageBitmap',
		vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() })
	);
	const drawImage = vi.fn();
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		fillRect: vi.fn(),
		drawImage
	} as unknown as CanvasRenderingContext2D);
	vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) =>
		callback(new Blob(['x'], { type }))
	);
	const downloads: string[] = [];
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
		this: HTMLAnchorElement
	) {
		downloads.push(this.download);
	});

	const { container } = render(Page);
	const input = container.querySelector('input[type="file"]')!;
	const file = new File([new Uint8Array(10)], 'photo.jpg', { type: 'image/jpeg' });
	await fireEvent.change(input, { target: { files: [file] } });

	const widthInput = (await screen.findByLabelText('幅（px）')) as HTMLInputElement;
	const heightInput = screen.getByLabelText('高さ（px）') as HTMLInputElement;
	expect(widthInput.value).toBe('4000');

	await fireEvent.input(widthInput, { target: { value: '1000' } });
	expect(heightInput.value).toBe('750');

	await fireEvent.click(screen.getByLabelText('縦横比を固定'));
	await fireEvent.input(heightInput, { target: { value: '200' } });
	expect(widthInput.value).toBe('1000');

	await fireEvent.click(screen.getByRole('button', { name: 'サイズを変更して保存' }));
	await waitFor(() => expect(downloads).toEqual(['photo_1000x200.jpg']));
	expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1000, 200);

	// 固定に戻すと、幅に合わせて高さを元の縦横比に戻す
	await fireEvent.click(screen.getByLabelText('縦横比を固定'));
	expect(heightInput.value).toBe('750');

	await fireEvent.click(screen.getByRole('button', { name: '50%' }));
	expect(widthInput.value).toBe('2000');
	expect(heightInput.value).toBe('1500');
});

it('保存中に別の画像を読み込むと前の保存結果は捨て、新しい画像で保存できる', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:x');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'createImageBitmap',
		vi.fn().mockResolvedValue({ width: 100, height: 100, close: vi.fn() })
	);
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		fillRect: vi.fn(),
		drawImage: vi.fn()
	} as unknown as CanvasRenderingContext2D);
	let finishFirst: () => void = () => {};
	const toBlob = vi
		.spyOn(HTMLCanvasElement.prototype, 'toBlob')
		.mockImplementation((callback, type) => callback(new Blob(['x'], { type })));
	toBlob.mockImplementationOnce((callback, type) => {
		finishFirst = () => callback(new Blob(['x'], { type }));
	});
	const downloads: string[] = [];
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
		this: HTMLAnchorElement
	) {
		downloads.push(this.download);
	});

	const { container } = render(Page);
	const input = container.querySelector('input[type="file"]')!;
	const image = (name: string) => new File([new Uint8Array(10)], name, { type: 'image/png' });
	await fireEvent.change(input, { target: { files: [image('a.png')] } });
	await fireEvent.click(await screen.findByRole('button', { name: 'サイズを変更して保存' }));
	expect(screen.getByRole('button', { name: '書き出し中…' })).toBeTruthy();

	await fireEvent.change(input, { target: { files: [image('b.png')] } });
	await screen.findByText('b.png');
	finishFirst();
	await fireEvent.click(screen.getByRole('button', { name: 'サイズを変更して保存' }));
	await waitFor(() => expect(downloads).toEqual(['b_100x100.png']));
});
