/**
 * ページの中で同時に鳴らすのは1つだけにする。再生を始めるものが claimPlayback() を呼ぶと、
 * それまで鳴っていたもの（素材の試聴・シーケンスのプレビュー）を止める
 */
let current: (() => void) | null = null;

/** これから鳴らす。前に鳴っていたものは stop で止める */
export function claimPlayback(stop: () => void): void {
	if (current && current !== stop) current();
	current = stop;
}

/** 止まったら呼ぶ（止まったものを、次の claimPlayback() で止め直さないため） */
export function releasePlayback(stop: () => void): void {
	if (current === stop) current = null;
}
