/** テストで使う素材と区間を作る */
import { DEFAULT_VIDEO, type AudioSetting, type ProbeInfo } from './media-edit';
import type { Clip } from './sequence';
import type { Material } from './types';

export const RNNOISE_AUDIO: AudioSetting = {
	denoise: 'off',
	voice: 'medium',
	gain: 1,
	highpass: false,
	gate: false
};

export const VIDEO_PROBE: ProbeInfo = {
	duration: 5,
	hasAudio: true,
	videoCodec: 'h264',
	width: 320,
	height: 240,
	fps: 30,
	audioChannels: 2
};

export function makeMaterial(overrides: Partial<Material> = {}): Material {
	return {
		id: 1,
		file: new File([], 'a.mp4'),
		url: 'blob:video',
		probe: VIDEO_PROBE,
		error: '',
		levels: null,
		audio: RNNOISE_AUDIO,
		video: DEFAULT_VIDEO,
		preview: { url: 'blob:processed', audio: RNNOISE_AUDIO, levels: null },
		previewing: false,
		previewError: '',
		detecting: false,
		...overrides
	};
}

export function makeClip(overrides: Partial<Clip> = {}): Clip {
	return {
		id: 1,
		materialId: 1,
		track: 'audio1',
		at: 0,
		start: 0,
		end: 4,
		fadeIn: 0,
		fadeOut: 0,
		link: null,
		...overrides
	};
}
