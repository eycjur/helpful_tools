import { describe, expect, it } from 'vitest';
import {
	clipAt,
	closeGap,
	duplicateClips,
	findFree,
	gapAt,
	moveClips,
	placeMaterial,
	removeSelection,
	setFade,
	snap,
	splitAt,
	totalLength,
	trimClip,
	type Clip,
	type TrackId
} from './sequence';

function clip(
	id: number,
	track: TrackId,
	at: number,
	start: number,
	end: number,
	link: number | null = null
): Clip {
	return { id, materialId: 10, track, at, start, end, fadeIn: 0, fadeOut: 0, link };
}

/** 動画（映像1・音2が結ばれている、0〜4秒）、BGM（音声2の 1〜6秒）、音声（音声1の 6〜8秒） */
const clips: Clip[] = [
	clip(1, 'video', 0, 0, 4, 100),
	clip(2, 'audio1', 0, 0, 4, 100),
	clip(3, 'audio2', 1, 0, 5),
	clip(4, 'audio1', 6, 2, 4)
];

let nextId = 1000;
const newId = () => nextId++;

describe('位置と長さ', () => {
	it('全体の長さはいちばん後ろの区間の終わりで、時刻にある区間を探せる', () => {
		expect(totalLength(clips)).toBe(8);
		expect(clipAt(clips, 'audio1', 6.5)?.id).toBe(4);
		expect(clipAt(clips, 'audio1', 5)).toBeNull();
		expect(clipAt(clips, 'audio1', 4)).toBeNull();
	});

	it('指定のトラックすべてで空いている、いちばん早い時刻を探す', () => {
		expect(findFree(clips, ['audio1'], 3, 1)).toBe(4);
		expect(findFree(clips, ['audio1'], 3, 3)).toBe(8);
		expect(findFree(clips, ['video', 'audio1'], 0, 1)).toBe(4);
	});
});

describe('移動', () => {
	it('結んだ映像と音は一緒に動き、重なる移動はしない', () => {
		const moved = moveClips(clips, [1], 2)!;
		// 音声1で 6秒からの区間に重なる（0〜4 → 2〜6 はちょうど接するだけなので動く）
		expect(moved.find((c) => c.id === 2)!.at).toBe(2);
		expect(moved.find((c) => c.id === 1)!.at).toBe(2);
		expect(moveClips(clips, [2], 3)).toBeNull();
		// 動かなければ同じ配列を返す（重なりとは区別する）
		expect(moveClips(clips, [1], 0)).toBe(clips);
		// 0秒より前には出さない
		expect(moveClips(clips, [3], -5)!.find((c) => c.id === 3)!.at).toBe(0);
	});

	it('単独の音声だけ、音声トラックどうしで移せる', () => {
		const moved = moveClips(clips, [4], 0, 'audio2')!;
		expect(moved.find((c) => c.id === 4)!.track).toBe('audio2');
		// 動画の音は音声1のまま
		expect(moveClips(clips, [2], 10, 'audio2')!.find((c) => c.id === 2)!.track).toBe('audio1');
	});
});

describe('トリム・分割・削除・複製', () => {
	it('開始を詰めると左端も動き、結んだ区間も同じだけ変わる', () => {
		const trimmed = trimClip(clips, 1, 'start', 1, 10);
		expect(trimmed.find((c) => c.id === 1)).toMatchObject({ at: 1, start: 1, end: 4 });
		expect(trimmed.find((c) => c.id === 2)).toMatchObject({ at: 1, start: 1, end: 4 });
		// 終わりを伸ばして次の区間に重なるなら変えない
		expect(trimClip(clips, 2, 'end', 8, 10)).toBe(clips);
		expect(trimClip(clips, 4, 'end', 4, 10)).toBe(clips);
		// 先頭の区間の開始を前へ延ばすと、0 秒で止まる
		const late = [clip(9, 'audio2', 0.5, 2, 4)];
		expect(trimClip(late, 9, 'start', 0, 10)[0]).toMatchObject({ at: 0, start: 1.5 });
	});

	it('分割は時刻をまたぐ区間を分け、後半どうしも結ぶ。選んだ区間だけにもできる', () => {
		const all = splitAt(clips, 2, null, newId);
		expect(all).toHaveLength(7);
		const [videoRight, audioRight] = all.filter((c) => c.at === 2 && c.link !== null);
		expect(videoRight.link).toBe(audioRight.link);
		expect(videoRight.link).not.toBe(100);
		expect(splitAt(clips, 2, [3], newId)).toHaveLength(5);
		expect(splitAt(clips, 5, [1], newId)).toBe(clips);
	});

	it('映像を消すと結んだ音も消え、音だけを選んだら音だけを消す', () => {
		expect(removeSelection(clips, [1]).map((c) => c.id)).toEqual([3, 4]);
		expect(removeSelection(clips, [2]).map((c) => c.id)).toEqual([1, 3, 4]);
	});

	it('フェードは結んだ区間にも同じにかけ、複製は空いている後ろに入れる', () => {
		expect(
			setFade(clips, 1, 'fadeIn', 1)
				.filter((c) => c.link === 100)
				.map((c) => c.fadeIn)
		).toEqual([1, 1]);
		const doubled = duplicateClips(clips, [1], newId);
		const copies = doubled.slice(clips.length);
		expect(copies).toHaveLength(2);
		// 映像・音声1とも空いている 8 秒から（音声1は 6〜8秒がふさがっている）
		expect(copies.map((c) => c.at)).toEqual([8, 8]);
		expect(copies[0].link).toBe(copies[1].link);
	});
});

