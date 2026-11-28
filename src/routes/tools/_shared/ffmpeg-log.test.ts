import { describe, expect, it } from 'vitest';
import { parseDuration, parseTime } from './ffmpeg-log';

describe('FFmpegのログ解析', () => {
	it('入力の長さと処理済みの位置を秒で読む', () => {
		expect(
			parseDuration('  Duration: 01:02:03.50, start: 0.000000, bitrate: 320 kb/s')
		).toBeCloseTo(3723.5);
		expect(parseTime('size=  512kB time=00:00:10.25 bitrate= 409.2kbits/s')).toBeCloseTo(10.25);
		expect(parseDuration('Stream #0:0: Audio: pcm_s16le')).toBeNull();
		expect(parseTime('time=N/A')).toBeNull();
	});
});
