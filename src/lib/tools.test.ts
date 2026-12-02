import { describe, expect, it } from 'vitest';
import { categories, groupByCategory, tools } from './data/tools';

describe('groupByCategory', () => {
	it('すべてのツールを categories の順に、どれか1つのカテゴリへまとめる', () => {
		const groups = groupByCategory(tools);
		expect(groups.map((g) => g.name)).toEqual(categories.map((c) => c.name));
		expect(groups.flatMap((g) => g.tools)).toHaveLength(tools.length);
		expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
	});

	it('ツールのないカテゴリは除く', () => {
		const pdf = tools.filter((t) => t.category === 'PDF');
		expect(groupByCategory(pdf).map((g) => g.name)).toEqual(['PDF']);
		expect(groupByCategory([])).toEqual([]);
	});
});