describe('素材の配置', () => {
	it('動画は映像と音声1を結んで末尾に置き、音声は空いている音声トラックに置く', () => {
		const withVideo = placeMaterial(
			clips,
			20,
			[{ start: 0, end: 2 }],
			{ video: true, audio: true },
			newId
		);
		const added = withVideo.slice(clips.length);
		expect(added.map((c) => [c.track, c.at])).toEqual([
			['video', 8],
			['audio1', 8]
		]);
		expect(added[0].link).toBe(added[1].link);
		// 1秒の位置は音声1がふさがっているので音声2…もふさがっているため、音声1の空きへ
		const withAudio = placeMaterial(
			clips,
			30,
			[{ start: 0, end: 1 }],
			{ video: false, audio: true, at: 4 },
			newId
		);
		expect(withAudio.at(-1)).toMatchObject({ track: 'audio1', at: 4 });
		const onSecond = placeMaterial(
			clips,
			30,
			[{ start: 0, end: 1 }],
			{ video: false, audio: true, at: 6, track: 'audio1' },
			newId
		);
		expect(onSecond.at(-1)).toMatchObject({ track: 'audio2', at: 6 });
	});

	it('複数の範囲は詰めて並べ、短すぎる範囲は捨てる', () => {
		const next = placeMaterial(
			[],
			20,
			[
				{ start: 0, end: 2 },
				{ start: 3, end: 3.05 },
				{ start: 5, end: 6 }
			],
			{ video: false, audio: true },
			newId
		);
		expect(next.map((c) => [c.at, c.start, c.end])).toEqual([
			[0, 0, 2],
			[2, 5, 6]
		]);
	});
});

describe('間を詰める', () => {
	it('間を選ぶと、その後ろの区間をすべてのトラックで前へ動かす。ほかのトラックと重なるなら詰めない', () => {
		const gap = gapAt(clips, 'audio1', 5);
		expect(gap).toEqual({ track: 'audio1', start: 4, end: 6 });
		// 音声2の 1〜6秒が残るため、6秒からの音声を 4 秒へ動かしても音声1では重ならない
		const closed = closeGap(clips, gap!)!;
		expect(closed.find((c) => c.id === 4)!.at).toBe(4);
		expect(gapAt(clips, 'audio1', 2)).toBeNull();
		expect(gapAt(clips, 'audio1', 9)).toBeNull();
		// 音声2の 0〜1 秒の間を詰めると、後ろの区間がすべて1秒前へ出て、映像の 0 秒からの区間と…
		const front = gapAt(clips, 'audio2', 0.5)!;
		expect(front).toEqual({ track: 'audio2', start: 0, end: 1 });
		expect(closeGap(clips, front)!.find((c) => c.id === 3)!.at).toBe(0);
		// 詰めた結果どこかで重なるなら詰めない
		const blocked = [...clips, clip(5, 'audio2', 7, 0, 1)];
		expect(closeGap(blocked, { track: 'audio1', start: 4, end: 6 })).toBeNull();
	});

	it('候補に十分近ければ、いちばん近い候補に吸着させる', () => {
		expect(snap(4.95, [0, 4, 5], 0.1)).toBe(5);
		expect(snap(4.5, [0, 4, 5], 0.1)).toBe(4.5);
	});
});
