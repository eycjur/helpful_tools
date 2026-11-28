import { describe, expect, it } from 'vitest';
import {
	buildEditArgs,
	audioFilter,
	buildPreviewArgs,
	canCopyVideo,
	defaultFormat,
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
	gain = 1
): Segment {
	return { input, start, end, probe, noise, gain };
}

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
		expect(audioFilter(none, 1)).toBe('anull');
		expect(audioFilter(none, 2)).toBe('volume=2');
		expect(audioFilter({ method: 'fft', strength: 'low' }, 0.5)).toBe(
			'afftdn=nr=6:nf=-50:tn=1,volume=0.5'
		);
		expect(() => audioFilter(none, 10)).toThrow('無効な音量');
		const args = buildEditArgs(
			[segment('a.wav', audioProbe, 0, 10, none, 3), segment('b.wav', audioProbe)],
			{ kind: 'audio', format: 'mp3' },
			'o.mp3'
		);
		expect(args[args.indexOf('-filter_complex') + 1]).toBe(
			'[0:a:0]volume=3[a0];[1:a:0]anull[a1];[a0][a1]concat=n=2:v=0:a=1[aout]'
		);
	});
});

describe('buildPreviewArgs', () => {
	it('素材の音声だけにノイズ軽減をかけて MP3 にする', () => {
		expect(
			buildPreviewArgs('/m0/source.mp4', { method: 'fft', strength: 'medium' }, 1, 'p.mp3')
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
