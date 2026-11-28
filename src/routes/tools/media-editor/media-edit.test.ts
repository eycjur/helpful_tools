import { describe, expect, it } from 'vitest';
import {
	buildEditArgs,
	audioFilter,
	buildPreviewArgs,
	canCopyVideo,
	DEFAULT_AUDIO,
	DEFAULT_VIDEO,
	defaultFormat,
	fitFades,
	parseSilences,
	PROCESSING_LEVELS,
	processingLevelOf,
	soundRanges,
	type AudioSetting,
	usesRnnoise,
	formatTime,
	outputName,
	parseProbe,
	type ProbeInfo,
	type Segment
} from './media-edit';

const audioProbe: ProbeInfo = {
	duration: 60,
	hasAudio: true,
	videoCodec: null,
	width: null,
	height: null,
	fps: null,
	audioChannels: 2
};
const videoProbe: ProbeInfo = {
	duration: 30,
	hasAudio: true,
	videoCodec: 'h264',
	width: 1920,
	height: 1080,
	fps: 30,
	audioChannels: 2
};
/** 区間のノイズ低減・話し声強調の設定 */
type Noise = Pick<AudioSetting, 'denoise' | 'voice'>;
const none: Noise = { denoise: 'off', voice: 'off' };

function segment(
	input: string,
	probe: ProbeInfo,
	start = 0,
	end = probe.duration ?? 10,
	noise = none,
	gain = 1,
	extra: Partial<Segment> = {}
): Segment {
	return {
		input,
		at: 0,
		start,
		end,
		probe,
		audio: { ...DEFAULT_AUDIO, ...noise, gain },
		video: DEFAULT_VIDEO,
		fadeIn: 0,
		fadeOut: 0,
		...extra
	};
}

const audio = (setting: Partial<AudioSetting>): AudioSetting => ({ ...DEFAULT_AUDIO, ...setting });

function filterOf(args: string[]): string {
	return args[args.indexOf('-filter_complex') + 1];
}

describe('parseProbe', () => {
	it('長さ・音声の有無・映像のコーデックと回転後の大きさを読む', () => {
		const info = parseProbe([
			"Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'input0.mp4':",
			'  Duration: 00:01:05.50, start: 0.000000, bitrate: 8000 kb/s',
			'  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080, 7800 kb/s, 30 fps',
			'    Side data:',
			'      displaymatrix: rotation of -90.00 degrees',
			'  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 192 kb/s',
			'At least one output file must be specified'
		]);
		expect(info).toEqual({
			duration: 65.5,
			hasAudio: true,
			videoCodec: 'h264',
			width: 1080,
			height: 1920,
			fps: 30,
			audioChannels: 2
		});
	});

	it('音声ファイルのカバー画像は映像として扱わない', () => {
		const info = parseProbe([
			'  Duration: 00:03:00.00, start: 0.025057, bitrate: 320 kb/s',
			'  Stream #0:0: Audio: mp3, 44100 Hz, stereo, fltp, 320 kb/s',
			'  Stream #0:1: Video: mjpeg (Baseline), yuvj420p(pc), 500x500, 90k tbr (attached pic)'
		]);
		expect(info).toMatchObject({
			duration: 180,
			hasAudio: true,
			videoCodec: null,
			audioChannels: 2
		});
		expect(
			parseProbe(['  Stream #0:0: Audio: aac (LC), 48000 Hz, 5.1(side), fltp, 384 kb/s'])
				.audioChannels
		).toBe(6);
		expect(
			parseProbe(['  Stream #0:0: Audio: pcm_s16le, 44100 Hz, 3 channels, s16']).audioChannels
		).toBe(3);
	});
});

const STEREO = 'aformat=sample_rates=48000:channel_layouts=stereo';

