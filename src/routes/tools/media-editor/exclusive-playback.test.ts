import { expect, it, vi } from 'vitest';
import { claimPlayback, releasePlayback } from './exclusive-playback';

it('新しく鳴らし始めると、それまで鳴っていたものを止める', () => {
	const first = vi.fn();
	const second = vi.fn();
	claimPlayback(first);
	claimPlayback(second);
	expect(first).toHaveBeenCalledTimes(1);
	expect(second).not.toHaveBeenCalled();

	// 自分で止まった後は、次に鳴らすものが止め直さない
	releasePlayback(second);
	claimPlayback(first);
	expect(second).not.toHaveBeenCalled();
	releasePlayback(first);
});
