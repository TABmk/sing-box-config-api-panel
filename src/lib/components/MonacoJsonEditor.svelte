<script lang="ts">
	import { onMount } from 'svelte';

	import { ensureMonaco } from '$lib/monaco';

	let { value = $bindable(), readOnly = false, height = '32rem' } = $props<{
		value: string;
		readOnly?: boolean;
		height?: string;
	}>();

	let container = $state<HTMLDivElement | null>(null);
	let isReady = $state(false);

	let editor:
		| import('monaco-editor').editor.IStandaloneCodeEditor
		| null = null;
	let model: import('monaco-editor').editor.ITextModel | null = null;

	onMount(() => {
		let disposed = false;

		const setup = async () => {
			if (!container) {
				return;
			}

			const monaco = await ensureMonaco();

			if (disposed || !container) {
				return;
			}

			model = monaco.editor.createModel(value, 'json');
			editor = monaco.editor.create(container, {
				model,
				automaticLayout: true,
				minimap: { enabled: false },
				scrollBeyondLastLine: false,
				tabSize: 2,
				insertSpaces: true,
				wordWrap: 'off',
				padding: { top: 16, bottom: 16 },
				fontFamily: 'ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace',
				fontSize: 13,
				lineHeight: 24,
				readOnly,
				theme: 'panel-light',
				renderValidationDecorations: 'on',
				formatOnPaste: true,
				formatOnType: true
			});

			editor.onDidChangeModelContent(() => {
				if (!model) {
					return;
				}

				value = model.getValue();
			});

			isReady = true;
		};

		void setup();

		return () => {
			disposed = true;
			editor?.dispose();
			model?.dispose();
		};
	});

	$effect(() => {
		if (!model) {
			return;
		}

		if (model.getValue() !== value) {
			model.setValue(value);
		}
	});

	$effect(() => {
		editor?.updateOptions({ readOnly });
	});
</script>

<div
	class="relative overflow-hidden border border-slate-200 bg-slate-50/70"
	style={`height:${height};`}
>
	<div bind:this={container} class="h-full w-full"></div>

	{#if !isReady}
		<div class="pointer-events-none absolute inset-0 bg-slate-50/70"></div>
	{/if}
</div>
