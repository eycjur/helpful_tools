import { describe, expect, it } from 'vitest';
import {
	clipOffsets,
	dropIndex,
	insertMaterial,
	locate,
	moveClip,
	removeClip,
	splitAt,
	totalLength,
	trimClip,
	type Clip
} from './sequence';

const clips: Clip[] = [
	{ id: 1, materialId: 10, start: 0, end: 4 },
	{ id: 2, materialId: 20, start: 2, end: 5 },
	{ id: 3, materialId: 10, start: 6, end: 8 }
];

describe('シーケンスの位置', () => {
	it('各区間の開始時刻と、時刻に対応する素材の位置を求める', () => {
		expect(totalLength(clips)).toBe(9);
		expect(clipOffsets(clips)).toEqual([0, 4, 7]);
		expect(locate(clips, 0)).toEqual({ index: 0, sourceTime: 0 });
		expect(locate(clips, 4)).toEqual({ index: 1, sourceTime: 2 });
		expect(locate(clips, 8)).toEqual({ index: 2, sourceTime: 7 });
		// 最後の区間は終端ちょうどを含め、その先は範囲外
		expect(locate(clips, 9)).toEqual({ index: 2, sourceTime: 8 });
		expect(locate(clips, 9.5)).toBeNull();
		expect(locate([], 0)).toBeNull();
	});
});

describe('分割・移動・トリム・削除・追加', () => {
	it('再生位置で区間を2つに分け、端に近すぎる位置では分けない', () => {
		expect(splitAt(clips, 5, 99)).toEqual([
			clips[0],
			{ id: 2, materialId: 20, start: 2, end: 3 },
			{ id: 99, materialId: 20, start: 3, end: 5 },
			clips[2]
		]);
		expect(splitAt(clips, 4.05, 99)).toBe(clips);
		expect(splitAt(clips, 20, 99)).toBe(clips);
	});

	it('区間を前後へ移動する（移動前の並びでの挿入位置で指定）', () => {
		expect(moveClip(clips, 0, 3).map((c) => c.id)).toEqual([2, 3, 1]);
		expect(moveClip(clips, 2, 0).map((c) => c.id)).toEqual([3, 1, 2]);
		expect(moveClip(clips, 1, 1)).toBe(clips);
		expect(moveClip(clips, 1, 2)).toBe(clips);
		expect(moveClip(clips, 5, 0)).toBe(clips);
	});

	it('トリムは素材の範囲と最短の長さに収める', () => {
		expect(trimClip(clips, 1, 'start', -3, 10)[1]).toMatchObject({ start: 0, end: 5 });
		expect(trimClip(clips, 1, 'start', 4.99, 10)[1]).toMatchObject({ start: 4.9 });
		expect(trimClip(clips, 1, 'end', 30, 10)[1]).toMatchObject({ end: 10 });
		expect(trimClip(clips, 1, 'end', 1, 10)[1].end).toBeCloseTo(2.1);
		expect(trimClip(clips, 1, 'end', Number.NaN, 10)).toBe(clips);
	});

	it('削除と、素材全体を指定の位置へ追加する', () => {
		expect(removeClip(clips, 1).map((c) => c.id)).toEqual([1, 3]);
		expect(insertMaterial(clips, 1, 30, 12, 50)[1]).toEqual({
			id: 50,
			materialId: 30,
			start: 0,
			end: 12
		});
		expect(insertMaterial([], 5, 30, 12, 50)).toHaveLength(1);
	});

	it('落とした位置の区間の中央より左なら、その区間の前に入る', () => {
		// 10px/秒: 区間の幅は 40, 30, 20px
		expect(dropIndex(clips, 0, 10)).toBe(0);
		expect(dropIndex(clips, 25, 10)).toBe(1);
		expect(dropIndex(clips, 50, 10)).toBe(1);
		expect(dropIndex(clips, 60, 10)).toBe(2);
		expect(dropIndex(clips, 200, 10)).toBe(3);
	});
});