describe('buildEditArgs（音声だけ）', () => {
	it('区間ごとに -ss/-t でカットして処理し、開始時刻へずらしてから重ねる', () => {
		const args = buildEditArgs(
			[],
			[
				segment('/m0/a.wav', audioProbe, 1.5, 10, { denoise: 'off', voice: 'medium' }),
				segment('/m1/b.mp3', audioProbe, 0, 60, { denoise: 'high', voice: 'off' }, 4, { at: 2.5 })
			],
			{ kind: 'audio', format: 'mp3' },
			'output.mp3'
		);
		expect(args.slice(0, 11)).toEqual([
			'-hide_banner',
			'-ss',
			'1.500',
			'-t',
			'8.500',
			'-i',
			'/m0/a.wav',
			'-t',
			'60.000',
			'-i',
			'/m1/b.mp3'
		]);
		expect(filterOf(args)).toBe(
			`[0:a:0]arnndn=m=rnnoise.rnnn:mix=0.85,${STEREO}[a0];` +
				`[1:a:0]afftdn=nr=24:nf=-50:tn=1,volume=4,${STEREO},adelay=2500:all=1[a1];` +
				'[a0][a1]amix=inputs=2:duration=longest:normalize=0[aout]'
		);
		expect(args.slice(-5)).toEqual(['-c:a', 'libmp3lame', '-b:a', '192k', 'output.mp3']);
	});

	it('終了は素材の長さに丸め、長さ0の区間・選択肢にない値は拒否する', () => {
		const args = buildEditArgs(
			[],
			[segment('in.wav', audioProbe, 50, 99)],
			{ kind: 'audio', format: 'wav' },
			'output.wav'
		);
		expect(args).toEqual(expect.arrayContaining(['-t', '10.000', 'pcm_s16le']));
		expect(filterOf(args)).toBe(`[0:a:0]${STEREO}[a0];[a0]anull[aout]`);
		expect(() =>
			buildEditArgs(
				[],
				[segment('in.wav', audioProbe, 5, 5)],
				{ kind: 'audio', format: 'mp3' },
				'o'
			)
		).toThrow('長さが0');
		expect(() =>
			// @ts-expect-error 不正な形式
			buildEditArgs([], [segment('in.wav', audioProbe)], { kind: 'audio', format: 'exe' }, 'o')
		).toThrow('無効な出力形式');
		expect(() =>
			buildEditArgs(
				[],
				// @ts-expect-error 不正な強さ
				[segment('in.wav', audioProbe, 0, 10, { denoise: 'x', voice: 'off' })],
				{ kind: 'audio', format: 'mp3' },
				'o'
			)
		).toThrow('無効な強さ');
		expect(() => buildEditArgs([], [], { kind: 'audio', format: 'mp3' }, 'o')).toThrow('空');
	});
});

