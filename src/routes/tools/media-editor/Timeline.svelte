<script lang="ts">
	import { tick } from 'svelte';
	import { fitFades, formatTime } from './media-edit';
	import { clipLength, clipOffsets, dropIndex, snap, totalLength, type Clip } from './sequence';
	import { displayLevels, MATERIAL_DRAG_TYPE, materialColor, type Material } from './types';
	import Waveform from './Waveform.svelte';

	let {
		clips,
		materials,
		playhead = $bindable(),
		selected = $bindable(),
		following = false,
		disabled = false,
		onMove,
		onTrim,
		onRemove,
		onDropMaterial
	}: {
		clips: Clip[];
		materials: Map<number, Material>;
		/** シーケンス上の再生位置（秒） */
		playhead: number;
		/** 選択中の区間の id（Shift+クリックで複数選べる） */
		selected: number[];
		/** 再生中は再生位置が見えるようにスクロールを追いかける */
		following?: boolean;
		disabled?: boolean;
		onMove: (from: number, to: number) => void;
		/** 区間の端を素材の時刻 value に動かす。同じドラッグの間は key が同じ（元に戻すで1回にまとめる） */
		onTrim: (index: number, edge: 'start' | 'end', value: number, key: string) => void;
		onRemove: (index: number) => void;
		onDropMaterial: (materialId: number, index: number) => void;
	} = $props();

	/** 吸着させる距離（px） */
	const SNAP_PX = 8;

	let viewport = $state(0);
	let scroller = $state<HTMLDivElement | undefined>();
	let trimCount = 0;
	let zoom = $state(1);
	let track = $state<HTMLDivElement | undefined>();
	/** ドラッグ中の操作。並べ替えは指定の位置に挿入線を出す */
	let drag = $state<
		| { type: 'seek' }
		| { type: 'move'; index: number; startX: number; moved: boolean; dx: number }
		| {
				type: 'trim';
				index: number;
				edge: 'start' | 'end';
				startX: number;
				origin: number;
				/** トリムで全体の長さが変わると倍率も変わるため、開始時の値で計算する */
				scale: number;
				key: string;
				/** 終わりのトリムで吸着させる位置（自分より前の境界と再生位置。ドラッグの間は動かさない） */
				targets: number[];
		  }
		| null
	>(null);
	let insertAt = $state<number | null>(null);

	const total = $derived(totalLength(clips));
	const offsets = $derived(clipOffsets(clips));
	/** 全体が横幅に収まる倍率を 1 として拡大する */
	const pxPerSec = $derived((Math.max(viewport - 16, 100) / Math.max(total, 1)) * zoom);
	const width = $derived(Math.max(total * pxPerSec, viewport - 16));
	const tickStep = $derived.by(() => {
		const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
		return steps.find((s) => s * pxPerSec >= 70) ?? 1200;
	});
	const ticks = $derived(
		Array.from({ length: Math.floor(total / tickStep) + 1 }, (_, i) => i * tickStep)
	);

	function xOf(e: PointerEvent | DragEvent): number {
		return e.clientX - (track?.getBoundingClientRect().left ?? 0);
	}

	/** 区間の境界の近くでは、境界に吸着させる */
	function seekTo(e: PointerEvent) {
		const t = Math.max(0, Math.min(total, xOf(e) / pxPerSec));
		playhead = snap(t, [...offsets, total], SNAP_PX / pxPerSec);
	}

	// 再生中は再生位置が画面の外へ出ないよう、スクロールを追いかける
	$effect(() => {
		const x = playhead * pxPerSec;
		const el = scroller;
		if (!following || !el) return;
		if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24)
			el.scrollLeft = Math.max(0, x - 40);
	});

	function onTrackDown(e: PointerEvent) {
		if (disabled || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		drag = { type: 'seek' };
		seekTo(e);
	}

	function onClipDown(e: PointerEvent, index: number) {
		if (disabled || e.button !== 0) return;
		e.stopPropagation();
		const id = clips[index].id;
		// Shift+クリックで選択に足したり外したりする（ドラッグはしない）
		if (e.shiftKey) {
			selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
			return;
		}
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		if (!selected.includes(id)) selected = [id];
		drag = { type: 'move', index, startX: e.clientX, moved: false, dx: 0 };
	}

	function onEdgeDown(e: PointerEvent, index: number, edge: 'start' | 'end') {
		if (disabled || e.button !== 0) return;
		e.stopPropagation();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		const clip = clips[index];
		selected = [clip.id];
		drag = {
			type: 'trim',
			index,
			edge,
			startX: e.clientX,
			origin: clip[edge],
			scale: pxPerSec,
			key: `trim-${++trimCount}`,
			targets: [playhead, ...offsets.slice(0, index + 1)]
		};
	}

	function onPointerMove(e: PointerEvent) {
		if (!drag) return;
		if (drag.type === 'seek') seekTo(e);
		else if (drag.type === 'trim') {
			let value = drag.origin + (e.clientX - drag.startX) / drag.scale;
			const index = drag.index;
			const clip = clips[index];
			if (drag.edge === 'end' && clip) {
				// 終わりは、再生位置と自分より前の境界に吸着させる（後ろの境界は自分の終わりと一緒に動くため除く）
				const offset = offsets[index];
				value =
					snap(offset + value - clip.start, drag.targets, SNAP_PX / drag.scale) -
					offset +
					clip.start;
			}
			onTrim(drag.index, drag.edge, value, drag.key);
		} else {
			drag.dx = e.clientX - drag.startX;
			if (Math.abs(drag.dx) > 4) drag.moved = true;
			if (drag.moved) insertAt = dropIndex(clips, xOf(e), pxPerSec);
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (drag?.type === 'move') {
			if (drag.moved && insertAt !== null) onMove(drag.index, insertAt);
			// ドラッグせずに離したら、その位置に再生位置を移す
			else if (!drag.moved) seekTo(e);
		}
		drag = null;
		insertAt = null;
	}

	/** OS のジェスチャーなどで中断されたときは、何も確定しない */
	function onPointerCancel() {
		drag = null;
		insertAt = null;
	}

	function onClipKey(e: KeyboardEvent, index: number) {
		if (disabled) return;
		if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			onRemove(index);
		} else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
			e.preventDefault();
			const id = clips[index].id;
			onMove(index, e.key === 'ArrowLeft' ? index - 1 : index + 2);
			// 並べ替えで要素が動いてもフォーカスを保ち、続けて移動できるようにする
			void tick().then(() => track?.querySelector<HTMLElement>(`[data-clip-id="${id}"]`)?.focus());
		}
	}

	function isMaterialDrag(e: DragEvent): boolean {
		return e.dataTransfer?.types.includes(MATERIAL_DRAG_TYPE) ?? false;
	}

	function onDragOver(e: DragEvent) {
		if (disabled || !isMaterialDrag(e)) return;
		e.preventDefault();
		insertAt = dropIndex(clips, xOf(e), pxPerSec);
	}

	function onDrop(e: DragEvent) {
		if (disabled || !isMaterialDrag(e)) return;
		e.preventDefault();
		const id = Number(e.dataTransfer?.getData(MATERIAL_DRAG_TYPE));
		if (Number.isInteger(id)) onDropMaterial(id, dropIndex(clips, xOf(e), pxPerSec));
		insertAt = null;
	}
