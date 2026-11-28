import { expect, it } from 'vitest';
import { isAudioFile } from './audio-file';

it('MIMEタイプか拡張子で音声と判定する', () => {
	expect(isAudioFile({ name: 'a.bin', type: 'audio/x-m4a' })).toBe(true);
	expect(isAudioFile({ name: 'voice.OPUS', type: '' })).toBe(true);
	expect(isAudioFile({ name: 'a.mp3', type: 'text/plain' })).toBe(false);
	expect(isAudioFile({ name: 'a.AIFF', type: '' })).toBe(true);
	expect(isAudioFile({ name: 'a.amr', type: 'application/octet-stream' })).toBe(true);
});
