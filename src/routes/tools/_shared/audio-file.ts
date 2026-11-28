/** 音声ファイルの判定（MIMEタイプが空のときは拡張子で判定する） */
const AUDIO_EXTENSIONS = [
	'.mp3',
	'.m4a',
	'.aac',
	'.wav',
	'.flac',
	'.ogg',
	'.oga',
	'.opus',
	'.wma',
	'.weba',
	'.mka',
	'.aif',
	'.aiff',
	'.aifc',
	'.caf',
	'.amr',
	'.ac3',
	'.mp2'
];

export const audioFileAccept = ['audio/*', ...AUDIO_EXTENSIONS].join(',');

export function isAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
	if (file.type.startsWith('audio/')) return true;
	if (file.type !== '' && file.type !== 'application/octet-stream') return false;
	const name = file.name.toLowerCase();
	return AUDIO_EXTENSIONS.some((extension) => name.endsWith(extension));
}
