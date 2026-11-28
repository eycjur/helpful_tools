/**
 * 音声・動画編集（カット・結合・ノイズ軽減）で FFmpeg に渡す引数の組み立てと、入力の情報の読み取り
 */
import { parseDuration } from '../_shared/ffmpeg-log';

export type MediaKind = 'audio' | 'video';
export type AudioFormat = 'mp3' | 'm4a' | 'wav';
export type VideoFormat = 'mp4' | 'mov' | 'mkv' | 'webm' | 'avi';
export type NoiseMethod = 'none' | 'fft' | 'rnnoise' | 'both';
export type NoiseStrength = 'low' | 'medium' | 'high';

/** FFmpeg の仮想ファイルシステムに書き込む RNNoise のモデルの名前 */
export const RNNOISE_MODEL = 'rnnoise.rnnn';

export const NOISE_METHODS: Record<NoiseMethod, { label: string; note: string }> = {
	none: { label: 'なし', note: 'ノイズ軽減をしない' },
	fft: { label: '定常ノイズ', note: 'エアコン・ファン・サーッという音など、鳴り続ける音を減らす' },
	rnnoise: { label: '話し声', note: '話し声を聞き取りやすくする（RNNoise）。音楽には向かない' },
	both: { label: '両方', note: '定常ノイズを減らしてから話し声を聞き取りやすくする。少し重い' }
};

/** RNNoise のモデルが必要な方式か */
export function usesRnnoise(method: NoiseMethod): boolean {
	return method === 'rnnoise' || method === 'both';
}

export const NOISE_STRENGTHS: Record<NoiseStrength, string> = {
	low: '弱',
	medium: '中',
	high: '強'
};

/** afftdn の nr（減らす量 dB）と、arnndn の mix（処理後の音を混ぜる割合） */
const FFT_REDUCTION: Record<NoiseStrength, number> = { low: 6, medium: 12, high: 24 };
const RNNOISE_MIX: Record<NoiseStrength, number> = { low: 0.6, medium: 0.85, high: 1 };

export const AUDIO_OUTPUT: Record<
	AudioFormat,
	{ label: string; mime: string; codecArgs: string[] }
> = {
	mp3: { label: 'MP3', mime: 'audio/mpeg', codecArgs: ['-c:a', 'libmp3lame', '-b:a', '192k'] },
	m4a: { label: 'M4A（AAC）', mime: 'audio/mp4', codecArgs: ['-c:a', 'aac', '-b:a', '192k'] },
	wav: { label: 'WAV（無圧縮）', mime: 'audio/wav', codecArgs: ['-c:a', 'pcm_s16le'] }
};

type VideoOutput = {
	label: string;
	mime: string;
	videoArgs: string[];
	audioArgs: string[];
	/** 再エンコードせずにそのまま格納できる映像コーデック（FFmpeg のログの名前） */
	copyable: string[];
	extra: string[];
};

const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p'];
const AAC = ['-c:a', 'aac', '-b:a', '192k'];

export const VIDEO_OUTPUT: Record<VideoFormat, VideoOutput> = {
	mp4: {
		label: 'MP4（H.264 / AAC）',
		mime: 'video/mp4',
		videoArgs: H264,
		audioArgs: AAC,
		copyable: ['h264', 'hevc', 'av1', 'mpeg4'],
		extra: ['-movflags', '+faststart']
	},
	mov: {
		label: 'MOV（H.264 / AAC）',
		mime: 'video/quicktime',
		videoArgs: H264,
		audioArgs: AAC,
		copyable: ['h264', 'hevc', 'mpeg4', 'prores'],
		extra: ['-movflags', '+faststart']
	},
	mkv: {
		label: 'MKV（H.264 / AAC）',
		mime: 'video/x-matroska',
		videoArgs: H264,
		audioArgs: AAC,
		copyable: ['h264', 'hevc', 'av1', 'vp8', 'vp9', 'mpeg4'],
		extra: []
	},
	webm: {
		label: 'WebM（VP8 / Opus）',
		mime: 'video/webm',
		videoArgs: [
			'-c:v',
			'libvpx',
			'-deadline',
			'good',
			'-cpu-used',
			'4',
			'-crf',
			'10',
			'-b:v',
			'4M',
			'-pix_fmt',
			'yuv420p'
		],
		audioArgs: ['-c:a', 'libopus', '-b:a', '128k'],
		copyable: ['vp8', 'vp9', 'av1'],
		extra: []
	},
	avi: {
		label: 'AVI（MPEG-4 / MP3）',
		mime: 'video/x-msvideo',
		videoArgs: ['-c:v', 'mpeg4', '-q:v', '3'],
		audioArgs: ['-c:a', 'libmp3lame', '-b:a', '192k'],
		copyable: ['mpeg4'],
		extra: []
	}
};