describe('buildEditArgs（動画）', () => {
	it('映像が1本で先頭から始まり、音声がはみ出さなければ映像はコピーし、音声だけ作る', () => {
		const video = [segment('v.mp4', videoProbe, 0, 20)];
		const audio = [segment('v.mp4', videoProbe, 0, 20, { denoise: 'low', voice: 'off' })];
		expect(canCopyVideo(video, audio, 'mkv')).toBe(true);
		// 途中から始める・後ろへずらす・音声がはみ出すときはコピーしない
		expect(canCopyVideo([segment('v.mp4', videoProbe, 2)], [], 'mkv')).toBe(false);
		expect(canCopyVideo([segment('v.mp4', videoProbe, 0, 20, none, 1, { at: 1 })], [], 'mkv')).toBe(
			false
		);
		expect(
			canCopyVideo(video, [segment('b.wav', audioProbe, 0, 5, none, 1, { at: 18 })], 'mkv')
		).toBe(false);
		const args = buildEditArgs(video, audio, { kind: 'video', format: 'mkv' }, 'output.mkv');
		expect(args).toEqual([
			'-hide_banner',
			'-t',
			'20.000',
			'-i',
			'v.mp4',
			'-t',
			'20.000',
			'-i',
			'v.mp4',
			'-map',
			'0:v:0',
			'-c:v',
			'copy',
			'-filter_complex',
			`[1:a:0]afftdn=nr=6:nf=-50:tn=1,${STEREO}[a0];[a0]anull[aout]`,
			'-map',
			'[aout]',
			'-c:a',
			'aac',
			'-b:a',
			'192k',
			'output.mkv'
		]);
	});

	it('HEVC を MP4 にコピーするときは hvc1 のタグを付け、音声がなければ -an にする', () => {
		const hevc = buildEditArgs(
			[segment('in.mkv', { ...videoProbe, videoCodec: 'hevc' })],
			[],
			{ kind: 'video', format: 'mp4' },
			'o.mp4'
		);
		expect(hevc).toEqual(expect.arrayContaining(['-c:v', 'copy', '-tag:v', 'hvc1', '-an']));
	});

	it('映像は時刻順に並べて間を黒で埋め、最初の区間の大きさとフレームレートに揃える', () => {
		const args = buildEditArgs(
			[
				segment('b.mov', { ...videoProbe, duration: 12 }, 2, 12, none, 1, { at: 13 }),
				segment('a.mp4', { ...videoProbe, width: 1279, height: 721, fps: 25 }, 0, 10)
			],
			[segment('bgm.wav', audioProbe, 0, 30, none, 1, { at: 1 })],
			{ kind: 'video', format: 'mp4' },
			'output.mp4'
		);
		const filter = filterOf(args);
		// 入力は映像を時刻順（a.mp4 → b.mov）、その後に音声
		expect(args.filter((a) => /\.(mp4|mov|wav)$/.test(a)).slice(0, 3)).toEqual([
			'a.mp4',
			'b.mov',
			'bgm.wav'
		]);
		expect(filter).toContain(
			'[0:v:0]scale=1280:722:force_original_aspect_ratio=decrease,pad=1280:722:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,format=yuv420p[v0]'
		);
		// 10〜13 秒の間と、映像の終わり（23 秒）から音声の終わり（31 秒）までを黒で埋める
		expect(filter).toContain('color=c=black:s=1280x722:r=25:d=3.000,format=yuv420p,setsar=1[g1]');
		expect(filter).toContain('color=c=black:s=1280x722:r=25:d=8.000,format=yuv420p,setsar=1[g3]');
		expect(filter).toContain('[v0][g1][v1][g3]concat=n=4:v=1:a=0[vout]');
		expect(filter).toContain(`[2:a:0]${STEREO},adelay=1000:all=1[a0]`);
		expect(args).toEqual(expect.arrayContaining(['libx264', '-movflags', '+faststart', '[aout]']));
		expect(args.at(-1)).toBe('output.mp4');
	});

	it('回転・反転・フェードがあれば映像はコピーせず、回転後の大きさに揃える', () => {
		const rotated = segment('a.mp4', videoProbe, 0, 30, none, 1, {
			video: { rotate: 90, flip: true },
			fadeOut: 1
		});
		expect(canCopyVideo([rotated], [], 'mp4')).toBe(false);
		const filter = filterOf(
			buildEditArgs([rotated], [], { kind: 'video', format: 'mp4' }, 'o.mp4')
		);
		expect(filter).toBe(
			'[0:v:0]transpose=1,hflip,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p,fade=t=out:st=29.000:d=1.000[v0];[v0]null[vout]'
		);
	});

	it('フェードは区間ごとにかけ、長すぎるフェードは区間に収める', () => {
		const args = buildEditArgs(
			[],
			[
				segment('a.wav', audioProbe, 0, 10, none, 1, { fadeIn: 1, fadeOut: 2 }),
				segment('b.wav', audioProbe, 0, 1, none, 1, { at: 10, fadeIn: 2, fadeOut: 2 })
			],
			{ kind: 'audio', format: 'mp3' },
			'o.mp3'
		);
		expect(filterOf(args)).toContain(
			`[0:a:0]afade=t=in:st=0:d=1.000,afade=t=out:st=8.000:d=2.000,${STEREO}[a0]`
		);
		expect(filterOf(args)).toContain(
			`[1:a:0]afade=t=in:st=0:d=0.500,afade=t=out:st=0.500:d=0.500,${STEREO},adelay=10000:all=1[a1]`
		);
		expect(() =>
			buildEditArgs(
				[],
				[segment('a.wav', audioProbe, 0, 10, none, 1, { fadeIn: 3 })],
				{ kind: 'audio', format: 'mp3' },
				'o.mp3'
			)
		).toThrow('無効なフェード');
	});

	it('全体の音量を揃えるときは、重ねた後に1回だけ loudnorm をかける', () => {
		const norm = 'loudnorm=I=-16:TP=-1.5:LRA=11,aformat=sample_rates=48000:channel_layouts=stereo';
		const args = buildEditArgs(
			[segment('a.mp4', videoProbe)],
			[segment('a.mp4', videoProbe), segment('b.wav', audioProbe, 0, 5, none, 1, { at: 3 })],
			{ kind: 'video', format: 'mp4', normalize: true },
			'o.mp4'
		);
		expect(filterOf(args)).toContain(
			`[a0][a1]amix=inputs=2:duration=longest:normalize=0,${norm}[aout]`
		);
	});
});

describe('ノイズ低減と話し声強調', () => {
	it('それぞれの強さで afftdn の後に arnndn をかけ、話し声強調があるときだけ RNNoise のモデルを使う', () => {
		expect(audioFilter(audio({ denoise: 'high', voice: 'low' }))).toBe(
			'afftdn=nr=24:nf=-50:tn=1,arnndn=m=rnnoise.rnnn:mix=0.6'
		);
		expect(audioFilter(audio({ denoise: 'off', voice: 'high' }))).toBe(
			'arnndn=m=rnnoise.rnnn:mix=1'
		);
		expect(usesRnnoise({ voice: 'medium' })).toBe(true);
		expect(usesRnnoise({ voice: 'off' })).toBe(false);
	});
});

