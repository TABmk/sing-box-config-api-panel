<script lang="ts">
	import { onMount, setContext } from 'svelte';
	import { writable } from 'svelte/store';
	import {
		checkBackendHealth,
		getDefaultBackendConnection,
		getSingBoxStatus,
		loadBackendConnection,
		restartSingBox as restartSingBoxRequest,
		saveBackendConnection,
		sanitizeBackendConnection,
		type BackendConnection
	} from '$lib/backend';
	import { PREVIEW_CONNECTION } from '$lib/preview-data';
	import {
		BACKEND_UI_CONTEXT,
		type BackendHealthState,
		getDefaultSingBoxStatusState,
		mapCommandResponseToStatusState,
		type BackendUiContext
	} from '$lib/backend-ui';
	import { setViewportHeightVar } from '$lib/utils';

	let { children } = $props();

	let draftConnection = $state<BackendConnection>(getDefaultBackendConnection());
	let activeConnectionState = $state<BackendConnection>(getDefaultBackendConnection());
	let isModalOpen = $state(true);
	let isChecking = $state(false);
	let isReady = $state(false);
	let isRestartingState = $state(false);
	let errorMessage = $state('');
	let healthPollInterval: number | null = null;
	let initialRevealFrame: number | null = null;
	let isStartupScreenVisible = $state(true);
	let isInterfaceVisible = $state(false);
	const PREVIEW_MODE_STORAGE_KEY = 'sing-box-config-api.preview-mode';
	const GITHUB_REPO_URL = 'https://github.com/TABmk/sing-box-config-api-panel';
	const GITHUB_STARS_WIDGET_URL =
		'https://ghbtns.com/github-btn.html?user=TABmk&repo=sing-box-config-api-panel&type=star&count=true';

	const health = writable<BackendHealthState>({
		status: 'unknown',
		message: '',
		checkedAt: null
	});
	const singBoxStatus = writable(getDefaultSingBoxStatusState());
	const isRestarting = writable(false);
	const activeConnection = writable<BackendConnection>(getDefaultBackendConnection());
	const previewMode = writable(false);

	const savePreviewMode = (value: boolean) => {
		if (typeof localStorage === 'undefined') {
			return;
		}

		if (value) {
			localStorage.setItem(PREVIEW_MODE_STORAGE_KEY, '1');
		} else {
			localStorage.removeItem(PREVIEW_MODE_STORAGE_KEY);
		}
	};

	const loadPreviewMode = () => {
		if (typeof localStorage === 'undefined') {
			return false;
		}

		return localStorage.getItem(PREVIEW_MODE_STORAGE_KEY) === '1';
	};

	const openBackendModal = () => {
		draftConnection = sanitizeBackendConnection(activeConnectionState);
		errorMessage = '';
		isModalOpen = true;
	};

	const setRestarting = (value: boolean) => {
		isRestartingState = value;
		isRestarting.set(value);
	};

	const backendUiContext: BackendUiContext = {
		activeConnection,
		health,
		singBoxStatus,
		isRestarting,
		previewMode,
		openBackendModal,
		restartSingBox: async () => {
			if (isRestartingState || isChecking) {
				return;
			}

			setRestarting(true);

			try {
				if (activeConnectionState.host === PREVIEW_CONNECTION.host) {
					singBoxStatus.update((state) => ({
						...state,
						status: 'ok',
						message: 'Preview restart completed',
						stdout: 'Preview mode restart completed successfully.\nNo backend command was executed.',
						checkedAt: Date.now()
					}));
					return;
				}

				const response = await restartSingBoxRequest(activeConnectionState);
				singBoxStatus.set(mapCommandResponseToStatusState(response));
				await refreshHealth(false);
			} catch (error) {
				setSingBoxError(
					error instanceof Error ? error.message : 'Unable to restart sing-box'
				);
			} finally {
				setRestarting(false);
			}
		}
	};

	setContext(BACKEND_UI_CONTEXT, backendUiContext);

	const setHealthState = (status: BackendHealthState['status'], message = '') => {
		health.set({
			status,
			message,
			checkedAt: status === 'unknown' ? null : Date.now()
		});
	};

	const setSingBoxChecking = () => {
		singBoxStatus.update((state) => ({
			...state,
			status: 'checking',
			message: '',
			checkedAt: Date.now()
		}));
	};

	const setSingBoxError = (message: string) => {
		singBoxStatus.update((state) => ({
			...state,
			status: 'error',
			message,
			checkedAt: Date.now()
		}));
	};

	const stopHealthPolling = () => {
		if (healthPollInterval !== null) {
			window.clearInterval(healthPollInterval);
			healthPollInterval = null;
		}
	};

	const revealInterface = () => {
		if (typeof window === 'undefined') {
			isStartupScreenVisible = false;
			isInterfaceVisible = true;
			return;
		}

		if (initialRevealFrame !== null) {
			window.cancelAnimationFrame(initialRevealFrame);
		}

		initialRevealFrame = window.requestAnimationFrame(() => {
			isStartupScreenVisible = false;
			isInterfaceVisible = true;
			initialRevealFrame = null;
		});
	};

	const refreshHealth = async (showModalOnError = true) => {
		if (isChecking || isRestartingState) {
			return;
		}

		if (activeConnectionState.host === PREVIEW_CONNECTION.host) {
			setHealthState('ok', 'Preview mode');
			singBoxStatus.update((state) => ({
				...state,
				status: 'ok',
				message: 'Preview mode',
				checkedAt: Date.now()
			}));
			return;
		}

		try {
			await checkBackendHealth(activeConnectionState);
			setHealthState('ok');

			try {
				const commandResponse = await getSingBoxStatus(activeConnectionState);
				singBoxStatus.set(mapCommandResponseToStatusState(commandResponse));
			} catch (error) {
				setSingBoxError(
					error instanceof Error ? error.message : 'Unable to load sing-box status'
				);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unable to reach backend';

			stopHealthPolling();
			setHealthState('error', message);
			setSingBoxError(message);

			if (showModalOnError) {
				errorMessage = message;
				draftConnection = activeConnectionState;
				isModalOpen = true;
			}
		}
	};

	const startHealthPolling = () => {
		stopHealthPolling();

		healthPollInterval = window.setInterval(() => {
			if (!isModalOpen && activeConnectionState.host !== PREVIEW_CONNECTION.host) {
				void refreshHealth();
			}
		}, 10000);
	};

	const enterPreviewMode = (persist = true, isInitialAttempt = false) => {
		stopHealthPolling();
		activeConnectionState = { ...PREVIEW_CONNECTION };
		activeConnection.set(activeConnectionState);
		previewMode.set(true);
		setHealthState('ok', 'Preview mode');
		singBoxStatus.set({
			status: 'ok',
			message: 'Preview mode',
			checkedAt: Date.now(),
			stdout: 'Preview mode enabled.\nDashboard data is loaded from local mock data.',
			stderr: '',
			exitCode: 0,
			command: 'preview'
		});
		isModalOpen = false;
		isChecking = false;
		errorMessage = '';
		isReady = true;

		if (persist) {
			savePreviewMode(true);
		}

		if (isInitialAttempt) {
			revealInterface();
		}
	};

	const connect = async (shouldPersist = true, isInitialAttempt = false) => {
		const nextConnection = sanitizeBackendConnection(draftConnection);

		draftConnection = nextConnection;
		errorMessage = '';
		isChecking = true;
		setHealthState('checking');
		setSingBoxChecking();

		try {
			await checkBackendHealth(nextConnection);
			activeConnectionState = nextConnection;
			activeConnection.set(nextConnection);
			previewMode.set(false);

			if (shouldPersist) {
				saveBackendConnection(nextConnection);
			}

			savePreviewMode(false);

			isModalOpen = false;
			setHealthState('ok');

			try {
				const commandResponse = await getSingBoxStatus(nextConnection);
				singBoxStatus.set(mapCommandResponseToStatusState(commandResponse));
			} catch (error) {
				setSingBoxError(
					error instanceof Error ? error.message : 'Unable to load sing-box status'
				);
			}

			startHealthPolling();
		} catch (error) {
			stopHealthPolling();
			isModalOpen = true;
			errorMessage = error instanceof Error ? error.message : 'Unable to reach backend';
			setHealthState('error', errorMessage);
			setSingBoxError(errorMessage);
		} finally {
			isChecking = false;
			isReady = true;

			if (isInitialAttempt) {
				revealInterface();
			}
		}
	};

	onMount(() => {
		const cleanupViewport = setViewportHeightVar();
		const shouldStartInPreview = loadPreviewMode();
		const { connection: storedConnection, hasStoredConnection } = loadBackendConnection();

		draftConnection = storedConnection;
		activeConnectionState = storedConnection;
		activeConnection.set(storedConnection);
		isReady = !hasStoredConnection;

		if (shouldStartInPreview) {
			enterPreviewMode(false, true);
		} else if (hasStoredConnection) {
			void connect(false, true);
		} else {
			revealInterface();
		}

		return () => {
			stopHealthPolling();
			if (initialRevealFrame !== null) {
				window.cancelAnimationFrame(initialRevealFrame);
			}
			cleanupViewport?.();
		};
	});
</script>

<div class="relative min-h-[var(--min-height-screen-dynamic)]">
	<div
		class={[
			'transition-all duration-500 ease-out',
			!isReady || !isInterfaceVisible ? 'pointer-events-none opacity-0 translate-y-2' : '',
			isModalOpen ? 'select-none blur-[2px]' : ''
		]}
	>
		{@render children?.()}
	</div>

	{#if isStartupScreenVisible}
		<div class="fixed inset-0 z-40 bg-white"></div>
	{/if}

	{#if !isStartupScreenVisible && (!isReady || isModalOpen)}
		<div
			class={[
				'fixed inset-0 z-50 flex items-center justify-center bg-white/78 px-4 py-6 backdrop-blur-xl transition-all duration-500 ease-out',
				isInterfaceVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
			]}
		>
			<div
				class={[
					'w-full max-w-[26rem] rounded-[24px] border border-slate-200/80 bg-white px-5 py-5 shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08)] transition-all duration-500 ease-out sm:px-6 sm:py-6',
					isInterfaceVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
				]}
			>
				<div class="mb-5 flex items-start justify-between gap-3">
					<div>
						<div
							class="mb-3 inline-flex rounded-full bg-slate-100 px-3 py-1 font-ui text-[12px] font-semibold tracking-[0.02em] text-slate-600"
						>
							Backend
						</div>
						<h1 class="font-display text-[28px] leading-[1.1] font-medium text-ink">
							Connect
						</h1>
					</div>

					<div
						class={[
							'mt-1 h-2.5 w-2.5 rounded-full transition-colors',
							isChecking ? 'bg-slate-300' : 'bg-slate-200'
						]}
					></div>
				</div>

				<form
					class="space-y-3"
					autocomplete="off"
					onsubmit={(event) => {
						event.preventDefault();
						void connect();
					}}
				>
					<label class="block">
						<span class="mb-2 block font-ui text-[12px] font-medium text-soft">Host</span>
						<input
							bind:value={draftConnection.host}
							class="w-full rounded-[16px] border border-slate-200 bg-slate-50 px-4 py-3 font-ui text-[16px] leading-[1.5] text-ink outline-none transition focus:border-brand focus:bg-white"
							autocomplete="off"
							autocapitalize="none"
							autocorrect="off"
							disabled={isChecking}
							inputmode="url"
							name="backend-host"
							placeholder="127.0.0.1:17118"
							spellcheck="false"
							type="text"
						/>
					</label>

					<label class="block">
						<span class="mb-2 block font-ui text-[12px] font-medium text-soft">Secret</span>
						<input
							bind:value={draftConnection.secret}
							class="w-full rounded-[16px] border border-slate-200 bg-slate-50 px-4 py-3 font-ui text-[16px] leading-[1.5] text-ink outline-none transition focus:border-brand focus:bg-white"
							autocomplete="off"
							autocapitalize="none"
							autocorrect="off"
							disabled={isChecking}
							name="backend-secret"
							placeholder="xxx"
							spellcheck="false"
							type="text"
						/>
					</label>

					{#if errorMessage}
						<div
							class="rounded-[16px] border border-rose-200 bg-rose-50 px-4 py-3 font-ui text-[13px] leading-[1.5] text-rose-700"
						>
							{errorMessage}
						</div>
					{/if}

					<button
						class="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-[16px] bg-slate-950 px-4 py-3 font-ui text-[15px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-90"
						disabled={isChecking}
						type="submit"
					>
						{#if isChecking}
							<span
								class="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white"
							></span>
						{/if}
						<span>{isChecking ? 'Connecting' : 'Connect'}</span>
					</button>

					<button
						class="inline-flex w-full items-center justify-center rounded-[16px] bg-slate-100 px-4 py-3 font-ui text-[14px] font-medium text-slate-700 transition hover:bg-slate-200"
						onclick={() => {
							enterPreviewMode();
						}}
						type="button"
					>
						Preview mode
					</button>
				</form>
			</div>
		</div>
	{/if}

	<div class="pointer-events-none fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6">
		<div class="pointer-events-auto inline-flex items-center gap-2 rounded-[12px] border border-[rgba(0,0,0,0.1)] bg-white/96 px-3 py-2 shadow-[var(--shadow-card)] backdrop-blur-sm">
			<a
				class="font-ui text-[12px] font-medium tracking-[0.02em] text-[#615d59] transition hover:text-[rgba(0,0,0,0.95)]"
				href={GITHUB_REPO_URL}
				rel="noreferrer"
				target="_blank"
			>
				GitHub
			</a>
			<iframe
				class="block h-[20px] w-[110px] shrink-0 border-0"
				src={GITHUB_STARS_WIDGET_URL}
				title="GitHub stars"
			></iframe>
		</div>
	</div>
</div>
