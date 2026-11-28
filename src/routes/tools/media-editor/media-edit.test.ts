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
	noiseFilter,
	usesRnnoise,
	formatTime,
	outputName,
	parseProbe,
	type NoiseSetting,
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
const none: NoiseSetting = { method: 'none', strength: 'medium' };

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
		start,
		end,
		probe,
		audio: { ...DEFAULT_AUDIO, noise, gain },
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

describe('buildEditArgs（音声）', () => {
	it('区間ごとに -ss/-t でカットし、素材ごとのノイズ軽減をかけてから concat で結合する', () => {
		const args = buildEditArgs(
			[
				segment('/m0/source.wav', audioProbe, 1.5, 10, { method: 'rnnoise', strength: 'medium' }),
				segment('/m1/source.mp3', audioProbe, 0, 60, { method: 'fft', strength: 'high' })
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
			'/m0/source.wav',
			'-t',
			'60.000',
			'-i',
			'/m1/source.mp3'
		]);
		expect(filterOf(args)).toBe(
			'[0:a:0]arnndn=m=rnnoise.rnnn:mix=0.85[a0];[1:a:0]afftdn=nr=24:nf=-50:tn=1[a1];[a0][a1]concat=n=2:v=0:a=1[aout]'
		);
		expect(args.slice(-5)).toEqual(['-c:a', 'libmp3lame', '-b:a', '192k', 'output.mp3']);
	});

	it('終了は素材の長さに丸め、長さ0の区間・選択肢にない値は拒否する', () => {
		const args = buildEditArgs(
			[segment('in.wav', audioProbe, 50, 99)],
			{ kind: 'audio', format: 'wav' },
			'output.wav'
		);
		expect(args).toEqual(expect.arrayContaining(['-t', '10.000', 'pcm_s16le']));
		expect(filterOf(args)).toBe('[0:a:0]anull[a0];[a0]anull[aout]');
		expect(() =>
			buildEditArgs([segment('in.wav', audioProbe, 5, 5)], { kind: 'audio', format: 'mp3' }, 'o')
		).toThrow('長さが0');
		expect(() =>
			// @ts-expect-error 不正な形式
			buildEditArgs([segment('in.wav', audioProbe)], { kind: 'audio', format: 'exe' }, 'o')
		).toThrow('無効な出力形式');
		expect(() =>
			buildEditArgs(
				// @ts-expect-error 不正なノイズ軽減
				[segment('in.wav', audioProbe, 0, 10, { method: 'x', strength: 'low' })],
				{ kind: 'audio', format: 'mp3' },
				'o'
			)
		).toThrow('無効なノイズ軽減');
	});
});

