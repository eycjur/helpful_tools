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

/** 選択肢の名前と、開いたリストにだけ出す補足 */
export const NOISE_METHODS: Record<NoiseMethod, { label: string; description: string }> = {
	none: { label: 'なし', description: 'ノイズ軽減をしない' },
	fft: { label: 'ノイズ低減', description: 'エアコン・ファンなど鳴り続ける音を減らす' },
	rnnoise: { label: '話し声強調', description: '声以外の音を減らす。音楽には向かない' },
	both: { label: 'ノイズ低減＋話し声強調', description: '鳴り続ける音を減らしてから声を強調する' }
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

/** 音量の倍率の選択肢（2倍刻み＝約6 dBずつ。FFmpeg の引数に使うため、この中の値だけを受け付ける） */
export const GAINS = [0.25, 0.5, 1, 2, 4, 8, 16];
/** フェードの長さ（秒）の選択肢 */
export const FADES = [0, 0.5, 1, 2];
export type Rotation = 0 | 90 | 180 | 270;
export const ROTATIONS: Rotation[] = [0, 90, 180, 270];

/** 素材ごとの音の処理。ハイパス → ノイズ軽減 → ゲート → 倍率 の順にかける */
export type AudioSetting = {
	noise: NoiseSetting;
	gain: number;
	/** 80 Hz 未満の低い音（空調・机の振動など）を切る */
	highpass: boolean;
	/** 話し声の合間など、小さな音だけの部分をさらに下げる（ノイズゲート） */
	gate: boolean;
};

/** 素材ごとの映像の向き */
export type VideoSetting = { rotate: Rotation; flip: boolean };

export const DEFAULT_AUDIO: AudioSetting = {
	noise: { method: 'none', strength: 'medium' },
	gain: 1,
	highpass: false,
	gate: false
};
export const DEFAULT_VIDEO: VideoSetting = { rotate: 0, flip: false };

/** 音の処理のまとめた段階。詳細（ノイズ軽減・強さ・低音カット）を一式で決める */
export type ProcessingLevel = 'none' | 'low' | 'medium' | 'high';

export const PROCESSING_LEVELS: Record<
	ProcessingLevel,
	{ label: string; description: string; noise: NoiseSetting; highpass: boolean; gate: boolean }
> = {
	// description は開いたリストにだけ出す、処理の内容の補足
	none: {
		label: 'なし',
		description: '処理しない',
		noise: { method: 'none', strength: 'medium' },
		highpass: false,
		gate: false
	},
	low: {
		label: '弱',
		description: 'ノイズ低減',
		noise: { method: 'fft', strength: 'low' },
		highpass: false,
		gate: false
	},
	medium: {
		label: '中',
		description: 'ノイズ低減・話し声強調・低音カット（話し声向け）',
		noise: { method: 'both', strength: 'medium' },
		highpass: true,
		gate: false
	},
	high: {
		label: '強',
		description: '中＋合間の雑音除去。声が不自然になることがある',
		noise: { method: 'both', strength: 'high' },
		highpass: true,
		gate: true
	}
};

/** 詳細の設定がどの段階に当たるか。どれとも違えば custom */
export function processingLevelOf(audio: AudioSetting): ProcessingLevel | 'custom' {
	for (const [key, level] of Object.entries(PROCESSING_LEVELS) as [
		ProcessingLevel,
		(typeof PROCESSING_LEVELS)[ProcessingLevel]
	][]) {
		const sameNoise =
			level.noise.method === audio.noise.method &&
			(level.noise.method === 'none' || level.noise.strength === audio.noise.strength);
		if (sameNoise && level.highpass === audio.highpass && level.gate === audio.gate) return key;
	}
	return 'custom';
}

/** 書き出す1つの区間（素材の start〜end 秒）と、その素材・区間の設定 */
export type Segment = {
	input: string;
	start: number;
	end: number;
	probe: ProbeInfo;
	audio: AudioSetting;
	video: VideoSetting;
	fadeIn: number;
	fadeOut: number;
};

/** 書き出しの設定。normalize なら結合した後の全体の音量を一定の大きさ（-16 LUFS）に揃える */
export type OutputPlan =
	| { kind: 'audio'; format: AudioFormat; normalize?: boolean }
	| { kind: 'video'; format: VideoFormat; normalize?: boolean };

/**
 * loudnorm は 192 kHz で出力するため 48 kHz に戻す。チャンネル数の違う素材を結合すると途中で配置が変わり、
 * 指定しないと FFmpeg がフィルタを組み直せずに失敗するため、ステレオに揃える（5.1ch などはステレオになる）
 */
const NORMALIZE = 'loudnorm=I=-16:TP=-1.5:LRA=11,aformat=sample_rates=48000:channel_layouts=stereo';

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

/** 素材の音の処理のフィルタ（倍率も含む）。処理しないなら anull */
export function audioFilter(setting: AudioSetting): string {
	if (!GAINS.includes(setting.gain)) throw new Error('無効な音量です');
	const filters: string[] = [];
	if (setting.highpass) filters.push('highpass=f=80');
	const noise = noiseFilter(setting.noise);
	if (noise !== 'anull') filters.push(noise);
	// -40 dB ほどより小さい部分を、さらに約 30 dB 下げる（話し声の立ち上がりを削らないよう短く開く）
	if (setting.gate) filters.push('agate=threshold=0.01:ratio=10:range=0.03:attack=5:release=250');
	if (setting.gain !== 1) filters.push(`volume=${setting.gain}`);
	return filters.length ? filters.join(',') : 'anull';
}

/** 映像の向きを直すフィルタ（回転は時計回り）。直さないなら null */
export function orientFilter({ rotate, flip }: VideoSetting): string | null {
	if (!ROTATIONS.includes(rotate)) throw new Error('無効な回転です');
	const filters: string[] = [];
	if (rotate === 90) filters.push('transpose=1');
	if (rotate === 180) filters.push('hflip', 'vflip');
	if (rotate === 270) filters.push('transpose=2');
	if (flip) filters.push('hflip');
	return filters.length ? filters.join(',') : null;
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

/** フェードを区間に収める（イン・アウト合わせて区間より長ければ、比率を保って縮める）。プレビュー・表示でも使う */
export function fitFades(fadeIn: number, fadeOut: number, length: number): [number, number] {
	const total = fadeIn + fadeOut;
	const scale = total > length ? length / total : 1;
	return [fadeIn * scale, fadeOut * scale];
}

/** フェードの長さを選択肢から確かめ、区間に収める */
function fadeLengths(segment: Segment, length: number): [number, number] {
	if (!FADES.includes(segment.fadeIn) || !FADES.includes(segment.fadeOut))
		throw new Error('無効なフェードの長さです');
	return fitFades(segment.fadeIn, segment.fadeOut, length);
}

/** フェードのフィルタ（音声は afade、映像は fade）。かけないなら空 */
function fadeFilters(name: 'afade' | 'fade', fadeIn: number, fadeOut: number, length: number) {
	const filters: string[] = [];
	if (fadeIn > 0) filters.push(`${name}=t=in:st=0:d=${seconds(fadeIn)}`);
	if (fadeOut > 0)
		filters.push(`${name}=t=out:st=${seconds(length - fadeOut)}:d=${seconds(fadeOut)}`);
	return filters;
}

/**
 * 映像を再エンコードせずに残せるか（区間が1つで先頭から始まり、出力形式にそのまま入れられるコーデックで、
 * 向きの変更・フェードがない）。途中から始めると、コピーした映像は直前のキーフレームから始まり音声とずれるため再エンコードする
 */
export function canCopyVideo(segments: Segment[], format: VideoFormat): boolean {
	const first = segments[0];
	const codec = first?.probe.videoCodec;
	return (
		segments.length === 1 &&
		first.start === 0 &&
		first.fadeIn === 0 &&
		first.fadeOut === 0 &&
		orientFilter(first.video) === null &&
		codec !== null &&
		VIDEO_OUTPUT[format].copyable.includes(codec)
	);
}

function even(value: number): number {
	return Math.max(2, Math.round(value / 2) * 2);
}

/**
 * 区間ごとにカット（入力ごとの -ss / -t）して音の処理・フェードをかけ、concat で結合する引数
 */
export function buildEditArgs(segments: Segment[], plan: OutputPlan, output: string): string[] {
	if (!segments.length) throw new Error('シーケンスが空です');
	const outputs: Record<string, unknown> = plan.kind === 'audio' ? AUDIO_OUTPUT : VIDEO_OUTPUT;
	if (!Object.hasOwn(outputs, plan.format)) throw new Error('無効な出力形式です');

	const args = ['-hide_banner'];
	const lengths: number[] = [];
	const fades: [number, number][] = [];
	for (const segment of segments) {
		const end = checkedEnd(segment);
		const length = end - segment.start;
		lengths.push(length);
		fades.push(fadeLengths(segment, length));
		if (segment.start > 0) args.push('-ss', seconds(segment.start));
		args.push('-t', seconds(length), '-i', segment.input);
	}
	const n = segments.length;
	const chains: string[] = [];
	/** 区間 i の音声（処理・フェード済み）のラベル */
	const audioOf = (i: number) => {
		const filters = [
			audioFilter(segments[i].audio),
			...fadeFilters('afade', ...fades[i], lengths[i])
		].filter((f, j, all) => f !== 'anull' || all.length === 1);
		chains.push(`[${i}:a:0]${filters.join(',')}[a${i}]`);
		return `[a${i}]`;
	};

	if (plan.kind === 'audio') {
		if (segments.some((s) => !s.probe.hasAudio)) throw new Error('音声を含まない素材があります');
		const inputs = segments.map((_, i) => audioOf(i)).join('');
		const joined = n > 1 ? `concat=n=${n}:v=0:a=1` : 'anull';
		chains.push(`${inputs}${joined}${plan.normalize ? `,${NORMALIZE}` : ''}[aout]`);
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
			if (plan.normalize) chains.push(`${label}${NORMALIZE}[aout]`);
			const mapped = plan.normalize ? '[aout]' : label;
			args.push('-filter_complex', chains.join(';'), '-map', mapped, ...out.audioArgs);
		} else {
			args.push('-an');
		}
		args.push(...out.extra, output);
		return args;
	}

	// 結合や形式の変換では映像を再エンコードする。大きさは1本目（向きを直した後）に揃え、余白は黒で埋める
	const first = segments[0];
	if (first.probe.width === null || first.probe.height === null)
		throw new Error('映像の大きさを読み取れませんでした');
	const sideways = first.video.rotate === 90 || first.video.rotate === 270;
	const w = even(sideways ? first.probe.height : first.probe.width);
	const h = even(sideways ? first.probe.width : first.probe.height);
	// フレームレートの異なる映像を concat すると FFmpeg.wasm が止まるため、1本目に揃える
	const fps =
		first.probe.fps !== null && first.probe.fps > 0 && first.probe.fps <= 240
			? first.probe.fps
			: 30;
	const withAudio = segments.some((s) => s.probe.hasAudio);
	let concatInputs = '';
	segments.forEach((segment, i) => {
		const filters = [
			orientFilter(segment.video),
			`scale=${w}:${h}:force_original_aspect_ratio=decrease`,
			`pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`,
			'setsar=1',
			`fps=${fps}`,
			...fadeFilters('fade', ...fades[i], lengths[i])
		].filter((f) => f !== null);
		chains.push(`[${i}:v:0]${filters.join(',')}[v${i}]`);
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
		`${concatInputs}concat=n=${n}:v=1:a=${withAudio ? 1 : 0}[vout]${withAudio ? (plan.normalize ? '[acat]' : '[aout]') : ''}`
	);
	if (withAudio && plan.normalize) chains.push(`[acat]${NORMALIZE}[aout]`);
	args.push('-filter_complex', chains.join(';'), '-map', '[vout]');
	if (withAudio) args.push('-map', '[aout]', ...out.audioArgs);
	args.push(...out.videoArgs, ...out.extra, output);
	return args;
}

/**
 * 素材の音の処理を試聴するための、音声だけを MP3 にする引数。倍率は再生時にかけるため含めない
 * （倍率を変えるたびに作り直さずに済む）
 */
export function buildPreviewArgs(input: string, audio: AudioSetting, output: string): string[] {
	return [
		'-hide_banner',
		'-i',
		input,
		'-vn',
		'-af',
		audioFilter({ ...audio, gain: 1 }),
		'-c:a',
		'libmp3lame',
		'-b:a',
		'128k',
		output
	];
}

/** 無音とみなす音量と長さ */
export const SILENCE_DB = -40;
export const SILENCE_SECONDS = 0.5;

export function silenceArgs(input: string): string[] {
	return [
		'-hide_banner',
		'-i',
		input,
		'-vn',
		'-af',
		`silencedetect=noise=${SILENCE_DB}dB:d=${SILENCE_SECONDS}`,
		'-f',
		'null',
		'-'
	];
}

/** silencedetect のログ（"silence_start: 1.5" / "silence_end: 3.2 | ..."）から無音の区間を読む */
export function parseSilences(log: string[], duration: number): { start: number; end: number }[] {
	const silences: { start: number; end: number }[] = [];
	let start: number | null = null;
	for (const line of log) {
		const s = line.match(/silence_start: (-?\d+(?:\.\d+)?)/);
		if (s) start = Math.max(0, Number(s[1]));
		const e = line.match(/silence_end: (\d+(?:\.\d+)?)/);
		if (e && start !== null) {
			silences.push({ start, end: Math.min(duration, Number(e[1])) });
			start = null;
		}
	}
	// 最後まで無音のまま終わった
	if (start !== null) silences.push({ start, end: duration });
	return silences;
}

/**
 * 無音の区間を除いた、音のある区間。前後に少し余白（pad 秒）を残し、短すぎる区間は捨てる
 */
export function soundRanges(
	silences: { start: number; end: number }[],
	duration: number,
	pad = 0.15,
	minLength = 0.3
): { start: number; end: number }[] {
	const ranges: { start: number; end: number }[] = [];
	let cursor = 0;
	for (const silence of [...silences, { start: duration, end: duration }]) {
		const start = Math.max(0, cursor - pad);
		const end = Math.min(duration, silence.start + pad);
		if (end - start >= minLength) ranges.push({ start, end });
		cursor = silence.end;
	}
	// 余白で重なった区間はまとめる
	return ranges.reduce<{ start: number; end: number }[]>((merged, range) => {
		const last = merged.at(-1);
		if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
		else merged.push({ ...range });
		return merged;
	}, []);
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