/** FFmpeg の `-i` だけを実行したときのログから読んだ入力の情報 */
export type ProbeInfo = {
	/** 秒。読めなければ null */
	duration: number | null;
	hasAudio: boolean;
	/** カバー画像を除く最初の映像のコーデック */
	videoCodec: string | null;
	/** 回転を反映した表示上の大きさ */
	width: number | null;
	height: number | null;
	/** 映像のフレームレート */
	fps: number | null;
	/** 最初の音声のチャンネル数。読めなければ null */
	audioChannels: number | null;
};

const CHANNEL_LAYOUTS: Record<string, number> = {
	mono: 1,
	stereo: 2,
	'2.1': 3,
	'3.0': 3,
	quad: 4,
	'4.0': 4,
	'5.0': 5,
	'5.1': 6,
	'6.1': 7,
	'7.1': 8
};

/** "48000 Hz, stereo, fltp" や "48000 Hz, 3 channels, s16" からチャンネル数を読む */
function parseChannels(line: string): number | null {
	const m = line.match(/\d+ Hz, ([^,]+)/);
	if (!m) return null;
	const layout = m[1].trim().replace(/\(.*\)$/, '');
	const count = layout.match(/^(\d+) channels$/);
	if (count) return Number(count[1]);
	return CHANNEL_LAYOUTS[layout] ?? null;
}

