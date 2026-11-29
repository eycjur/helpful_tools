import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Page from './+page.svelte';

const { exportExec, previewExec, writeFile, mount, terminate } = vi.hoisted(() => ({
	exportExec: vi.fn(),
	previewExec: vi.fn(),
	writeFile: vi.fn(),
	mount: vi.fn(),
	terminate: vi.fn()
}));
vi.mock('../_shared/ffmpeg-core', () => ({
	loadFfmpegCore: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('./rnnoise-sh.rnnn?url', () => ({ default: '/model.rnnn' }));
vi.mock('@ffmpeg/ffmpeg', () => ({
	FFmpeg: class {
		log: ((e: { message: string }) => void) | null = null;
		on = (_: string, fn: (e: { message: string }) => void) => (this.log = fn);
		createDir = vi.fn().mockResolvedValue(true);
		mount = mount;
		// 本物と同じく、書き込んだデータのバッファを転送して使えなくする
		writeFile = vi.fn(async (path: string, data: Uint8Array) => {
			writeFile(path, data.slice());
			structuredClone(data, { transfer: [data.buffer] });
		});
		deleteFile = vi.fn().mockResolvedValue(true);
		readFile = vi.fn(async (path: string) =>
			path.endsWith('.pcm') ? new Uint8Array(320) : new Uint8Array([1, 2, 3])
		);
		exec = async (args: string[]) => {
			// 入力の情報だけを出す実行（-hide_banner -i 入力）には、音声ストリームのログを返す
			if (args.length === 3) {
				this.log?.({ message: '  Duration: 00:00:10.00, start: 0.000000' });
				// 動画（.mp4）には映像のストリームも返す
				if (args[2].endsWith('.mp4'))
					this.log?.({
						message: '  Stream #0:0: Video: h264 (High), yuv420p, 320x240, 30 fps'
					});
				this.log?.({ message: '  Stream #0:0: Audio: pcm_s16le, 48000 Hz, mono' });
				return 1;
			}
			if (args.some((a) => a.startsWith('silencedetect'))) {
				// 2〜4 秒と 7 秒以降が無音
				this.log?.({ message: '[silencedetect @ 0x1] silence_start: 2' });
				this.log?.({ message: '[silencedetect @ 0x1] silence_end: 4 | silence_duration: 2' });
				this.log?.({ message: '[silencedetect @ 0x1] silence_start: 7' });
				return 0;
			}
			if (args.includes('-af') && args.includes('libmp3lame')) previewExec(args);
			if (args.includes('s16le') || args.includes('-af')) return 0;
			return exportExec(args, this.log);
		};
		terminate = terminate;
	}
}));

afterEach(() => {
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function audioFile(name: string) {
	return new File([new Uint8Array(10)], name, { type: 'audio/wav' });
}

it('素材を読み込んでシーケンスに並べ、素材ごとのノイズ軽減を試聴して書き出す', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:media');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([9]))));
	// bind:clientWidth が使う ResizeObserver は jsdom にない
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	exportExec.mockResolvedValue(0);
	const { container } = render(Page);
	await fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: { files: [audioFile('a.wav'), audioFile('b.wav'), new File(['x'], 'memo.txt')] }
	});
	expect(screen.getByText(/1件は対象外にしました/)).toBeTruthy();

	// 読み取れた素材は、音声1の末尾に並ぶ
	await screen.findByRole('button', { name: /音声1の区間: b\.wav 0:10\.0〜0:20\.0/ });
	expect(screen.getByRole('button', { name: /音声1の区間: a\.wav 0:00\.0〜0:10\.0/ })).toBeTruthy();
	expect(mount).toHaveBeenCalledWith(
		'WORKERFS',
		{ files: [expect.objectContaining({ name: 'source.wav' })] },
		'/m0'
	);

	// 1つ目の素材に RNNoise を設定すると、ノイズ軽減後の音をバックグラウンドで作る
	const firstCard = screen.getAllByRole('listitem')[0].parentElement!;
	await fireEvent.change(within(firstCard).getByLabelText('話し声強調'), {
		target: { value: 'medium' }
	});
	await within(firstCard).findByText('処理済み', {}, { timeout: 3000 });
	expect(writeFile).toHaveBeenCalledWith('rnnoise.rnnn', new Uint8Array([9]));
	expect(within(firstCard).getByText('処理済み')).toBeTruthy();

	// 2つ目の素材にも RNNoise を設定する（モデルを2回書き込んでも失敗しない）
	const secondCard = screen.getAllByRole('listitem')[1].parentElement!;
	await fireEvent.change(within(secondCard).getByLabelText('話し声強調'), {
		target: { value: 'medium' }
	});
	await within(secondCard).findByText('処理済み', {}, { timeout: 3000 });
	expect(within(secondCard).queryByText(/detached/)).toBeNull();
	expect(writeFile.mock.calls.filter(([path]) => path === 'rnnoise.rnnn')).toHaveLength(2);
	await fireEvent.change(within(secondCard).getByLabelText('話し声強調'), {
		target: { value: 'off' }
	});

	// 区間を選んで Alt+Shift+→ で1秒後ろへ動かし、できた間を選んで Delete で詰める
	HTMLElement.prototype.setPointerCapture = vi.fn();
	const b = screen.getByRole('button', { name: /音声1の区間: b\.wav/ });
	await fireEvent.pointerDown(b, { button: 0 });
	await fireEvent.pointerUp(b);
	await fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true, shiftKey: true });
	expect(screen.getByRole('button', { name: /b\.wav 0:11\.0〜0:21\.0/ })).toBeTruthy();
	// jsdom では位置が 0 なので、クリックした時刻は clientX ÷ 1秒あたりの px（全体 21 秒）
	const pxPerSec = 100 / (21 * 1.1);
	const audioRow = container.querySelector('[data-track="audio1"]')!;
	await fireEvent.pointerDown(audioRow, { button: 0, clientX: 10.5 * pxPerSec });
	await fireEvent.pointerUp(audioRow);
	expect(screen.getByText('間を選択')).toBeTruthy();
	await fireEvent.keyDown(window, { key: 'Delete' });
	expect(screen.getByRole('button', { name: /b\.wav 0:10\.0〜0:20\.0/ })).toBeTruthy();

	// 同じ素材をもう1つ追加してから削除する
	await fireEvent.click(within(firstCard).getByRole('button', { name: '追加' }));
	const added = screen.getByRole('button', { name: /a\.wav 0:20\.0〜0:30\.0/ });
	await fireEvent.pointerDown(added, { button: 0 });
	await fireEvent.pointerUp(added);
	await fireEvent.keyDown(window, { key: 'Delete' });
	expect(screen.queryByRole('button', { name: /0:20\.0〜0:30\.0/ })).toBeNull();

	// シーケンスの再生ボタンとプレビューの再生ボタンは同じ再生状態を切り替える
	const play = vi
		.spyOn(HTMLMediaElement.prototype, 'play')
		.mockImplementation(() => Promise.resolve());
	vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	await fireEvent.click(screen.getByRole('button', { name: '再生' }));
	await waitFor(() => expect(play).toHaveBeenCalled());
	expect(screen.getAllByRole('button', { name: '一時停止' })).toHaveLength(2);
	await fireEvent.click(screen.getAllByRole('button', { name: '一時停止' })[1]);
	expect(screen.getByRole('button', { name: '再生' })).toBeTruthy();

	const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	await fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
	await screen.findByRole('button', { name: 'ダウンロード' });
	// 書き出したら自動でダウンロードする
	expect(anchorClick).toHaveBeenCalledTimes(1);
	expect((anchorClick.mock.contexts[0] as HTMLAnchorElement).download).toBe('a_edited.wav');
	const args = exportExec.mock.calls[0][0] as string[];
	expect(args).toEqual(
		expect.arrayContaining(['-i', '/m0/source.wav', '-i', '/m1/source.wav', 'output.wav'])
	);
	// RNNoise は a.wav にだけかかり、b.wav は 10 秒の位置へずらして重ねる
	const stereo = 'aformat=sample_rates=48000:channel_layouts=stereo';
	expect(args[args.indexOf('-filter_complex') + 1]).toBe(
		`[0:a:0]arnndn=m=rnnoise.rnnn:mix=0.85,${stereo}[a0];[1:a:0]${stereo},adelay=10000:all=1[a1];` +
			'[a0][a1]amix=inputs=2:duration=longest:normalize=0[aout]'
	);
	expect(screen.getByText(/a_edited\.wav/)).toBeTruthy();

	// 失敗したら FFmpeg のログの末尾を添えて知らせ、インスタンスを作り直す
	exportExec.mockImplementationOnce(async (_args, log) => {
		log?.({ message: 'Error opening output file' });
		return 1;
	});
	await fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
	await screen.findByText(/FFmpegのログ: Error opening output file/);
	expect(terminate).toHaveBeenCalled();
	await waitFor(() =>
		expect(screen.getByRole<HTMLButtonElement>('button', { name: '書き出す' }).disabled).toBe(false)
	);
});

