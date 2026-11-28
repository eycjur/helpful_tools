/**
 * シーケンス（1本のトラック）の操作。区間は素材への参照（素材の start〜end 秒）として持ち、
 * 分割・移動・トリム・削除は配列を作り直す純粋関数で行う（元のファイルには触らない）
 */

export type Clip = { id: number; materialId: number; start: number; end: number };

/** これより短い区間は作らない（秒） */
export const MIN_CLIP_LENGTH = 0.1;

export function clipLength(clip: Clip): number {
	return clip.end - clip.start;
}

export function totalLength(clips: Clip[]): number {
	return clips.reduce((sum, clip) => sum + clipLength(clip), 0);
}

/** 各区間がシーケンス上で始まる時刻 */
export function clipOffsets(clips: Clip[]): number[] {
	const offsets: number[] = [];
	let t = 0;
	for (const clip of clips) {
		offsets.push(t);
		t += clipLength(clip);
	}
	return offsets;
}

/** シーケンス上の時刻 t を含む区間と、その区間内での素材の時刻。範囲外なら null */
export function locate(clips: Clip[], t: number): { index: number; sourceTime: number } | null {
	let offset = 0;
	for (const [index, clip] of clips.entries()) {
		const length = clipLength(clip);
		// 最後の区間だけは終端ちょうども含める（末尾に再生位置を置けるように）
		if (t < offset + length || (index === clips.length - 1 && t <= offset + length))
			return t < offset ? null : { index, sourceTime: clip.start + (t - offset) };
		offset += length;
	}
	return null;
}

/** 時刻 t で区間を2つに分ける。分けた結果が短すぎる位置では何もしない */
export function splitAt(clips: Clip[], t: number, newId: number): Clip[] {
	const found = locate(clips, t);
	if (!found) return clips;
	const clip = clips[found.index];
	const at = found.sourceTime;
	if (at - clip.start < MIN_CLIP_LENGTH || clip.end - at < MIN_CLIP_LENGTH) return clips;
	return [
		...clips.slice(0, found.index),
		{ ...clip, end: at },
		{ ...clip, id: newId, start: at },
		...clips.slice(found.index + 1)
	];
}

/** from の区間を、移動前の並びで to の位置（0〜length）の前に入れる */
export function moveClip(clips: Clip[], from: number, to: number): Clip[] {
	if (from < 0 || from >= clips.length) return clips;
	const target = Math.max(0, Math.min(clips.length, to));
	if (target === from || target === from + 1) return clips;
	const next = clips.filter((_, i) => i !== from);
	next.splice(target > from ? target - 1 : target, 0, clips[from]);
	return next;
}

/** 区間の開始または終了を素材の時刻 value に動かす（素材の範囲と最短の長さに収める） */
export function trimClip(
	clips: Clip[],
	index: number,
	edge: 'start' | 'end',
	value: number,
	materialDuration: number
): Clip[] {
	const clip = clips[index];
	if (!clip || !Number.isFinite(value)) return clips;
	const next =
		edge === 'start'
			? { ...clip, start: Math.max(0, Math.min(value, clip.end - MIN_CLIP_LENGTH)) }
			: {
					...clip,
					end: Math.min(materialDuration, Math.max(value, clip.start + MIN_CLIP_LENGTH))
				};
	return clips.map((c, i) => (i === index ? next : c));
}

export function removeClip(clips: Clip[], index: number): Clip[] {
	return clips.filter((_, i) => i !== index);
}

/** 素材全体の区間を index の位置に入れる */
export function insertMaterial(
	clips: Clip[],
	index: number,
	materialId: number,
	duration: number,
	id: number
): Clip[] {
	const at = Math.max(0, Math.min(clips.length, index));
	return [...clips.slice(0, at), { id, materialId, start: 0, end: duration }, ...clips.slice(at)];
}

/** 素材 x 座標の位置（px）に区間を落としたとき、どの区間の前に入るか（区間の中央で判定） */
export function dropIndex(clips: Clip[], x: number, pxPerSec: number): number {
	let left = 0;
	for (const [index, clip] of clips.entries()) {
		const width = clipLength(clip) * pxPerSec;
		if (x < left + width / 2) return index;
		left += width;
	}
	return clips.length;
}