export function parseProbe(log: string[]): ProbeInfo {
	const info: ProbeInfo = {
		duration: null,
		hasAudio: false,
		videoCodec: null,
		width: null,
		height: null,
		fps: null,
		audioChannels: null
	};
	let rotated = false;
	for (const line of log) {
		info.duration ??= parseDuration(line);
		if (/Stream #\d+:\d+.*: Audio: /.test(line)) {
			if (!info.hasAudio) info.audioChannels = parseChannels(line);
			info.hasAudio = true;
		}
		const v = line.match(/Stream #\d+:\d+.*: Video: (\w+)/);
		if (v && info.videoCodec === null && !line.includes('(attached pic)')) {
			info.videoCodec = v[1];
			const size = line.match(/, (\d{2,5})x(\d{2,5})/);
			if (size) {
				info.width = Number(size[1]);
				info.height = Number(size[2]);
			}
			const fps = line.match(/, (\d+(?:\.\d+)?) fps/);
			if (fps) info.fps = Number(fps[1]);
		}
		const r = line.match(/rotation of (-?\d+(?:\.\d+)?) degrees/);
		if (r && info.videoCodec !== null && Math.abs(Math.round(Number(r[1]))) % 180 === 90)
			rotated = true;
	}
	if (rotated && info.width !== null && info.height !== null)
		[info.width, info.height] = [info.height, info.width];
	return info;
}

export type NoiseSetting = { method: NoiseMethod; strength: NoiseStrength };

/** 音量の倍率の選択肢（FFmpeg の引数に使うため、この中の値だけを受け付ける） */
export const GAINS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

/** 書き出す1つの区間（素材の start〜end 秒）と、その素材のノイズ軽減・音量の設定 */
export type Segment = {
	input: string;
	start: number;
	end: number;
	probe: ProbeInfo;
	noise: NoiseSetting;
	gain: number;
};

export type OutputPlan =
	| { kind: 'audio'; format: AudioFormat }
	| { kind: 'video'; format: VideoFormat };

/** ノイズ軽減のフィルタ。値は選択肢の中のものだけを受け付ける（任意の文字列をフィルタに入れない） */
export function noiseFilter({ method, strength }: NoiseSetting): string {
	if (!Object.hasOwn(NOISE_STRENGTHS, strength)) throw new Error('無効な強さです');
	if (method === 'none') return 'anull';
	const fft = `afftdn=nr=${FFT_REDUCTION[strength]}:nf=-50:tn=1`;
	const rnnoise = `arnndn=m=${RNNOISE_MODEL}:mix=${RNNOISE_MIX[strength]}`;
	if (method === 'fft') return fft;
	if (method === 'rnnoise') return rnnoise;
	// 一定のノイズを先に除くと、RNNoise が話し声とそれ以外を分けやすくなる
	if (method === 'both') return `${fft},${rnnoise}`;
	throw new Error('無効なノイズ軽減の方式です');
}

/** ノイズ軽減の後に音量を変えるフィルタ */
export function audioFilter(noise: NoiseSetting, gain: number): string {
	if (!GAINS.includes(gain)) throw new Error('無効な音量です');
	const filter = noiseFilter(noise);
	if (gain === 1) return filter;
	return filter === 'anull' ? `volume=${gain}` : `${filter},volume=${gain}`;
}

function seconds(value: number): string {
	return value.toFixed(3);
}

/** 区間の終わりをファイルの長さに丸め、範囲を確かめる */
function checkedEnd(segment: Segment): number {
	const { start, probe } = segment;
	const end = probe.duration === null ? segment.end : Math.min(segment.end, probe.duration);
	if (!Number.isFinite(start) || start < 0) throw new Error('区間の開始位置が不正です');
	if (!Number.isFinite(end) || end <= start) throw new Error('区間の長さが0です');
	return end;
}

/**
 * 映像を再エンコードせずに残せるか（区間が1つで先頭から始まり、出力形式にそのまま入れられるコーデック）。
 * 途中から始めると、コピーした映像は直前のキーフレームから始まり音声とずれるため再エンコードする
 */
export function canCopyVideo(segments: Segment[], format: VideoFormat): boolean {
	const codec = segments[0]?.probe.videoCodec;
	return (
		segments.length === 1 &&
		segments[0].start === 0 &&
		codec !== null &&
		VIDEO_OUTPUT[format].copyable.includes(codec)
	);
}

function even(value: number): number {
	return Math.max(2, Math.round(value / 2) * 2);
}

/**
 * 区間ごとにカット（入力ごとの -ss / -t）してノイズ軽減をかけ、concat で結合する引数
 */
export function buildEditArgs(segments: Segment[], plan: OutputPlan, output: string): string[] {
	if (!segments.length) throw new Error('シーケンスが空です');
	const outputs: Record<string, unknown> = plan.kind === 'audio' ? AUDIO_OUTPUT : VIDEO_OUTPUT;
	if (!Object.hasOwn(outputs, plan.format)) throw new Error('無効な出力形式です');

	const args = ['-hide_banner'];
	const lengths: number[] = [];
	for (const segment of segments) {
		const end = checkedEnd(segment);
		lengths.push(end - segment.start);
		if (segment.start > 0) args.push('-ss', seconds(segment.start));
		args.push('-t', seconds(end - segment.start), '-i', segment.input);
	}
	const n = segments.length;
	const chains: string[] = [];
	/** 区間 i の音声（ノイズ軽減済み）のラベル */
	const audioOf = (i: number) => {
		chains.push(`[${i}:a:0]${audioFilter(segments[i].noise, segments[i].gain)}[a${i}]`);
		return `[a${i}]`;
	};

	if (plan.kind === 'audio') {
		if (segments.some((s) => !s.probe.hasAudio)) throw new Error('音声を含まない素材があります');
		const inputs = segments.map((_, i) => audioOf(i)).join('');
		chains.push(n > 1 ? `${inputs}concat=n=${n}:v=0:a=1[aout]` : `${inputs}anull[aout]`);
		args.push('-filter_complex', chains.join(';'), '-map', '[aout]', '-vn');
		args.push(...AUDIO_OUTPUT[plan.format].codecArgs, output);
		return args;
	}

	const out = VIDEO_OUTPUT[plan.format];
	if (segments.some((s) => s.probe.videoCodec === null))
		throw new Error('映像を含まない素材があります');

	if (canCopyVideo(segments, plan.format)) {
		args.push('-map', '0:v:0', '-c:v', 'copy');
		// MKV などの hev1 のまま MP4/MOV に入れると、Apple の環境で再生できないことがある
		if (segments[0].probe.videoCodec === 'hevc' && (plan.format === 'mp4' || plan.format === 'mov'))
			args.push('-tag:v', 'hvc1');
		if (segments[0].probe.hasAudio) {
			const label = audioOf(0);
			args.push('-filter_complex', chains.join(';'), '-map', label, ...out.audioArgs);
		} else {
			args.push('-an');
		}
		args.push(...out.extra, output);
		return args;
	}

	// 結合や形式の変換では映像を再エンコードする。大きさは1本目に揃え、余白は黒で埋める
	const first = segments[0].probe;
	if (first.width === null || first.height === null)
		throw new Error('映像の大きさを読み取れませんでした');
	const w = even(first.width);
	const h = even(first.height);
	// フレームレートの異なる映像を concat すると FFmpeg.wasm が止まるため、1本目に揃える
	const fps = first.fps !== null && first.fps > 0 && first.fps <= 240 ? first.fps : 30;
	const withAudio = segments.some((s) => s.probe.hasAudio);
	let concatInputs = '';
	segments.forEach((segment, i) => {
		chains.push(
			`[${i}:v:0]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}[v${i}]`
		);
		concatInputs += `[v${i}]`;
		if (!withAudio) return;
		if (segment.probe.hasAudio) {
			concatInputs += audioOf(i);
		} else {
			// 音声のない動画には同じ長さの無音を入れて、結合の前後で音と映像がずれないようにする
			chains.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${seconds(lengths[i])}[s${i}]`);
			concatInputs += `[s${i}]`;
		}
	});
	chains.push(
		`${concatInputs}concat=n=${n}:v=1:a=${withAudio ? 1 : 0}[vout]${withAudio ? '[aout]' : ''}`
	);
	args.push('-filter_complex', chains.join(';'), '-map', '[vout]');
	if (withAudio) args.push('-map', '[aout]', ...out.audioArgs);
	args.push(...out.videoArgs, ...out.extra, output);
	return args;
}

/** 素材のノイズ軽減・音量の変更を試聴するための、音声だけを MP3 にする引数 */
export function buildPreviewArgs(
	input: string,
	noise: NoiseSetting,
	gain: number,
	output: string
): string[] {
	return [
		'-hide_banner',
		'-i',
		input,
		'-vn',
		'-af',
		audioFilter(noise, gain),
		'-c:a',
		'libmp3lame',
		'-b:a',
		'128k',
		output
	];
}

export function outputName(name: string, format: AudioFormat | VideoFormat): string {
	const base = name.replace(/\.[^.]+$/, '') || 'media';
	return `${base}_edited.${format}`;
}

/** 最初のファイルの拡張子が出力形式にあればそれを、なければ既定の形式を選ぶ */
export function defaultFormat(kind: 'audio', name: string): AudioFormat;
export function defaultFormat(kind: 'video', name: string): VideoFormat;
export function defaultFormat(kind: MediaKind, name: string): AudioFormat | VideoFormat {
	const ext = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? '';
	const outputs = kind === 'audio' ? AUDIO_OUTPUT : VIDEO_OUTPUT;
	if (Object.hasOwn(outputs, ext)) return ext as AudioFormat | VideoFormat;
	return kind === 'audio' ? 'mp3' : 'mp4';
}

/** 秒を「分:秒.小数1桁」で表す */
export function formatTime(value: number | null): string {
	if (value === null || !Number.isFinite(value)) return '—';
	// 先に丸めて「0:60.0」のような表示を避ける
	const tenths = Math.round(value * 10);
	const minutes = Math.floor(tenths / 600);
	const rest = ((tenths - minutes * 600) / 10).toFixed(1).padStart(4, '0');
	return `${minutes}:${rest}`;
}
