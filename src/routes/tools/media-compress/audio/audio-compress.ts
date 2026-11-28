/**
 * 音声圧縮で FFmpeg に渡す引数の組み立て
 */
import { BITRATES, SAMPLE_RATES, type AudioCompressSettings, type AudioFormat } from './levels';

export const OUTPUT: Record<AudioFormat, { ext: string; mime: string; codec: string }> = {
	mp3: { ext: 'mp3', mime: 'audio/mpeg', codec: 'libmp3lame' },
	aac: { ext: 'm4a', mime: 'audio/mp4', codec: 'aac' },
	opus: { ext: 'opus', mime: 'audio/ogg', codec: 'libopus' }
};

/** FFmpeg の引数。値は選択肢の中のものだけを受け付ける（任意の文字列を引数に入れない） */
export function buildArgs(
	input: string,
	output: string,
	settings: AudioCompressSettings
): string[] {
	const { format, bitrateKbps, mono, sampleRate } = settings;
	if (!Object.hasOwn(OUTPUT, format)) throw new Error('無効な出力形式です');
	if (!BITRATES.includes(bitrateKbps)) throw new Error('無効なビットレートです');
	if (sampleRate !== null && !SAMPLE_RATES.includes(sampleRate))
		throw new Error('無効なサンプルレートです');
	// libopus が受け付けるのは 8/12/16/24/48 kHz。選択肢のうち使えるのは 48 kHz だけ
	if (format === 'opus' && sampleRate !== null && sampleRate !== 48000)
		throw new Error('Opusのサンプルレートは48 kHzか「元のまま」だけ指定できます');
	// -vn: カバー画像などの映像は含めない
	const args = ['-i', input, '-vn', '-c:a', OUTPUT[format].codec, '-b:a', `${bitrateKbps}k`];
	if (mono) args.push('-ac', '1');
	if (sampleRate !== null) args.push('-ar', String(sampleRate));
	args.push(output);
	return args;
}

export function outputName(name: string, format: AudioFormat): string {
	const base = name.replace(/\.[^.]+$/, '') || 'audio';
	return `${base}_compressed.${OUTPUT[format].ext}`;
}
