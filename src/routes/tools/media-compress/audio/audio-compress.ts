/**
 * 音声圧縮で FFmpeg に渡す引数の組み立てと、ログからの進捗の読み取り
 */
import { BITRATES, SAMPLE_RATES, type AudioCompressSettings, type AudioFormat } from './levels';

const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.oga', '.opus', '.wma'];

export const audioFileAccept = ['audio/*', ...AUDIO_EXTENSIONS].join(',');

export function isAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
	if (file.type.startsWith('audio/')) return true;
	if (file.type !== '' && file.type !== 'application/octet-stream') return false;
	const name = file.name.toLowerCase();
	return AUDIO_EXTENSIONS.some((extension) => name.endsWith(extension));
}

export const OUTPUT: Record<AudioFormat, { ext: string; mime: string; codec: string }> = {
	mp3: { ext: 'mp3', mime: 'audio/mpeg', codec: 'libmp3lame' },
	aac: { ext: 'm4a', mime: 'audio/mp4', codec: 'aac' }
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
	// -vn: カバー画像などの映像は含めない
	const args = ['-i', input, '-vn', '-c:a', OUTPUT[format].codec, '-b:a', `${bitrateKbps}k`];
	if (mono) args.push('-ac', '1');
	if (sampleRate !== null) args.push('-ar', String(sampleRate));
	args.push(output);
	return args;
}

function seconds(h: string, m: string, s: string): number {
	return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** 入力の情報のログ（"Duration: 00:03:21.12"）から長さ（秒）を読む */
export function parseDuration(message: string): number | null {
	const m = message.match(/Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
	return m ? seconds(m[1], m[2], m[3]) : null;
}

/** 変換中のログ（"time=00:01:02.50"）から処理済みの位置（秒）を読む */
export function parseTime(message: string): number | null {
	const m = message.match(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
	return m ? seconds(m[1], m[2], m[3]) : null;
}

export function outputName(name: string, format: AudioFormat): string {
	const base = name.replace(/\.[^.]+$/, '') || 'audio';
	return `${base}_compressed.${OUTPUT[format].ext}`;
}
