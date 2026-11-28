import { afterEach, expect, it, vi } from 'vitest';
import { loadFfmpegCore } from '../_shared/ffmpeg-core';
import { FfmpegRunner } from './ffmpeg-runner';

const { instances } = vi.hoisted(() => ({
	instances: [] as { mount: ReturnType<typeof vi.fn> }[]
}));
vi.mock('../_shared/ffmpeg-core', () => ({ loadFfmpegCore: vi.fn() }));
vi.mock('@ffmpeg/ffmpeg', () => ({
	FFmpeg: class {
		on = vi.fn();
		createDir = vi.fn().mockResolvedValue(true);
		mount = vi.fn().mockResolvedValue(true);
		unmount = vi.fn().mockResolvedValue(true);
		deleteDir = vi.fn().mockResolvedValue(true);
		exec = vi.fn().mockResolvedValue(0);
		terminate = vi.fn();
		constructor() {
			instances.push(this);
		}
	}
}));

afterEach(() => {
	instances.length = 0;
	vi.clearAllMocks();
});

it('FFmpeg の読み込み中に中止すると、処理を始めずに失敗させる', async () => {
	let finish = () => {};
	vi.mocked(loadFfmpegCore).mockImplementationOnce(
		() => new Promise<void>((resolve) => (finish = resolve))
	);
	const runner = new FfmpegRunner(new AbortController().signal);
	const task = vi.fn();
	const running = runner.run(task);
	await vi.waitFor(() => expect(loadFfmpegCore).toHaveBeenCalled());
	runner.cancel();
	finish();
	await expect(running).rejects.toThrow('中止しました');
	expect(task).not.toHaveBeenCalled();
	// 次の処理は読み込み済みのインスタンスで動く
	await expect(runner.run(async () => 'ok')).resolves.toBe('ok');
});

it('マウントは同じインスタンスでは使い回し、作り直したら改めてマウントする', async () => {
	vi.mocked(loadFfmpegCore).mockResolvedValue(undefined);
	const runner = new FfmpegRunner(new AbortController().signal);
	const file = new File(['x'], 'my clip:1.mp4');
	const path = await runner.run((ctx) => ctx.mount(3, file));
	expect(path).toBe('/m3/source.mp4');
	await runner.run((ctx) => ctx.mount(3, file));
	expect(instances[0].mount).toHaveBeenCalledTimes(1);

	// 失敗した処理の後はインスタンスを捨てる
	await expect(
		runner.run(async () => {
			throw new Error('broken');
		})
	).rejects.toThrow('broken');
	await runner.run((ctx) => ctx.mount(3, file));
	expect(instances).toHaveLength(2);
	expect(instances[1].mount).toHaveBeenCalledTimes(1);

	await runner.release(3);
	await runner.run((ctx) => ctx.mount(3, file));
	expect(instances[1].mount).toHaveBeenCalledTimes(2);
});

it('キューで待つ間に中止した処理は始めない。release は FFmpeg を読み込まない', async () => {
	let finish = () => {};
	vi.mocked(loadFfmpegCore).mockImplementationOnce(
		() => new Promise<void>((resolve) => (finish = resolve))
	);
	const runner = new FfmpegRunner(new AbortController().signal);
	await runner.release(1);
	expect(loadFfmpegCore).not.toHaveBeenCalled();

	const preload = runner.preload();
	const task = vi.fn();
	const queued = runner.run(task);
	runner.cancel();
	finish();
	await expect(preload).rejects.toThrow('中止しました');
	await expect(queued).rejects.toThrow('中止しました');
	expect(task).not.toHaveBeenCalled();
});
