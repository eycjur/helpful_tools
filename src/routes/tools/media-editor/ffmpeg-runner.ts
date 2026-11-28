/**
 * FFmpeg.wasm の1つのインスタンスで、処理を1つずつ順に実行する。
 * 素材は WORKERFS で読み取り専用にマウントし、メモリへコピーしない。
 * 処理が失敗・中止されたら、WASM の状態が壊れている可能性があるためインスタンスを捨て、次の処理で読み込み直す
 */
import type { FFFSType, FFmpeg } from '@ffmpeg/ffmpeg';
import { loadFfmpegCore } from '../_shared/ffmpeg-core';

export type RunContext = {
	/** 素材をマウントし、FFmpeg から読めるパスを返す */
	mount(id: number, file: File): Promise<string>;
	/** 実行し、終了コードを返す。onLog には実行中のログを渡す */
	exec(args: string[], onLog?: (message: string) => void): Promise<number>;
	readFile(path: string): Promise<Uint8Array>;
	writeFile(path: string, data: Uint8Array): Promise<void>;
	deleteFile(path: string): Promise<void>;
};

export class FfmpegRunner {
	#ffmpeg: FFmpeg | null = null;
	#loading: Promise<FFmpeg> | null = null;
	#queue: Promise<unknown> = Promise.resolve();
	/** マウントはインスタンスごとに記録する（作り直したインスタンスに古い記録を持ち込まない） */
	#mounted = new WeakMap<FFmpeg, Map<number, string>>();
	/** cancel() のたびに進める。読み込み中に中止された処理を見分けるために使う */
	#epoch = 0;
	#listener: ((message: string) => void) | null = null;
	#signal: AbortSignal;

	constructor(signal: AbortSignal) {
		this.#signal = signal;
	}

	#instance(): Promise<FFmpeg> {
		if (this.#ffmpeg) return Promise.resolve(this.#ffmpeg);
		this.#loading ??= (async () => {
			const { FFmpeg } = await import('@ffmpeg/ffmpeg');
			this.#signal.throwIfAborted();
			const instance = new FFmpeg();
			instance.on('log', ({ message }) => this.#listener?.(message));
			try {
				await loadFfmpegCore(instance, this.#signal);
			} catch (err) {
				instance.terminate();
				throw err;
			}
			// 読み込み中に dispose された場合は Worker を残さない
			if (this.#signal.aborted) {
				instance.terminate();
				this.#signal.throwIfAborted();
			}
			this.#ffmpeg = instance;
			return instance;
		})().finally(() => {
			this.#loading = null;
		});
		return this.#loading;
	}

	#discard() {
		this.#ffmpeg?.terminate();
		this.#ffmpeg = null;
	}

	#mountsOf(ffmpeg: FFmpeg): Map<number, string> {
		let mounts = this.#mounted.get(ffmpeg);
		if (!mounts) this.#mounted.set(ffmpeg, (mounts = new Map()));
		return mounts;
	}

	/** 前の処理が終わってから task を実行する。待つ間や FFmpeg の読み込み中に cancel() されたら始めない */
	run<T>(task: (context: RunContext) => Promise<T>): Promise<T> {
		// 頼まれた時点の番号と比べる（キューで待つ間の中止も見逃さない）
		const epoch = this.#epoch;
		const result = this.#queue.then(async () => {
			this.#signal.throwIfAborted();
			if (epoch !== this.#epoch) throw new Error('中止しました');
			const ffmpeg = await this.#instance();
			if (epoch !== this.#epoch) throw new Error('中止しました');
			const mounts = this.#mountsOf(ffmpeg);
			const context: RunContext = {
				mount: async (id, file) => {
					const known = mounts.get(id);
					if (known) return known;
					const dir = `/m${id}`;
					// FFmpeg が拡張子以外の文字で迷わないよう、中身はそのままで名前だけ付け替える
					const name = `source${file.name.match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? ''}`;
					await ffmpeg.createDir(dir);
					await ffmpeg.mount('WORKERFS' as FFFSType, { files: [new File([file], name)] }, dir);
					const path = `${dir}/${name}`;
					mounts.set(id, path);
					return path;
				},
				exec: async (args, onLog) => {
					this.#listener = onLog ?? null;
					try {
						return await ffmpeg.exec(args);
					} finally {
						this.#listener = null;
					}
				},
				readFile: async (path) => {
					const data = await ffmpeg.readFile(path);
					if (!(data instanceof Uint8Array))
						throw new Error('FFmpegから予期しない出力が返されました');
					return data;
				},
				writeFile: async (path, data) => {
					await ffmpeg.writeFile(path, data);
				},
				deleteFile: async (path) => {
					await ffmpeg.deleteFile(path).catch(() => {});
				}
			};
			try {
				return await task(context);
			} catch (err) {
				if (this.#ffmpeg === ffmpeg) this.#discard();
				throw err;
			}
		});
		this.#queue = result.catch(() => {});
		return result;
	}

	/** FFmpeg を読み込んでおく（読み込みの失敗はそのまま返す） */
	preload(): Promise<void> {
		return this.run(async () => {});
	}

	/**
	 * 削除した素材のマウントを外す（File への参照を残さない）。FFmpeg が読み込まれていなければ何もせず、
	 * 読み込みも始めない。外せなくても、動いているインスタンスは捨てない
	 */
	release(id: number): Promise<void> {
		const result = this.#queue.then(async () => {
			const ffmpeg = this.#ffmpeg;
			const mounts = ffmpeg && this.#mounted.get(ffmpeg);
			if (!ffmpeg || !mounts?.has(id)) return;
			mounts.delete(id);
			await ffmpeg.unmount(`/m${id}`).catch(() => {});
			await ffmpeg.deleteDir(`/m${id}`).catch(() => {});
		});
		this.#queue = result.catch(() => {});
		return result;
	}

	/**
	 * 実行中の処理を止める。実行中の task は失敗として終わり、次の task では読み込み直す。
	 * FFmpeg の読み込み中なら、読み込みの後で task を始めずに失敗させる
	 */
	cancel() {
		this.#epoch++;
		this.#discard();
	}

	dispose() {
		this.#discard();
	}
}
