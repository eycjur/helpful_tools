<script lang="ts">
	import Icon from '@iconify/svelte';
	import { fitFades, formatTime } from './media-edit';
	import {
		AUDIO_TRACKS,
		clipEnd,
		clipLength,
		edges,
		gapAt,
		snap,
		totalLength,
		TRACKS,
		withGroups,
		type Clip,
		type Gap,
		type TrackId
	} from './sequence';
	import { displayLevels, MATERIAL_DRAG_TYPE, materialColor, type Material } from './types';
	import Waveform from './Waveform.svelte';

	let {
		clips,
		materials,
		playhead = $bindable(),
		selected = $bindable(),
		selectedGap = $bindable(),
		following = false,
		disabled = false,
		onMove,
		onTrim,
		onDropMaterial
	}: {
		clips: Clip[];
		materials: Map<number, Material>;
		/** シーケンス上の再生位置（秒） */
		playhead: number;
		/** 選択中の区間の id（Shift+クリックで複数選べる） */
		selected: number[];
		/** 選択中の間（Delete で詰める） */
		selectedGap: Gap | null;
		/** 再生中は再生位置が見えるようにスクロールを追いかける */
		following?: boolean;
		disabled?: boolean;
		/** 区間（と一緒に動く区間）を delta 秒動かし、単独の音声は toTrack へ移す */
		onMove: (ids: number[], delta: number, toTrack: TrackId | null) => void;
		/** 区間の端を素材の時刻 value に動かす。同じドラッグの間は key が同じ（元に戻すで1回にまとめる） */
		onTrim: (id: number, edge: 'start' | 'end', value: number, key: string) => void;
		onDropMaterial: (materialId: number, at: number, track: TrackId) => void;
	} = $props();

	const TRACK_LABELS: Record<TrackId, string> = {
		video: '映像',
		audio1: '音声1',
		audio2: '音声2'
	};
	/** 吸着させる距離（px） */
	const SNAP_PX = 8;

	let viewport = $state(0);
	let scroller = $state<HTMLDivElement | undefined>();
	let area = $state<HTMLDivElement | undefined>();
	let zoom = $state(1);
	let trimCount = 0;
	/** ドラッグ中の操作 */
	let drag = $state<
		| { type: 'seek' }
		| {
				type: 'move';
				ids: number[];
				startX: number;
				startY: number;
				moved: boolean;
				delta: number;
				toTrack: TrackId | null;
				/** 吸着させる位置（動かさない区間の端と再生位置。ドラッグの間は固定） */
				targets: number[];
				from: number;
				to: number;
		  }
		| {
				type: 'trim';
				id: number;
				edge: 'start' | 'end';
				startX: number;
				origin: number;
				/** トリムで全体の長さが変わると倍率も変わるため、開始時の値で計算する */
				scale: number;
				key: string;
				targets: number[];
		  }
		| null
	>(null);
	/** 素材をドラッグしているときの、落とす位置 */
	let dropHint = $state<{ at: number; track: TrackId } | null>(null);

	const total = $derived(totalLength(clips));
	/** 全体が横幅に収まる倍率を 1 として拡大する。後ろに少し余白を残して、末尾にも置けるようにする */
	const pxPerSec = $derived((Math.max(viewport - 16, 100) / Math.max(total * 1.1, 5)) * zoom);
	const width = $derived(Math.max((total + 5) * pxPerSec, viewport - 16));
	const tickStep = $derived.by(() => {
		const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
		return steps.find((s) => s * pxPerSec >= 70) ?? 1200;
	});
	const ticks = $derived(
		Array.from({ length: Math.floor((total + 5) / tickStep) + 1 }, (_, i) => i * tickStep)
	);

	function timeOf(e: PointerEvent | DragEvent): number {
		return Math.max(0, (e.clientX - (area?.getBoundingClientRect().left ?? 0)) / pxPerSec);
	}

	/** ポインタの下にあるトラック（行の data-track から探す） */
	function trackOf(e: PointerEvent | DragEvent): TrackId | null {
		const rows = area?.querySelectorAll<HTMLElement>('[data-track]') ?? [];
		for (const row of rows) {
			const rect = row.getBoundingClientRect();
			if (e.clientY >= rect.top && e.clientY < rect.bottom) return row.dataset.track as TrackId;
		}
		return null;
	}

	/** 区間の境界の近くでは、境界に吸着させる */
	function seekTo(e: PointerEvent) {
		playhead = Math.min(total, snap(timeOf(e), [0, ...edges(clips)], SNAP_PX / pxPerSec));
	}

	// 再生中は再生位置が画面の外へ出ないよう、スクロールを追いかける
	$effect(() => {
		const x = playhead * pxPerSec;
		const el = scroller;
		if (!following || !el) return;
		if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24)
			el.scrollLeft = Math.max(0, x - 40);
	});

	/** トラックの何もないところを押したら、再生位置を動かし、そこが区間の間ならその間を選ぶ */
	function onRowDown(e: PointerEvent, track: TrackId) {
		if (disabled || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		selected = [];
		selectedGap = gapAt(clips, track, timeOf(e));
		drag = { type: 'seek' };
		seekTo(e);
	}

	function onRulerDown(e: PointerEvent) {
		if (disabled || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		drag = { type: 'seek' };
		seekTo(e);
	}

	function onClipDown(e: PointerEvent, clip: Clip) {
		if (disabled || e.button !== 0) return;
		e.stopPropagation();
		selectedGap = null;
		// Shift+クリックで選択に足したり外したりする（ドラッグはしない）
		if (e.shiftKey) {
			selected = selected.includes(clip.id)
				? selected.filter((s) => s !== clip.id)
				: [...selected, clip.id];
			return;
		}
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		if (!selected.includes(clip.id)) selected = [clip.id];
		const ids = withGroups(clips, selected);
		const moving = clips.filter((c) => ids.includes(c.id));
		drag = {
			type: 'move',
			ids,
			startX: e.clientX,
			startY: e.clientY,
			moved: false,
			delta: 0,
			toTrack: null,
			targets: [0, playhead, ...edges(clips, new Set(ids))],
			from: Math.min(...moving.map((c) => c.at)),
			to: Math.max(...moving.map(clipEnd))
		};
	}

	function onEdgeDown(e: PointerEvent, clip: Clip, edge: 'start' | 'end') {
		if (disabled || e.button !== 0) return;
		e.stopPropagation();
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		selected = [clip.id];
		selectedGap = null;
		const ids = new Set(withGroups(clips, [clip.id]));
		drag = {
			type: 'trim',
			id: clip.id,
			edge,
			startX: e.clientX,
			origin: clip[edge],
			scale: pxPerSec,
			key: `trim-${++trimCount}`,
			targets: [0, playhead, ...edges(clips, ids)]
		};
	}

	function onPointerMove(e: PointerEvent) {
		if (!drag) return;
		if (drag.type === 'seek') {
			seekTo(e);
		} else if (drag.type === 'trim') {
			const { id, edge, origin, startX, scale, targets, key } = drag;
			const clip = clips.find((c) => c.id === id);
			if (!clip) return;
			const dt = (e.clientX - startX) / scale;
			// シーケンス上の端の位置で、ほかの区間の端と再生位置に吸着させる
			const seqEdge =
				edge === 'start'
					? clip.at - (clip.start - origin) + dt
					: clip.at + (origin - clip.start + dt);
			const snapped = snap(seqEdge, targets, SNAP_PX / scale);
			onTrim(id, edge, origin + dt + (snapped - seqEdge), key);
		} else {
			const dx = e.clientX - drag.startX;
			if (Math.abs(dx) > 4 || Math.abs(e.clientY - drag.startY) > 8) drag.moved = true;
			if (!drag.moved) return;
			// 動かす区間の左端・右端のどちらかを、ほかの区間の端と再生位置に吸着させる
			const raw = dx / pxPerSec;
			const threshold = SNAP_PX / pxPerSec;
			// 吸着した後の位置で判定する（差で比べると浮動小数点の誤差で、右端の吸着が効かなくなる）
			const start = snap(drag.from + raw, drag.targets, threshold);
			const end = snap(drag.to + raw, drag.targets, threshold);
			const startDistance =
				start === drag.from + raw ? Infinity : Math.abs(start - drag.from - raw);
			const endDistance = end === drag.to + raw ? Infinity : Math.abs(end - drag.to - raw);
			const delta =
				startDistance === Infinity && endDistance === Infinity
					? raw
					: startDistance <= endDistance
						? start - drag.from
						: end - drag.to;
			drag.delta = Math.max(-drag.from, delta);
			const over = trackOf(e);
			drag.toTrack = over && AUDIO_TRACKS.includes(over) ? over : null;
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (drag?.type === 'move') {
			if (drag.moved) onMove(drag.ids, drag.delta, drag.toTrack);
			// ドラッグせずに離したら、その位置に再生位置を移す
			else seekTo(e);
		}
		drag = null;
	}

	/** OS のジェスチャーなどで中断されたときは、何も確定しない */
	function onPointerCancel() {
		drag = null;
	}

	function isMaterialDrag(e: DragEvent): boolean {
		return e.dataTransfer?.types.includes(MATERIAL_DRAG_TYPE) ?? false;
	}

	function onDragOver(e: DragEvent, track: TrackId) {
		if (disabled || !isMaterialDrag(e)) return;
		e.preventDefault();
		dropHint = { at: snap(timeOf(e), [0, playhead, ...edges(clips)], SNAP_PX / pxPerSec), track };
	}

	function onDrop(e: DragEvent, track: TrackId) {
		if (disabled || !isMaterialDrag(e)) return;
		e.preventDefault();
		const id = Number(e.dataTransfer?.getData(MATERIAL_DRAG_TYPE));
		const at = dropHint?.at ?? timeOf(e);
		dropHint = null;
		if (Number.isInteger(id)) onDropMaterial(id, at, track);
	}

	function offsetOf(clip: Clip): number {
		if (drag?.type === 'move' && drag.moved && drag.ids.includes(clip.id))
			return (clip.at + drag.delta) * pxPerSec;
		return clip.at * pxPerSec;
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
	<div class="flex rounded-lg border border-gray-200 bg-gray-50">
		<!-- トラックの名前（横にスクロールしても残す） -->
		<div class="w-14 shrink-0 border-r border-gray-200 pt-8 text-xs text-gray-600">
			{#each TRACKS as track (track)}
				<div class="mb-1 flex items-center px-2 {track === 'video' ? 'h-12' : 'h-14'}">
					{TRACK_LABELS[track]}
				</div>
			{/each}
		</div>
		<div
			bind:this={scroller}
			class="min-w-0 flex-1 overflow-x-auto p-2"
			bind:clientWidth={viewport}
		>
			<div
				bind:this={area}
				class="relative touch-none select-none"
				style="width: {width}px"
				onpointermove={onPointerMove}
				onpointerup={onPointerUp}
				onpointercancel={onPointerCancel}
				role="presentation"
			>
				<div
					role="slider"
					tabindex="-1"
					aria-label="シーケンスの再生位置"
					aria-valuemin={0}
					aria-valuemax={total}
					aria-valuenow={playhead}
					class="relative mb-1 h-5 border-b border-gray-300 text-[10px] text-gray-500"
					onpointerdown={onRulerDown}
				>
					{#each ticks as t (t)}
						<span
							class="absolute top-0 border-l border-gray-300 pl-1"
							style="left: {t * pxPerSec}px">{formatTime(t)}</span
						>
					{/each}
				</div>
				{#each TRACKS as track (track)}
					<div
						data-track={track}
						role="presentation"
						class="relative mb-1 rounded {track === 'video' ? 'h-12' : 'h-14'} {drag?.type ===
							'move' &&
						drag.moved &&
						drag.toTrack === track
							? 'bg-blue-50'
							: 'bg-white/60'}"
						onpointerdown={(e) => onRowDown(e, track)}
						ondragover={(e) => onDragOver(e, track)}
						ondragleave={(e) => {
							// 子要素をまたぐときにも発火するため、行の外へ出たときだけ消す
							if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null))
								dropHint = null;
						}}
						ondrop={(e) => onDrop(e, track)}
					>
						{#if selectedGap?.track === track}
							<!-- 選んだ間（Delete で詰める） -->
							<div
								class="pointer-events-none absolute inset-y-0 rounded border-2 border-dashed border-orange-400 bg-orange-100/60"
								style="left: {selectedGap.start * pxPerSec}px; width: {(selectedGap.end -
									selectedGap.start) *
									pxPerSec}px"
							></div>
						{/if}
						{#each clips.filter((c) => c.track === track) as clip (clip.id)}
							{@const material = materials.get(clip.materialId)}
							{@const moving = drag?.type === 'move' && drag.moved && drag.ids.includes(clip.id)}
							{@const [fadeIn, fadeOut] = fitFades(clip.fadeIn, clip.fadeOut, clipLength(clip))}
							<div
								role="button"
								tabindex="0"
								data-clip-id={clip.id}
								aria-label="{TRACK_LABELS[track]}の区間: {material?.file.name ?? ''} {formatTime(
									clip.at
								)}〜{formatTime(clipEnd(clip))}"
								aria-pressed={selected.includes(clip.id)}
								class="absolute top-0 h-full overflow-hidden rounded border-2 bg-white {selected.includes(
									clip.id
								)
									? 'border-blue-600'
									: 'border-gray-300'} {moving ? 'z-10 opacity-70 shadow-lg' : ''}"
								style="left: {offsetOf(clip)}px; width: {clipLength(clip) * pxPerSec}px"
								onpointerdown={(e) => onClipDown(e, clip)}
							>
								{#if track !== 'video'}
									<div class="pointer-events-none absolute inset-0 top-4 px-2">
										<Waveform
											levels={material ? displayLevels(material) : null}
											start={clip.start}
											end={clip.end}
											gain={material?.audio.gain ?? 1}
											color={materialColor(clip.materialId)}
										/>
									</div>
								{/if}
								<p
									class="pointer-events-none flex items-center gap-1 truncate px-2 text-[11px] leading-4 text-gray-700"
									style="background: {materialColor(clip.materialId)}{track === 'video'
										? '55'
										: '22'}"
								>
									{#if clip.link !== null}
										<!-- 動画の映像と音が結ばれている -->
										<Icon icon="mdi:link-variant" class="h-3 w-3 shrink-0" />
									{/if}
									<span class="truncate">{material?.file.name}</span>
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
									onpointerdown={(e) => onEdgeDown(e, clip, 'start')}
									aria-hidden="true"
								></span>
								<span
									class="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-gray-400/30 hover:bg-blue-500/50"
									onpointerdown={(e) => onEdgeDown(e, clip, 'end')}
									aria-hidden="true"
								></span>
							</div>
						{/each}
						{#if dropHint?.track === track}
							<div
								class="pointer-events-none absolute -top-1 -bottom-1 z-20 w-0.5 bg-orange-500"
								style="left: {dropHint.at * pxPerSec - 1}px"
							></div>
						{/if}
					</div>
				{/each}
				<div
					class="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-red-500"
					style="left: {playhead * pxPerSec}px"
				></div>
			</div>
		</div>
	</div>
	<p class="mt-1 text-xs text-gray-500">
		ドラッグで移動（音声は音声1・2の間も移せる）・両端で長さを調整（端と再生位置に吸着）、Shift+クリックで複数選択。何もないところをクリックすると間を選び、Delete
		で詰める。Space 再生、←/→ 位置移動、S 分割、Delete 削除、Ctrl+D 複製、Ctrl+Z 元に戻す、Alt+←/→
		選択した区間を少し動かす
	</p>
</div>
