/**
 * シーケンス（映像・音声1・音声2の3トラック）の操作。区間は素材への参照（素材の start〜end 秒）と、
 * シーケンス上の開始時刻 at を持つ。同じトラックの中では重ならず、間は空けてよい。
 * 動画から作った映像と音の区間は同じ link を持ち、移動・トリム・分割は一緒に行う。
 * どの操作も配列を作り直す純粋関数で行う（元のファイルには触らない）
 */

export type TrackId = 'video' | 'audio1' | 'audio2';
export const TRACKS: TrackId[] = ['video', 'audio1', 'audio2'];
export const AUDIO_TRACKS: TrackId[] = ['audio1', 'audio2'];

export type Clip = {
	id: number;
	materialId: number;
	track: TrackId;
	/** シーケンス上で始まる時刻（秒） */
	at: number;
	/** 素材の中の範囲（秒） */
	start: number;
	end: number;
	/** フェードイン・フェードアウトの長さ（秒） */
	fadeIn: number;
	fadeOut: number;
	/** 動画の映像と音を結ぶ番号。null なら単独 */
	link: number | null;
};

/** トラック上の何もない範囲 */
export type Gap = { track: TrackId; start: number; end: number };

/** これより短い区間は作らない（秒） */
export const MIN_CLIP_LENGTH = 0.1;
/** 時刻の比較で同じとみなす差（秒） */
const EPSILON = 1e-6;

export function clipLength(clip: Clip): number {
	return clip.end - clip.start;
}

export function clipEnd(clip: Clip): number {
	return clip.at + clipLength(clip);
}

/** シーケンス全体の長さ（いちばん後ろで終わる区間の終わり） */
export function totalLength(clips: Clip[]): number {
	return clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0);
}

export function trackClips(clips: Clip[], track: TrackId): Clip[] {
	return clips.filter((c) => c.track === track).sort((a, b) => a.at - b.at);
}

/** 同じ link の区間（link がなければ自分だけ）の id */
export function groupOf(clips: Clip[], id: number): number[] {
	const clip = clips.find((c) => c.id === id);
	if (!clip) return [];
	if (clip.link === null) return [id];
	return clips.filter((c) => c.link === clip.link).map((c) => c.id);
}

/** 選んだ区間に、一緒に動く区間を足す */
export function withGroups(clips: Clip[], ids: number[]): number[] {
	return [...new Set(ids.flatMap((id) => groupOf(clips, id)))];
}

/** 同じトラックで重なっている区間があるか */
export function hasOverlap(clips: Clip[]): boolean {
	for (const track of TRACKS) {
		const list = trackClips(clips, track);
		for (let i = 1; i < list.length; i++)
			if (list[i].at < clipEnd(list[i - 1]) - EPSILON) return true;
	}
	return false;
}

/** トラック上の時刻 t にある区間 */
export function clipAt(clips: Clip[], track: TrackId, t: number): Clip | null {
	return (
		clips.find((c) => c.track === track && t >= c.at - EPSILON && t < clipEnd(c) - EPSILON) ?? null
	);
}

/** 長さ length の区間を、指定のトラックすべてで重ならずに置ける、at 以降でいちばん早い時刻 */
export function findFree(clips: Clip[], tracks: TrackId[], at: number, length: number): number {
	let t = Math.max(0, at);
	for (let guard = 0; guard <= clips.length; guard++) {
		const blocking = clips.find(
			(c) => tracks.includes(c.track) && c.at < t + length - EPSILON && clipEnd(c) > t + EPSILON
		);
		if (!blocking) return t;
		t = clipEnd(blocking);
	}
	return t;
}

/**
 * 選んだ区間（と一緒に動く区間）を delta 秒動かす。単独の音声は toTrack の音声トラックへ移せる。
 * 変わらなければ元の配列を、ほかの区間と重なるなら null を返す
 */
export function moveClips(
	clips: Clip[],
	ids: number[],
	delta: number,
	toTrack: TrackId | null = null
): Clip[] | null {
	const moving = new Set(withGroups(clips, ids));
	if (!moving.size) return clips;
	// 0 秒より前には出さない
	const earliest = Math.min(...clips.filter((c) => moving.has(c.id)).map((c) => c.at));
	const shift = Math.max(delta, -earliest);
	let changed = shift !== 0;
	const next = clips.map((c) => {
		if (!moving.has(c.id)) return c;
		// 動画と結んだ区間はトラックを変えない（音声トラックどうしの移動は単独の音声だけ）
		const track =
			toTrack && c.link === null && c.track !== 'video' && AUDIO_TRACKS.includes(toTrack)
				? toTrack
				: c.track;
		if (track !== c.track) changed = true;
		return { ...c, at: c.at + shift, track };
	});
	if (!changed) return clips;
	return hasOverlap(next) ? null : next;
}

