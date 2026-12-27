<script lang="ts">
	import { onMount } from 'svelte';
	import { Mesh, MOUSE, Sphere, Vector3, WebGLRenderer } from 'three';
	import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
	import { STLLoader } from 'three/addons/loaders/STLLoader.js';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import MouseHint from './mouse-hint.svelte';
	import ResetButton from './reset-button.svelte';
	import Toolbar from './toolbar.svelte';
	import ToolbarGroup from './toolbar-group.svelte';
	import { rangedDownload } from './ranged-download';
	import { MOUSE_HINTS_3D } from './mouse-hints';
	import { addModel, createStlScene, frameModel } from './stl-scene';

	let { instanceId }: { instanceId: string } = $props();

	let container: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let phase: 'loading' | 'ready' | 'error' | 'no-webgl' = $state('loading');
	let progress = $state(0);
	let wireframe = $state(false);

	let resetView = () => {};
	let setWireframe: (value: boolean) => void = () => {};

	onMount(() => {
		let renderer: WebGLRenderer;
		try {
			renderer = new WebGLRenderer({ antialias: true, canvas });
		} catch (error) {
			console.error(error);
			phase = 'no-webgl';
			return;
		}
		renderer.setPixelRatio(window.devicePixelRatio);

		const { scene, camera, material } = createStlScene();
		const controls = new OrbitControls(camera, renderer.domElement);
		// Match the Cornerstone 3D view: middle button pans, right button zooms.
		controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.DOLLY };
		// Slower than the default, matching the Cornerstone 3D view.
		controls.rotateSpeed = 0.6;
		let bounds = new Sphere(new Vector3(), 1);
		let frame = 0;

		function render() {
			renderer.render(scene, camera);
		}

		function resize() {
			const { clientWidth, clientHeight } = container;
			if (!clientWidth || !clientHeight) return;
			renderer.setSize(clientWidth, clientHeight);
			camera.aspect = clientWidth / clientHeight;
			camera.updateProjectionMatrix();
			render();
		}

		resetView = () => {
			frameModel(camera, bounds);
			controls.target.copy(bounds.center);
			controls.update();
			render();
		};

		setWireframe = (value) => {
			material.wireframe = value;
			render();
		};

		controls.addEventListener('change', () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(render);
		});

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(container);

		const download = new AbortController();
		rangedDownload(
			`/api/files/${instanceId}`,
			(loaded, total) => (progress = (loaded / total) * 100),
			download.signal
		)
			.then((data) => {
				bounds = addModel(scene, new STLLoader().parse(data), material);
				resize();
				resetView();
				phase = 'ready';
			})
			.catch((error) => {
				if (download.signal.aborted) return;
				console.error(error);
				phase = 'error';
			});

		return () => {
			download.abort();
			cancelAnimationFrame(frame);
			resizeObserver.disconnect();
			controls.dispose();
			scene.traverse((object) => {
				if (object instanceof Mesh) object.geometry.dispose();
			});
			material.dispose();
			renderer.dispose();
		};
	});
</script>

<Toolbar label="Model tools">
	<ToolbarGroup>
		<Toggle
			size="sm"
			bind:pressed={
				() => wireframe,
				(value) => {
					wireframe = value;
					setWireframe(value);
				}
			}
		>
			Wireframe
		</Toggle>
	</ToolbarGroup>
	<ToolbarGroup>
		<ResetButton onclick={() => resetView()} />
	</ToolbarGroup>
</Toolbar>
<MouseHint text={MOUSE_HINTS_3D} />

<div class="dark relative min-h-0 flex-1 bg-viewport text-foreground">
	<div class="h-full w-full overflow-hidden" bind:this={container}>
		<canvas class="block" bind:this={canvas} aria-label="3D model"></canvas>
	</div>
	{#if phase !== 'ready'}
		<div class="absolute inset-0 flex items-center justify-center px-4 text-sm">
			{#if phase === 'error'}
				<p role="alert">This model could not be loaded. Reload the page to try again.</p>
			{:else if phase === 'no-webgl'}
				<p role="alert">
					This browser cannot display 3D models right now. Turn on hardware acceleration or restart
					the browser, then reload the page.
				</p>
			{:else}
				<div class="w-full max-w-xs text-center" role="status">
					<p>Loading model…</p>
					<Progress class="mt-3" value={progress} max={100} />
				</div>
			{/if}
		</div>
	{/if}
</div>