it('無音カットで区間を追加し、元に戻す・やり直し・キーボードで編集できる', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:media');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const { container } = render(Page);
	await fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: { files: [audioFile('talk.wav')] }
	});
	await screen.findByRole('button', { name: /音声1の区間: talk\.wav 0:00\.0〜0:10\.0/ });
	const clipButtons = () => screen.getAllByRole('button', { name: /^音声1の区間/ });

	// 無音（2〜4 秒、7 秒以降）を除いた 2 区間を、音声1の末尾（10 秒）から詰めて足す
	await fireEvent.click(screen.getByRole('button', { name: '無音カット' }));
	await screen.findByText('talk.wav を無音で分けて、2個の区間を追加しました');
	expect(clipButtons()).toHaveLength(3);
	expect(screen.getByRole('button', { name: /talk\.wav 0:10\.0〜0:12\.\d/ })).toBeTruthy();

	// 元に戻す・やり直し
	await fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
	expect(clipButtons()).toHaveLength(1);
	await fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
	expect(clipButtons()).toHaveLength(3);

	// 区間を選び、Ctrl+D で複製、フェードを設定、Delete で選択中を消す
	// 区間を選ぶ前から操作欄は同じ場所にあり、選ぶまでは使えない
	expect(screen.getByText('未選択')).toBeTruthy();
	expect((screen.getByLabelText('フェードイン') as HTMLSelectElement).disabled).toBe(true);
	// jsdom にはポインタのキャプチャがない
	HTMLElement.prototype.setPointerCapture = vi.fn();
	const first = screen.getByRole('button', { name: /talk\.wav 0:00\.0〜0:10\.0/ });
	await fireEvent.pointerDown(first, { button: 0 });
	await fireEvent.pointerUp(first);
	await fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
	expect(clipButtons()).toHaveLength(4);
	await fireEvent.change(screen.getByLabelText('フェードイン'), { target: { value: '1' } });
	expect((screen.getByLabelText('フェードイン') as HTMLSelectElement).value).toBe('1');
	await fireEvent.keyDown(window, { key: 'Delete' });
	expect(clipButtons()).toHaveLength(3);

	// ←/→ で再生位置を動かす（Shift で 1 秒）
	await fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true });
	await fireEvent.keyDown(window, { key: 'ArrowRight' });
	expect(screen.getByText(/再生位置 0:01\.1/)).toBeTruthy();

	// 全体の音量を揃えると、重ねた後に1回だけ loudnorm をかけて書き出す
	exportExec.mockResolvedValue(0);
	await fireEvent.click(screen.getByLabelText('全体の音量を揃える'));
	await fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
	await screen.findByRole('button', { name: 'ダウンロード' });
	const args = exportExec.mock.calls.at(-1)![0] as string[];
	expect(args[args.indexOf('-filter_complex') + 1]).toMatch(
		/amix=inputs=3:duration=longest:normalize=0,loudnorm=I=-16:TP=-1\.5:LRA=11,aformat=sample_rates=48000:channel_layouts=stereo\[aout\]$/
	);
});

