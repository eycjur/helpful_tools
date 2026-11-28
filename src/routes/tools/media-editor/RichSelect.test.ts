import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import RichSelect from './RichSelect.svelte';

it('選択肢に補足を添え、非対応のブラウザでも「名前（補足）」と読めるようにし、選んだ値を知らせる', async () => {
	const onchange = vi.fn();
	render(RichSelect, {
		id: 'level',
		value: 'low',
		options: [
			{ value: 'low', label: '弱', description: 'ノイズ低減' },
			{ value: 'high', label: '強', description: '中＋合間の雑音除去' },
			{ value: 'custom', label: 'カスタム', disabled: true }
		],
		onchange
	});
	const select = screen.getByRole<HTMLSelectElement>('combobox');
	const options = Array.from(select.querySelectorAll('option'));
	expect(options.map((o) => o.textContent?.replace(/\s+/g, ''))).toEqual([
		'弱（ノイズ低減）',
		'強（中＋合間の雑音除去）',
		'カスタム'
	]);
	expect(options[2].disabled).toBe(true);
	await fireEvent.change(select, { target: { value: 'high' } });
	expect(onchange).toHaveBeenCalledWith('high');
});