/**
 * 区間の開始または終了を素材の時刻 value に動かす（一緒に動く区間も同じだけ）。開始を動かすと、
 * シーケンス上の左端も同じだけ動く。素材の範囲・最短の長さに収め、ほかの区間に重なるなら動かさない
 */
export function trimClip(
	clips: Clip[],
	id: number,
	edge: 'start' | 'end',
	value: number,
	materialDuration: number
): Clip[] {
	const clip = clips.find((c) => c.id === id);
	if (!clip || !Number.isFinite(value)) return clips;
	const target =
		edge === 'start'
			? Math.max(0, Math.min(value, clip.end - MIN_CLIP_LENGTH))
			: Math.min(materialDuration, Math.max(value, clip.start + MIN_CLIP_LENGTH));
	const group = new Set(groupOf(clips, id));
	let delta = target - clip[edge];
	// 開始を前へ延ばすときは、シーケンスの 0 秒より前に出ないところで止める
	if (edge === 'start')
		delta = Math.max(delta, -Math.min(...clips.filter((c) => group.has(c.id)).map((c) => c.at)));
	if (delta === 0) return clips;
	const next = clips.map((c) => {
		if (!group.has(c.id)) return c;
		if (edge === 'start') {
			const start = Math.max(0, Math.min(c.start + delta, c.end - MIN_CLIP_LENGTH));
			return { ...c, start, at: c.at + (start - c.start) };
		}
		return {
			...c,
			end: Math.max(c.start + MIN_CLIP_LENGTH, Math.min(c.end + delta, materialDuration))
		};
	});
	// 左端が 0 秒より前に出たり、ほかの区間に重なったりするなら動かさない
	if (next.some((c) => c.at < -EPSILON) || hasOverlap(next)) return clips;
	return next;
}

/**
 * 時刻 t をまたぐ区間を2つに分ける。ids を渡したらその区間（と一緒に動く区間）だけ、なければすべて。
 * フェードインは前半、フェードアウトは後半に残し、分けた後半どうしも結ぶ
 */
export function splitAt(
	clips: Clip[],
	t: number,
	ids: number[] | null,
	newId: () => number
): Clip[] {
	const targets = ids ? new Set(withGroups(clips, ids)) : null;
	const links = new Map<number, number>();
	let changed = false;
	const next = clips.flatMap((c) => {
		if (targets && !targets.has(c.id)) return [c];
		const at = c.start + (t - c.at);
		if (at - c.start < MIN_CLIP_LENGTH || c.end - at < MIN_CLIP_LENGTH) return [c];
		changed = true;
		let link: number | null = null;
		if (c.link !== null) {
			if (!links.has(c.link)) links.set(c.link, newId());
			link = links.get(c.link)!;
		}
		return [
			{ ...c, end: at, fadeOut: 0 },
			{ ...c, id: newId(), at: t, start: at, fadeIn: 0, link }
		];
	});
	return changed ? next : clips;
}

export function removeClips(clips: Clip[], ids: number[]): Clip[] {
	const next = clips.filter((c) => !ids.includes(c.id));
	return next.length === clips.length ? clips : next;
}

/** 区間を消す。映像を消すときは結んだ音も消し、音だけを選んだときは音だけを消す */
export function removeSelection(clips: Clip[], ids: number[]): Clip[] {
	const videos = clips.filter((c) => ids.includes(c.id) && c.track === 'video');
	const all = new Set([...ids, ...videos.flatMap((v) => groupOf(clips, v.id))]);
	return removeClips(clips, [...all]);
}

/** フェードを変える（一緒に動く区間も同じにする） */
export function setFade(clips: Clip[], id: number, edge: 'fadeIn' | 'fadeOut', value: number) {
	const group = new Set(groupOf(clips, id));
	return clips.map((c) => (group.has(c.id) ? { ...c, [edge]: value } : c));
}