describe('buildEditArgs（動画）', () => {
	it('1本を先頭から使い、同じコーデックを入れられる形式なら映像はコピーし、音声だけ処理する', () => {
		const segments = [segment('in.mp4', videoProbe, 0, 20, { method: 'fft', strength: 'low' })];
		expect(canCopyVideo(segments, 'mkv')).toBe(true);
		// 途中から始めるとキーフレームの位置で音声とずれるため、コピーしない
		expect(canCopyVideo([segment('in.mp4', videoProbe, 2)], 'mkv')).toBe(false);
		expect(buildEditArgs(segments, { kind: 'video', format: 'mkv' }, 'output.mkv')).toEqual([
			'-hide_banner',
			'-t',
			'20.000',
			'-i',
			'in.mp4',
			'-map',
			'0:v:0',
			'-c:v',
			'copy',
			'-filter_complex',
			'[0:a:0]afftdn=nr=6:nf=-50:tn=1[a0]',
			'-map',
			'[a0]',
			'-c:a',
			'aac',
			'-b:a',
			'192k',
			'output.mkv'
		]);
	});

	it('HEVC を MP4 にコピーするときは hvc1 のタグを付ける。WebM に H.264 は入れられないため再エンコードする', () => {
		const hevc = buildEditArgs(
			[segment('in.mkv', { ...videoProbe, videoCodec: 'hevc' })],
			{ kind: 'video', format: 'mp4' },
			'o.mp4'
		);
		expect(hevc).toEqual(expect.arrayContaining(['-c:v', 'copy', '-tag:v', 'hvc1']));
		const segments = [segment('in.mp4', videoProbe)];
		expect(canCopyVideo(segments, 'webm')).toBe(false);
		const args = buildEditArgs(segments, { kind: 'video', format: 'webm' }, 'output.webm');
		expect(args).toEqual(expect.arrayContaining(['libvpx', 'libopus']));
		expect(filterOf(args)).toContain('[v0][a0]concat=n=1:v=1:a=1[vout][aout]');
	});

	it('結合では1本目の大きさ（偶数）とフレームレートに揃え、音声のない動画には同じ長さの無音を入れる', () => {
		const args = buildEditArgs(
			[
				segment('a.mp4', { ...videoProbe, width: 1279, height: 721, fps: 25 }),
				segment('b.mov', { ...videoProbe, hasAudio: false, duration: 12 }, 2, 40)
			],
			{ kind: 'video', format: 'mp4' },
			'output.mp4'
		);
		const filter = filterOf(args);
		expect(filter).toContain(
			'[0:v:0]scale=1280:722:force_original_aspect_ratio=decrease,pad=1280:722:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25[v0]'
		);
		expect(filter).toContain('anullsrc=r=48000:cl=stereo,atrim=duration=10.000[s1]');
		expect(filter).toContain('[v0][a0][v1][s1]concat=n=2:v=1:a=1[vout][aout]');
		expect(args).toEqual(expect.arrayContaining(['libx264', '-movflags', '+faststart']));
		expect(args.at(-1)).toBe('output.mp4');
	});

	it('どれも音声がなければ音声なしで書き出す', () => {
		const silent = { ...videoProbe, hasAudio: false };
		const args = buildEditArgs(
			[segment('a.mp4', silent), segment('b.mp4', silent)],
			{ kind: 'video', format: 'avi' },
			'output.avi'
		);
		expect(filterOf(args)).toMatch(/concat=n=2:v=1:a=0\[vout\]$/);
		expect(args).not.toContain('[aout]');
		expect(args).toEqual(expect.arrayContaining(['mpeg4']));
	});
});

describe('noiseFilter', () => {
	it('両方を選ぶと afftdn の後に arnndn をかけ、どちらも RNNoise のモデルが必要か判定できる', () => {
		expect(noiseFilter({ method: 'both', strength: 'high' })).toBe(
			'afftdn=nr=24:nf=-50:tn=1,arnndn=m=rnnoise.rnnn:mix=1'
		);
		expect(usesRnnoise('both')).toBe(true);
		expect(usesRnnoise('rnnoise')).toBe(true);
		expect(usesRnnoise('fft')).toBe(false);
	});
});

describe('audioFilter', () => {
	it('ノイズ軽減の後に音量を変え、選択肢にない倍率は拒否する', () => {
		expect(audioFilter(audio({}))).toBe('anull');
		expect(audioFilter(audio({ gain: 2 }))).toBe('volume=2');
		expect(audioFilter(audio({ noise: { method: 'fft', strength: 'low' }, gain: 0.5 }))).toBe(
			'afftdn=nr=6:nf=-50:tn=1,volume=0.5'
		);
		// 低音カット → ノイズ軽減 → 倍率 の順
		expect(
			audioFilter(audio({ noise: { method: 'fft', strength: 'low' }, gain: 2, highpass: true }))
		).toBe('highpass=f=80,afftdn=nr=6:nf=-50:tn=1,volume=2');
		expect(audioFilter(audio({ gain: 16 }))).toBe('volume=16');
		expect(() => audioFilter(audio({ gain: 3 }))).toThrow('無効な音量');
		const args = buildEditArgs(
			[segment('a.wav', audioProbe, 0, 10, none, 4), segment('b.wav', audioProbe)],
			{ kind: 'audio', format: 'mp3' },
			'o.mp3'
		);
		expect(args[args.indexOf('-filter_complex') + 1]).toBe(
			'[0:a:0]volume=4[a0];[1:a:0]anull[a1];[a0][a1]concat=n=2:v=0:a=1[aout]'
		);
	});
});