</script>

<div>
	<div class="mb-2 flex items-center justify-between text-xs text-gray-600">
		<span>全体 {formatTime(total)}・再生位置 {formatTime(playhead)}</span>
		<label class="flex items-center gap-2">
			拡大
			<input type="range" min="1" max="20" step="0.5" bind:value={zoom} class="w-32" />
		</label>
	</div>
	<div
		bind:this={scroller}
		class="overflow-x-auto rounded-lg border border-gray-200 bg-gray-50 p-2"
		bind:clientWidth={viewport}
	>
		<div
			bind:this={track}
			role="slider"
			tabindex="-1"
			aria-label="シーケンスの再生位置"
			aria-valuemin={0}
			aria-valuemax={total}
			aria-valuenow={playhead}
			class="relative touch-none select-none"
			style="width: {width}px"
			onpointerdown={onTrackDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerUp}
			onpointercancel={onPointerCancel}
			ondragover={onDragOver}
			ondragleave={(e) => {
				// 子要素をまたぐときにも発火するため、トラックの外へ出たときだけ消す
				if (!track?.contains(e.relatedTarget as Node | null)) insertAt = null;
			}}
			ondrop={onDrop}
		>
			<div class="relative h-5 border-b border-gray-300 text-[10px] text-gray-500">
				{#each ticks as t (t)}
					<span class="absolute top-0 border-l border-gray-300 pl-1" style="left: {t * pxPerSec}px"
						>{formatTime(t)}</span
					>
				{/each}
			</div>
			<div class="relative mt-1 h-20">
				{#if !clips.length}
					<p class="absolute inset-0 flex items-center justify-center text-sm text-gray-500">
						素材をここへドラッグするか、素材の「追加」を押してください
					</p>
				{/if}
				{#each clips as clip, i (clip.id)}
					{@const material = materials.get(clip.materialId)}
					{@const moving = drag?.type === 'move' && drag.index === i && drag.moved}
					{@const [fadeIn, fadeOut] = fitFades(clip.fadeIn, clip.fadeOut, clipLength(clip))}
					<div
						role="button"
						tabindex="0"
						data-clip-id={clip.id}
						aria-label="区間 {i + 1}: {material?.file.name ?? ''} {formatTime(
							clip.start
						)}〜{formatTime(clip.end)}"
						aria-pressed={selected.includes(clip.id)}
						class="absolute top-0 h-full overflow-hidden rounded border-2 bg-white {selected.includes(
							clip.id
						)
							? 'border-blue-600'
							: 'border-gray-300'} {moving ? 'z-10 opacity-70 shadow-lg' : ''}"
						style="left: {offsets[i] * pxPerSec}px; width: {clipLength(clip) *
							pxPerSec}px; {moving && drag?.type === 'move'
							? `transform: translateX(${drag.dx}px)`
							: ''}"
						onpointerdown={(e) => onClipDown(e, i)}
						onkeydown={(e) => onClipKey(e, i)}
					>
						<div class="pointer-events-none absolute inset-0 top-4 px-2">
							<Waveform
								levels={material ? displayLevels(material) : null}
								gain={material?.audio.gain ?? 1}
								start={clip.start}
								end={clip.end}
								color={materialColor(clip.materialId)}
							/>
						</div>
						<p
							class="pointer-events-none truncate px-2 text-[11px] leading-4 text-gray-700"
							style="background: {materialColor(clip.materialId)}22"
						>
							{material?.file.name}
						</p>
						<!-- フェードの長さを、端から薄くなる三角で示す -->
						{#if fadeIn > 0}
							<div
								class="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-gray-800/40 to-transparent"
								style="width: {fadeIn * pxPerSec}px"
							></div>
						{/if}
						{#if fadeOut > 0}
							<div
								class="pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-gray-800/40 to-transparent"
								style="width: {fadeOut * pxPerSec}px"
							></div>
						{/if}
						<!-- 端をドラッグして開始・終了を変える -->
						<span
							class="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-gray-400/30 hover:bg-blue-500/50"
							onpointerdown={(e) => onEdgeDown(e, i, 'start')}
							aria-hidden="true"
						></span>
						<span
							class="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-gray-400/30 hover:bg-blue-500/50"
							onpointerdown={(e) => onEdgeDown(e, i, 'end')}
							aria-hidden="true"
						></span>
					</div>
				{/each}
				{#if insertAt !== null}
					<div
						class="pointer-events-none absolute -top-1 -bottom-1 z-20 w-0.5 bg-orange-500"
						style="left: {(offsets[insertAt] ?? total) * pxPerSec - 1}px"
					></div>
				{/if}
			</div>
			<div
				class="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-red-500"
				style="left: {playhead * pxPerSec}px"
			></div>
		</div>
	</div>
	<p class="mt-1 text-xs text-gray-500">
		ドラッグで並べ替え・両端で長さを調整（境界と再生位置に吸着）、Shift+クリックで複数選択。Space
		再生、←/→ 位置移動、S 分割、Delete 削除、Ctrl+D 複製、Ctrl+Z 元に戻す、Alt+←/→ 区間の移動
	</p>
</div>