/** 選んだ区間（と一緒に動く区間）を、空いているいちばん近い後ろに複製する */
export function duplicateClips(clips: Clip[], ids: number[], newId: () => number): Clip[] {
	let next = clips;
	const done = new Set<number>();
	for (const id of withGroups(clips, ids)) {
		if (done.has(id)) continue;
		const group = groupOf(clips, id).map((g) => clips.find((c) => c.id === g)!);
		group.forEach((c) => done.add(c.id));
		const from = Math.min(...group.map((c) => c.at));
		const to = Math.max(...group.map(clipEnd));
		const at = findFree(
			next,
			group.map((c) => c.track),
			to,
			to - from
		);
		const link = group[0].link === null ? null : newId();
		next = [...next, ...group.map((c) => ({ ...c, id: newId(), at: c.at - from + at, link }))];
	}
	return next;
}

function trackEnd(clips: Clip[], track: TrackId): number {
	return clips.filter((c) => c.track === track).reduce((max, c) => Math.max(max, clipEnd(c)), 0);
}

/**
 * 素材の範囲を区間にして置く。動画は映像と音声1を結んで置き（音がなければ映像だけ）、音声は音声1
 * （その位置がふさがっていれば音声2）に置く。ranges を順に、at（なければ末尾）以降の空いているところへ詰めて並べる
 */
export function placeMaterial(
	clips: Clip[],
	materialId: number,
	ranges: { start: number; end: number }[],
	options: { video: boolean; audio: boolean; at?: number; track?: TrackId },
	newId: () => number
): Clip[] {
	let next = clips;
	let cursor = options.at ?? null;
	for (const range of ranges) {
		const length = range.end - range.start;
		if (length < MIN_CLIP_LENGTH) continue;
		const base = { materialId, start: range.start, end: range.end, fadeIn: 0, fadeOut: 0 };
		if (options.video) {
			const tracks: TrackId[] = options.audio ? ['video', 'audio1'] : ['video'];
			const from = cursor ?? Math.max(0, ...tracks.map((t) => trackEnd(next, t)));
			const at = findFree(next, tracks, from, length);
			const link = options.audio ? newId() : null;
			next = [...next, ...tracks.map((track) => ({ ...base, id: newId(), track, at, link }))];
			cursor = at + length;
		} else {
			const preferred = options.track && options.track !== 'video' ? options.track : 'audio1';
			const candidates = [preferred, ...AUDIO_TRACKS.filter((t) => t !== preferred)];
			const from = cursor ?? trackEnd(next, preferred);
			// 指定の位置で空いているトラックを選ぶ。どちらもふさがっていれば、選んだトラックの空いているところへ
			const track = candidates.find((t) => findFree(next, [t], from, length) === from) ?? preferred;
			const at = findFree(next, [track], from, length);
			next = [...next, { ...base, id: newId(), track, at, link: null }];
			cursor = at + length;
		}
	}
	return next;
}

/** トラック上の時刻 t の間（前後の区間の間）。区間の上や、最後の区間より後ろなら null */
export function gapAt(clips: Clip[], track: TrackId, t: number): Gap | null {
	if (clipAt(clips, track, t)) return null;
	const list = trackClips(clips, track);
	const after = list.find((c) => c.at >= t);
	if (!after) return null;
	const before = list.filter((c) => clipEnd(c) <= t + EPSILON).at(-1);
	const start = before ? clipEnd(before) : 0;
	return after.at - start > EPSILON ? { track, start, end: after.at } : null;
}

/**
 * 間を詰める。間より後ろから始まる区間を、すべてのトラックで間の長さだけ前へ動かす（結んだ映像と音がずれないように）。
 * ほかのトラックで、その範囲に区間があって重なるなら詰めない（null）
 */
export function closeGap(clips: Clip[], gap: Gap): Clip[] | null {
	const length = gap.end - gap.start;
	const next = clips.map((c) =>
		c.at >= gap.end - EPSILON ? { ...c, at: Math.max(0, c.at - length) } : c
	);
	return hasOverlap(next) ? null : next;
}

/** t が候補のどれかに threshold 秒以内なら、その候補に吸着させる */
export function snap(t: number, candidates: number[], threshold: number): number {
	let best = t;
	let distance = threshold;
	for (const c of candidates) {
		const d = Math.abs(c - t);
		if (d <= distance) {
			best = c;
			distance = d;
		}
	}
	return best;
}

/** 区間の始まりと終わり（吸着の候補にする） */
export function edges(clips: Clip[], except: Set<number> = new Set()): number[] {
	return clips.filter((c) => !except.has(c.id)).flatMap((c) => [c.at, clipEnd(c)]);
}
