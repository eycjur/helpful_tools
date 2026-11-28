/**
 * 音量のグラフ用のデータ。FFmpeg で音声を低いサンプルレートの 16bit PCM にし（チャンネルは混ぜない）、
 * 一定時間ごとの音量（0〜1）の列にする
 */

/** グラフに使う PCM のサンプルレート */
export const WAVE_SAMPLE_RATE = 8000;
/** 1秒あたりの点の数 */
export const PEAKS_PER_SECOND = 50;

/** チャンネル数が読めないときは2チャンネルにまとめる */
export function waveformChannels(channels: number | null): number {
	return channels !== null && channels >= 1 && channels <= 8 ? channels : 2;
}

export function waveformArgs(input: string, output: string, channels: number): string[] {
	return [
		'-hide_banner',
		'-i',
		input,
		'-vn',
		'-ac',
		String(channels),
		'-ar',
		String(WAVE_SAMPLE_RATE),
		'-f',
		's16le',
		output
	];
}

/** グラフの下端にする音量（dBFS）。これより小さい音は0として描く */
export const FLOOR_DB = -60;

/**
 * チャンネルが交互に並んだ 16bit リトルエンディアンの PCM から、PEAKS_PER_SECOND ごとの音量を 0〜1 で求める。
 * 最大振幅だと普通の音でもほぼ上限に張り付くため、平均的な大きさ（RMS）を dB にして FLOOR_DB〜0 dB を 0〜1 に割り当てる。
 * チャンネルを平均すると片側だけの音が小さく出るため、チャンネルごとに求めて大きいほうを使う
 */
export function computeLevels(pcm: Uint8Array, channels = 1): Float32Array {
	// Int16Array は2バイト境界から始める必要がある
	const aligned = pcm.byteOffset % 2 ? pcm.slice() : pcm;
	const samples = new Int16Array(
		aligned.buffer,
		aligned.byteOffset,
		Math.floor(aligned.byteLength / 2)
	);
	const frames = Math.floor(samples.length / channels);
	const size = WAVE_SAMPLE_RATE / PEAKS_PER_SECOND;
	const levels = new Float32Array(Math.ceil(frames / size));
	const sums = new Float64Array(channels);
	for (let i = 0; i < levels.length; i++) {
		sums.fill(0);
		const from = i * size;
		const end = Math.min(frames, from + size);
		for (let f = from; f < end; f++)
			for (let c = 0; c < channels; c++) {
				const v = samples[f * channels + c];
				sums[c] += v * v;
			}
		const rms = Math.sqrt(Math.max(...sums) / (end - from)) / 32768;
		const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
		levels[i] = Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
	}
	return levels;
}
