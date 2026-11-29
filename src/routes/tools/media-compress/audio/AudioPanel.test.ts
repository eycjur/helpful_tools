import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { loadFfmpegCore } from '../../_shared/ffmpeg-core';
import Page from '../+page.svelte';

const { exec, terminate } = vi.hoisted(() => ({
	exec: vi.fn().mockResolvedValue(0),
	terminate: vi.fn()
}));
vi.mock('../../_shared/ffmpeg-core', () => ({
	loadFfmpegCore: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('@ffmpeg/ffmpeg', () => ({
	FFmpeg: class {
		loaded = true;
		on = vi.fn();
		writeFile = vi.fn();
		deleteFile = vi.fn().mockResolvedValue(true);
		readFile = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
		exec = exec;
		terminate = terminate;
	}
}));

afterEach(() => {
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('音声を選ぶと音声の設定に切り替わり、圧縮結果を保存でき、失敗後はFFmpegを作り直す', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:audio');
			static revokeObjectURL = vi.fn();
		}
	);
	const { container } = render(Page);
	const audio = new File([new Uint8Array(100)], 'rec.wav', { type: 'audio/wav' });
	audio.arrayBuffer = async () => new Uint8Array(100).buffer;
	await fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: { files: [audio] }
	});
	const button = await screen.findByRole<HTMLButtonElement>('button', { name: '音声を圧縮' });
	await waitFor(() => expect(button.disabled).toBe(false));
	let downloadedName = '';
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
		this: HTMLAnchorElement
	) {
		downloadedName = this.download;
	});
	await fireEvent.click(button);

	const download = await screen.findByRole('button', { name: 'ダウンロード' });
	expect(exec).toHaveBeenCalledWith(expect.arrayContaining(['-c:a', 'libmp3lame', '-b:a', '128k']));
	expect(screen.getByText(/98.0% 削減/)).toBeTruthy();
	// 圧縮が終わったら自動でダウンロードし、ボタンからもう一度保存できる
	expect(downloadedName).toBe('rec_compressed.mp3');
	downloadedName = '';
	await fireEvent.click(download);
	expect(downloadedName).toBe('rec_compressed.mp3');

	exec.mockResolvedValueOnce(1);
	await fireEvent.click(screen.getByRole('button', { name: '音声を圧縮' }));
	await screen.findByText(/指定した設定で変換できませんでした/);
	expect(terminate).toHaveBeenCalledTimes(1);
	await waitFor(() => expect(loadFfmpegCore).toHaveBeenCalledTimes(2));
});