describe('audioFilter', () => {
	it('ノイズ軽減の後に音量を変え、選択肢にない倍率は拒否する', () => {
		expect(audioFilter(audio({}))).toBe('anull');
		expect(audioFilter(audio({ gain: 2 }))).toBe('volume=2');
		expect(audioFilter(audio({ denoise: 'low', gain: 0.5 }))).toBe(
			'afftdn=nr=6:nf=-50:tn=1,volume=0.5'
		);
		// 低音カット → ノイズ軽減 → 倍率 の順
		expect(audioFilter(audio({ denoise: 'low', gain: 2, highpass: true }))).toBe(
			'highpass=f=80,afftdn=nr=6:nf=-50:tn=1,volume=2'
		);
		expect(audioFilter(audio({ gain: 16 }))).toBe('volume=16');
		expect(() => audioFilter(audio({ gain: 3 }))).toThrow('無効な音量');
	});
});

describe('音の処理の段階', () => {
	it('段階は詳細の設定一式で、どれとも違えばカスタム。ゲートはどの段階にも含めない', () => {
		expect(processingLevelOf(DEFAULT_AUDIO)).toBe('none');
		const { denoise, voice, highpass } = PROCESSING_LEVELS.high;
		const strong = audio({ denoise, voice, highpass });
		expect(processingLevelOf(strong)).toBe('high');
		expect(processingLevelOf({ ...strong, gate: true })).toBe('custom');
		expect(processingLevelOf({ ...strong, voice: 'low' })).toBe('custom');
		// 倍率は段階に含めない
		expect(processingLevelOf({ ...strong, gain: 4 })).toBe('high');
	});

	it('ゲートはノイズ軽減の後・倍率の前にかけ、試聴用の音には倍率を含めない', () => {
		expect(audioFilter(audio({ gate: true, gain: 2 }))).toBe(
			'agate=threshold=0.01:ratio=10:range=0.03:attack=5:release=250,volume=2'
		);
		const args = buildPreviewArgs('in.wav', audio({ highpass: true, gain: 8 }), 'p.mp3');
		expect(args[args.indexOf('-af') + 1]).toBe('highpass=f=80');
	});
});

describe('fitFades', () => {
	it('イン・アウトの合計が区間より長ければ、比率を保って区間の長さに縮める', () => {
		expect(fitFades(1, 2, 10)).toEqual([1, 2]);
		expect(fitFades(2, 2, 2)).toEqual([1, 1]);
		expect(fitFades(1, 0, 0.5)).toEqual([0.5, 0]);
	});
});

describe('無音の検出', () => {
	it('silencedetect のログから無音を読み、音のある区間を余白付きで返す', () => {
		const silences = parseSilences(
			[
				'[silencedetect @ 0x1] silence_start: -0.01',
				'[silencedetect @ 0x1] silence_end: 1.5 | silence_duration: 1.51',
				'[silencedetect @ 0x1] silence_start: 4',
				'[silencedetect @ 0x1] silence_end: 4.2 | silence_duration: 0.2',
				'[silencedetect @ 0x1] silence_start: 8'
			],
			10
		);
		expect(silences).toEqual([
			{ start: 0, end: 1.5 },
			{ start: 4, end: 4.2 },
			{ start: 8, end: 10 }
		]);
		// 余白 0.15 秒で 4.0〜4.2 の無音の前後が重なるため、1つにまとめる
		const ranges = soundRanges(silences, 10);
		expect(ranges).toHaveLength(1);
		expect(ranges[0].start).toBeCloseTo(1.35);
		expect(ranges[0].end).toBeCloseTo(8.15);
		expect(soundRanges([{ start: 0, end: 10 }], 10)).toEqual([]);
		expect(soundRanges([], 10)).toEqual([{ start: 0, end: 10 }]);
	});
});

describe('buildPreviewArgs', () => {
	it('素材の音声だけにノイズ軽減をかけて MP3 にする', () => {
		expect(buildPreviewArgs('/m0/source.mp4', audio({ denoise: 'medium' }), 'p.mp3')).toEqual([
			'-hide_banner',
			'-i',
			'/m0/source.mp4',
			'-vn',
			'-af',
			'afftdn=nr=12:nf=-50:tn=1',
			'-c:a',
			'libmp3lame',
			'-b:a',
			'128k',
			'p.mp3'
		]);
	});
});

describe('defaultFormat / outputName / formatTime', () => {
	it('元の拡張子が出力形式にあればそれを選ぶ', () => {
		expect(defaultFormat('video', 'clip.MOV')).toBe('mov');
		expect(defaultFormat('video', 'clip.flv')).toBe('mp4');
		expect(defaultFormat('audio', 'rec.wav')).toBe('wav');
		expect(defaultFormat('audio', 'rec.flac')).toBe('mp3');
		expect(outputName('clip.mov', 'webm')).toBe('clip_edited.webm');
	});

	it('秒を分:秒で表示し、繰り上がりで60秒にならない', () => {
		expect(formatTime(65.25)).toBe('1:05.3');
		expect(formatTime(59.96)).toBe('1:00.0');
		expect(formatTime(null)).toBe('—');
	});
});