it('詳細を続けて変えたときは最後の設定だけで作り、段階を選んだときはすぐ作る', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:media');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	const { container } = render(Page);
	await fireEvent.change(container.querySelector('input[type="file"]')!, {
		target: { files: [audioFile('a.wav')] }
	});
	await screen.findByRole('button', { name: /音声1の区間: a\.wav/ });
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([9]))));

	// 詳細の選択肢を続けて変えたときは、最後の変更から少し待って1回だけ作る
	const denoise = screen.getByLabelText('ノイズ低減');
	for (const value of ['low', 'medium', 'high'])
		await fireEvent.change(denoise, { target: { value } });
	await screen.findByText('処理済み', {}, { timeout: 3000 });
	expect(previewExec).toHaveBeenCalledTimes(1);
	const filterOf = (call: number) => {
		const args = previewExec.mock.calls[call][0] as string[];
		return args[args.indexOf('-af') + 1];
	};
	expect(filterOf(0)).toBe('afftdn=nr=24:nf=-50:tn=1');

	// 段階を選んだときは待たずにすぐ作る。「強」はノイズ低減・話し声強調（どちらも強）・低音カット（ゲートは含めない）
	await fireEvent.change(screen.getByLabelText('音の処理'), { target: { value: 'high' } });
	await vi.waitFor(() => expect(previewExec).toHaveBeenCalledTimes(2), { timeout: 500 });
	expect(filterOf(1)).toBe('highpass=f=80,afftdn=nr=24:nf=-50:tn=1,arnndn=m=rnnoise.rnnn:mix=1');

	// 倍率だけを変えても作り直さない（再生しながらかける）
	await fireEvent.change(screen.getByLabelText('音量'), { target: { value: '4' } });
	await new Promise((resolve) => setTimeout(resolve, 1000));
	expect(previewExec).toHaveBeenCalledTimes(2);
});

