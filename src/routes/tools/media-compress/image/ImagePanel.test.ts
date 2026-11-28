import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '../+page.svelte';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('圧縮中の追加は断り、終わってから追加したファイルも含めて圧縮し直す', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:result');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'createImageBitmap',
		vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() })
	);
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		fillRect: vi.fn(),
		drawImage: vi.fn()
	} as unknown as CanvasRenderingContext2D);
	let finishFirst: () => void = () => {};
	const toBlob = vi
		.spyOn(HTMLCanvasElement.prototype, 'toBlob')
		.mockImplementation((callback, type) => callback(new Blob(['small'], { type })));
	toBlob.mockImplementationOnce((callback, type) => {
		finishFirst = () => callback(new Blob(['small'], { type }));
	});

	const { container } = render(Page);
	const input = container.querySelector('input[type="file"]')!;
	const image = (name: string) => new File([new Uint8Array(1000)], name, { type: 'image/jpeg' });
	await fireEvent.change(input, { target: { files: [image('a.jpg')] } });
	await fireEvent.click(screen.getByRole('button', { name: '画像を圧縮' }));
	await waitFor(() => expect(toBlob).toHaveBeenCalledTimes(1));

	await fireEvent.change(input, { target: { files: [image('b.jpg')] } });
	expect(screen.getByRole('status').textContent).toContain('圧縮中のため追加できません');
	finishFirst();
	await waitFor(() =>
		expect(screen.getAllByRole('button', { name: 'ダウンロード' })).toHaveLength(1)
	);

	await fireEvent.change(input, { target: { files: [image('b.jpg')] } });
	expect(screen.queryByRole('status')).toBeNull();
	await fireEvent.click(screen.getByRole('button', { name: '画像を圧縮' }));
	await waitFor(() =>
		expect(screen.getAllByRole('button', { name: 'ダウンロード' })).toHaveLength(2)
	);
	expect(screen.getByRole('button', { name: /まとめてダウンロード/ })).toBeTruthy();
	expect(screen.getByText(/合計 1.95 KB → 10 B/)).toBeTruthy();
});