describe('フェードと映像の向き', () => {
	it('区間ごとにフェードをかけ、長すぎるフェードは区間に収める', () => {
		const args = buildEditArgs(
			[
				segment('a.wav', audioProbe, 0, 10, none, 1, { fadeIn: 1, fadeOut: 2 }),
				segment('b.wav', audioProbe, 0, 1, none, 1, { fadeIn: 2, fadeOut: 2 })
			],
			{ kind: 'audio', format: 'mp3' },
			'o.mp3'
		);
		expect(filterOf(args)).toBe(
			'[0:a:0]afade=t=in:st=0:d=1.000,afade=t=out:st=8.000:d=2.000[a0];[1:a:0]afade=t=in:st=0:d=0.500,afade=t=out:st=0.500:d=0.500[a1];[a0][a1]concat=n=2:v=0:a=1[aout]'
		);
		expect(() =>
			buildEditArgs(
				[segment('a.wav', audioProbe, 0, 10, none, 1, { fadeIn: 3 })],
				{ kind: 'audio', format: 'mp3' },
				'o.mp3'
			)
		).toThrow('無効なフェード');
	});

	it('回転・反転・フェードがあれば映像はコピーせず、回転後の大きさに揃える', () => {
		const rotated = segment('a.mp4', videoProbe, 0, 30, none, 1, {
			video: { rotate: 90, flip: true },
			fadeOut: 1
		});
		expect(canCopyVideo([rotated], 'mp4')).toBe(false);
		expect(canCopyVideo([segment('a.mp4', videoProbe, 0, 30, none, 1, { fadeIn: 1 })], 'mp4')).toBe(
			false
		);
		const filter = filterOf(buildEditArgs([rotated], { kind: 'video', format: 'mp4' }, 'o.mp4'));
		expect(filter).toContain(
			'[0:v:0]transpose=1,hflip,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,fade=t=out:st=29.000:d=1.000[v0]'
		);
		expect(filter).toContain('[0:a:0]afade=t=out:st=29.000:d=1.000[a0]');
	});
});

describe('全体の音量を揃える', () => {
	const norm = 'loudnorm=I=-16:TP=-1.5:LRA=11,aformat=sample_rates=48000:channel_layouts=stereo';

	it('結合した後の全体に1回だけ loudnorm をかける', () => {
		const audioArgs = buildEditArgs(
			[segment('a.wav', audioProbe, 0, 10, none, 2), segment('b.wav', audioProbe)],
			{ kind: 'audio', format: 'mp3', normalize: true },
			'o.mp3'
		);
		expect(filterOf(audioArgs)).toBe(
			`[0:a:0]volume=2[a0];[1:a:0]anull[a1];[a0][a1]concat=n=2:v=0:a=1,${norm}[aout]`
		);
		const videoArgs = buildEditArgs(
			[segment('a.mp4', videoProbe), segment('b.mp4', videoProbe)],
			{ kind: 'video', format: 'mp4', normalize: true },
			'o.mp4'
		);
		expect(filterOf(videoArgs)).toContain(`concat=n=2:v=1:a=1[vout][acat];[acat]${norm}[aout]`);
		expect(videoArgs).toEqual(expect.arrayContaining(['-map', '[aout]']));
	});

	it('映像をコピーするときも音声だけに揃える処理をかける', () => {
		const args = buildEditArgs(
			[segment('a.mp4', videoProbe)],
			{ kind: 'video', format: 'mp4', normalize: true },
			'o.mp4'
		);
		expect(args).toEqual(expect.arrayContaining(['-c:v', 'copy', '-map', '[aout]']));
		expect(filterOf(args)).toBe(`[0:a:0]anull[a0];[a0]${norm}[aout]`);
	});
});

describe('音の処理の段階', () => {
	it('段階は詳細の設定一式で、どれとも違えばカスタム', () => {
		expect(processingLevelOf(DEFAULT_AUDIO)).toBe('none');
		const high = PROCESSING_LEVELS.high;
		const strong = audio({ noise: high.noise, highpass: high.highpass, gate: high.gate });
		expect(processingLevelOf(strong)).toBe('high');
		expect(processingLevelOf({ ...strong, gate: false })).toBe('custom');
		// ノイズ軽減なしなら、強さの違いは段階の判定に関係しない
		expect(processingLevelOf(audio({ noise: { method: 'none', strength: 'high' } }))).toBe('none');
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
		expect(
			buildPreviewArgs(
				'/m0/source.mp4',
				audio({ noise: { method: 'fft', strength: 'medium' } }),
				'p.mp3'
			)
		).toEqual([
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