it('動画は映像と音声1に結んで置き、音だけを消して別の音声を当てて書き出せる', async () => {
	vi.stubGlobal(
		'URL',
		class extends URL {
			static createObjectURL = vi.fn(() => 'blob:media');
			static revokeObjectURL = vi.fn();
		}
	);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
	HTMLElement.prototype.setPointerCapture = vi.fn();
	exportExec.mockResolvedValue(0);
	const { container } = render(Page);
	const input = container.querySelector('input[type="file"]')!;
	await fireEvent.change(input, {
		target: { files: [new File([new Uint8Array(10)], 'clip.mp4', { type: 'video/mp4' })] }
	});
	await screen.findByRole('button', { name: /^映像の区間: clip\.mp4 0:00\.0〜0:10\.0/ });
	const sound = screen.getByRole('button', { name: /^音声1の区間: clip\.mp4/ });

	// 音だけを選んで消すと、映像は残る
	await fireEvent.pointerDown(sound, { button: 0 });
	await fireEvent.pointerUp(sound);
	await fireEvent.keyDown(window, { key: 'Delete' });
	expect(screen.queryByRole('button', { name: /^音声1の区間: clip\.mp4/ })).toBeNull();
	expect(screen.getByRole('button', { name: /^映像の区間: clip\.mp4/ })).toBeTruthy();

	// 別の音声を足すと、空いた音声1に置かれ、音声と動画を混ぜて書き出せる
	await fireEvent.change(input, { target: { files: [audioFile('voice.wav')] } });
	await screen.findByRole('button', { name: /^音声1の区間: voice\.wav 0:00\.0〜0:10\.0/ });
	await fireEvent.click(screen.getByRole('button', { name: '書き出す' }));
	await screen.findByRole('button', { name: 'ダウンロード' });
	const args = exportExec.mock.calls.at(-1)![0] as string[];
	// 映像は1本・先頭からなのでコピーし、音声は voice.wav だけ
	expect(args).toEqual(
		expect.arrayContaining(['-i', '/m0/source.mp4', '-map', '0:v:0', '-c:v', 'copy'])
	);
	expect(args.filter((a) => /^\/m\d+\/source\./.test(a))).toEqual([
		'/m0/source.mp4',
		expect.stringMatching(/^\/m\d+\/source\.wav$/)
	]);
	expect(args.at(-1)).toBe('output.mp4');
	expect(screen.getByText(/映像は元のまま/)).toBeTruthy();
});
