/**
 * 再生中の音に音量の倍率をかける。<audio>/<video> の volume は 1 までなので、1 を超えて増幅できるよう
 * 要素の音を Web Audio の GainNode に通す。要素は一度 Web Audio につなぐと外せないため、倍率が 1 のままの要素はつながない
 */
const nodes = new WeakMap<HTMLMediaElement, GainNode>();
let context: AudioContext | null = null;

export function setPlaybackGain(el: HTMLMediaElement, gain: number): void {
	if (typeof AudioContext === 'undefined') return;
	let node = nodes.get(el);
	if (!node) {
		if (gain === 1) return;
		context ??= new AudioContext();
		node = context.createGain();
		context.createMediaElementSource(el).connect(node).connect(context.destination);
		nodes.set(el, node);
		node.gain.value = gain;
	} else if (context) {
		// 再生中に段差で変えるとプチッと鳴るため、短くなめらかに変える
		node.gain.setTargetAtTime(gain, context.currentTime, 0.01);
	}
	resumePlayback();
}

/**
 * 自動再生の制限で止まっている AudioContext を動かす。Safari はクリックなどの操作の中で同期的に呼ばないと
 * 動かないため、再生ボタンの処理の最初（await の前）でも呼ぶ
 */
export function resumePlayback(): void {
	const state = context?.state as string | undefined;
	if (context && (state === 'suspended' || state === 'interrupted'))
		context.resume().catch((err) => console.warn('音声の再生を始められませんでした', err));
}
