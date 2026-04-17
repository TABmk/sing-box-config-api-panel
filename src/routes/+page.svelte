<script lang="ts">
	import { getContext, onMount, tick } from 'svelte';

	import {
		checkConfig,
		downloadSrsFile,
		getConfig,
		listBackups,
		listSrsFiles,
		restoreBackup,
		updateConfig,
		type BackupEntry,
		type CommandResponse,
		type ConfigFileResponse,
		type SrsEntry
	} from '$lib/backend';
	import {
		BACKEND_UI_CONTEXT,
		type BackendHealthState,
		type SingBoxStatusState,
		type BackendUiContext
	} from '$lib/backend-ui';
	import {
		createDiffLines,
		formatBytes,
		formatDateTime,
		formatJson,
		parseJson
	} from '$lib/json-ui';
	import {
		createRunetFreedomSelection,
		loadRunetFreedomCatalog,
		loadRunetFreedomState,
		saveRunetFreedomState,
		type RunetFreedomAction,
		type RunetFreedomCatalogItem,
		type RunetFreedomSelection
	} from '$lib/runetfreedom';
	import {
		createKaringGeoSelection,
		loadKaringGeoCatalog,
		loadKaringGeoState,
		saveKaringGeoState,
		type KaringGeoAction,
		type KaringGeoCatalogItem,
		type KaringGeoSelection
	} from '$lib/karing-geo';
	import {
		createClientRoutingEntry,
		loadClientRoutingState,
		saveClientRoutingState,
		type ClientRoutingAction,
		type ClientRoutingEntry
	} from '$lib/client-routing';
	import {
		createManualRuleEntry,
		loadManualRuleState,
		saveManualRuleState,
		type ManualRuleAction,
		type ManualRuleEntry
	} from '$lib/manual-rules';
	import {
		getPreviewDashboardState,
		PREVIEW_KARING_GEO_GEOIP,
		PREVIEW_KARING_GEO_GEOSITE,
		PREVIEW_RUNETFREEDOM_GEOIP,
		PREVIEW_RUNETFREEDOM_GEOSITE,
		type PreviewBackupSnapshot
	} from '$lib/preview-data';
	import MonacoJsonEditor from '$lib/components/MonacoJsonEditor.svelte';

	type DashboardTab = 'tools' | 'raw' | 'backups';
	type ToolTab = 'general' | 'rules' | 'clients' | 'proxy';
	type Notice = {
		tone: 'success' | 'error';
		text: string;
	};

	const {
		activeConnection,
		health,
		singBoxStatus,
		isRestarting,
		previewMode,
		openBackendModal,
		restartSingBox
	} = getContext<BackendUiContext>(BACKEND_UI_CONTEXT);

	const healthLabelMap: Record<BackendHealthState['status'], string> = {
		unknown: 'Unknown',
		checking: 'Checking',
		ok: 'Healthy',
		error: 'Offline'
	};

	const healthToneMap: Record<BackendHealthState['status'], string> = {
		unknown: 'bg-slate-200',
		checking: 'bg-slate-300',
		ok: 'bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.2)]',
		error: 'bg-rose-500 shadow-[0_0_15px_rgba(244,63,94,0.2)]'
	};

	const singBoxLabelMap: Record<SingBoxStatusState['status'], string> = {
		unknown: 'Unknown',
		checking: 'Checking',
		ok: 'Running',
		error: 'Problem'
	};

	const singBoxToneMap: Record<SingBoxStatusState['status'], string> = {
		unknown: 'bg-slate-200',
		checking: 'bg-slate-300',
		ok: 'bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.2)]',
		error: 'bg-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.2)]'
	};

	const tabs: Array<{ id: DashboardTab; label: string }> = [
		{ id: 'tools', label: 'Tools' },
		{ id: 'raw', label: 'Raw' },
		{ id: 'backups', label: 'Backups' }
	];
	const FOOTER_EMOJIS = ['❤️', '🧡', '💛', '💚', '🤖'] as const;

	let currentTab = $state<DashboardTab>('tools');
	let currentToolTab = $state<ToolTab>('general');
	let footerEmojiIndex = $state(0);
	let proxyUrlInput = $state('');
	let currentConfig = $state<ConfigFileResponse | null>(null);
	let backups = $state<BackupEntry[]>([]);
	let srsFiles = $state<SrsEntry[]>([]);
	let previewBackupSnapshots = $state<PreviewBackupSnapshot[]>([]);
	let rawDraft = $state('');
	let draftParseError = $state('');
	let isLoadingDashboard = $state(true);
	let isLoadingConfig = $state(false);
	let isLoadingBackups = $state(false);
	let isLoadingSrs = $state(false);
	let isValidating = $state(false);
	let isPreparingSave = $state(false);
	let isConfirmingSave = $state(false);
	let restoringBackupName = $state('');
	let isInstallingAntizapret = $state(false);

	onMount(() => {
		const intervalId = window.setInterval(() => {
			footerEmojiIndex = (footerEmojiIndex + 1) % FOOTER_EMOJIS.length;
		}, 5000);

		return () => {
			window.clearInterval(intervalId);
		};
	});
	let validationResult = $state<CommandResponse | null>(null);
	let configError = $state('');
	let backupsError = $state('');
	let notice = $state<Notice | null>(null);
	let diffModalOpen = $state(false);
	let pendingConfig = $state<unknown | null>(null);
	let pendingConfigRaw = $state('');
	let loadedConnectionKey = '';
	let antizapretAction = $state<'direct' | 'block' | 'proxy'>('direct');
	let runetFreedomEnabled = $state(false);
	let runetFreedomSelections = $state<RunetFreedomSelection[]>([]);
	let runetFreedomGeoipCatalog = $state<RunetFreedomCatalogItem[]>([]);
	let runetFreedomGeositeCatalog = $state<RunetFreedomCatalogItem[]>([]);
	let runetFreedomGeoipQuery = $state('');
	let runetFreedomGeositeQuery = $state('');
	let isLoadingRunetFreedomCatalog = $state(false);
	let hasRequestedRunetFreedomCatalog = $state(false);
	let runetFreedomCatalogError = $state('');
	let addingRunetFreedomKey = $state('');
	let loadedRunetFreedomStateKey = '';
	let karingGeoEnabled = $state(false);
	let karingGeoSelections = $state<KaringGeoSelection[]>([]);
	let karingGeoGeoipCatalog = $state<KaringGeoCatalogItem[]>([]);
	let karingGeoGeositeCatalog = $state<KaringGeoCatalogItem[]>([]);
	let karingGeoGeoipQuery = $state('');
	let karingGeoGeositeQuery = $state('');
	let isLoadingKaringGeoCatalog = $state(false);
	let hasRequestedKaringGeoCatalog = $state(false);
	let karingGeoCatalogError = $state('');
	let addingKaringGeoKey = $state('');
	let loadedKaringGeoStateKey = '';
	let clientRoutingEntries = $state<ClientRoutingEntry[]>([]);
	let clientRoutingIpInput = $state('');
	let clientRoutingNameInput = $state('');
	let editingClientRoutingCidr = $state('');
	let editingClientRoutingName = $state('');
	let loadedClientRoutingStateKey = '';
	let clientRoutingNameEditor = $state<HTMLInputElement | null>(null);
	let manualRules = $state<ManualRuleEntry[]>([]);
	let manualRuleNameInput = $state('');
	let manualRuleTextInput = $state('');
	let editingManualRuleId = $state('');
	let editingManualRuleName = $state('');
	let loadedManualRuleStateKey = '';
	let manualRuleNameEditor = $state<HTMLInputElement | null>(null);

	const ANTIZAPRET_TAG = 'antizapret';
	const ANTIZAPRET_FILE_NAME = 'antizapret.srs';
	const ANTIZAPRET_BLOCK_OUTBOUND_TAG = 'antizapret-block';
	const ANTIZAPRET_SOURCE_URL =
		'https://github.com/savely-krasovsky/antizapret-sing-box/releases/latest/download/antizapret.srs';
	const ANTIZAPRET_INFO_URL =
		'https://github.com/savely-krasovsky/antizapret-sing-box';
	const RUNETFREEDOM_INFO_URL = 'https://github.com/runetfreedom/russia-v2ray-rules-dat';
	const RUNETFREEDOM_TAG_PREFIX = 'runetfreedom-';
	const RUNETFREEDOM_BLOCK_OUTBOUND_TAG = 'runetfreedom-block';
	const KARING_GEO_INFO_URL = 'https://github.com/KaringX/karing-ruleset/tree/sing/geo';
	const KARING_GEO_TAG_PREFIX = 'karing-geo-';
	const KARING_GEO_BLOCK_OUTBOUND_TAG = 'karing-geo-block';
	const DEFAULT_SRS_DIR = '/etc/sing-box/srs';

	const makeClientCommandResult = (message: string): CommandResponse => ({
		command: 'local json parse',
		success: false,
		exit_code: null,
		stdout: '',
		stderr: message
	});

	const makePreviewCommandResult = (message: string): CommandResponse => ({
		command: 'preview validation',
		success: true,
		exit_code: 0,
		stdout: message,
		stderr: ''
	});

	const buildPreviewConfigResponse = (config: unknown, path = '/preview/config.json'): ConfigFileResponse => ({
		path,
		raw: formatJson(config),
		json: config as Record<string, unknown> | unknown[] | null,
		parse_error: null
	});

	const ensurePreviewSrsFile = (name: string, path: string) => {
		const nextFile: SrsEntry = {
			name,
			path,
			size_bytes: 24576,
			modified_at: new Date().toISOString()
		};

		srsFiles = [nextFile, ...srsFiles.filter((file) => file.name !== name)];
	};

	const isRecord = (value: unknown): value is Record<string, unknown> =>
		typeof value === 'object' && value !== null && !Array.isArray(value);

	const getRulesArray = (value: unknown) =>
		Array.isArray(value) ? value.filter(isRecord) : [];

	const getRuleSetArray = (value: unknown) =>
		Array.isArray(value) ? value.filter(isRecord) : [];

	const getRuleSetTags = (rule: Record<string, unknown>) =>
		Array.isArray(rule.rule_set)
			? rule.rule_set.filter((value): value is string => typeof value === 'string')
			: typeof rule.rule_set === 'string'
				? [rule.rule_set]
				: [];

	const includesUdpOnly = (value: unknown) =>
		value === 'udp' ||
		(Array.isArray(value) && value.length === 1 && value[0] === 'udp');

	const isProxyOutboundType = (type: string) =>
		type !== 'direct' && type !== 'block' && type !== 'dns';

	const getFirstOutboundTagByType = (config: unknown, outboundType: string) => {
		if (!isRecord(config)) {
			return '';
		}

		const outbounds = Array.isArray(config.outbounds) ? config.outbounds : [];

		for (const outbound of outbounds) {
			if (!isRecord(outbound)) {
				continue;
			}

			const tag = typeof outbound.tag === 'string' ? outbound.tag : '';
			const type = typeof outbound.type === 'string' ? outbound.type : '';

			if (tag && type === outboundType) {
				return tag;
			}
		}

		return '';
	};

	const ensureTypedOutbound = (
		config: Record<string, unknown>,
		outboundType: string,
		preferredTag: string
	) => {
		const outbounds = Array.isArray(config.outbounds) ? [...config.outbounds] : [];
		const existingIndex = outbounds.findIndex(
			(outbound) => isRecord(outbound) && typeof outbound.tag === 'string' && outbound.tag === preferredTag
		);

		if (existingIndex !== -1) {
			const existingOutbound = outbounds[existingIndex];

			if (!isRecord(existingOutbound)) {
				return preferredTag;
			}

			outbounds[existingIndex] = {
				...existingOutbound,
				type: outboundType,
				tag: preferredTag
			};
			config.outbounds = outbounds;

			return preferredTag;
		}

		const existingTagByType = getFirstOutboundTagByType(config, outboundType);

		if (existingTagByType) {
			return existingTagByType;
		}

		outbounds.push({
			type: outboundType,
			tag: preferredTag
		});
		config.outbounds = outbounds;

		return preferredTag;
	};

	const getPrimaryProxyOutboundTag = (config: unknown) => {
		if (!isRecord(config)) {
			return '';
		}

		const outbounds = Array.isArray(config.outbounds) ? config.outbounds : [];

		for (const outbound of outbounds) {
			if (!isRecord(outbound)) {
				continue;
			}

			const tag = typeof outbound.tag === 'string' ? outbound.tag : '';
			const type = typeof outbound.type === 'string' ? outbound.type : '';

			if (tag && type && isProxyOutboundType(type)) {
				return tag;
			}
		}

		return '';
	};

	const getPrimaryProxyOutboundIndex = (config: unknown) => {
		if (!isRecord(config)) {
			return -1;
		}

		const outbounds = Array.isArray(config.outbounds) ? config.outbounds : [];

		return outbounds.findIndex(
			(outbound) =>
				isRecord(outbound) &&
				typeof outbound.tag === 'string' &&
				typeof outbound.type === 'string' &&
				isProxyOutboundType(outbound.type)
		);
	};

	const isBroadUdpProxyRule = (rule: Record<string, unknown>, proxyOutbound: string) =>
		includesUdpOnly(rule.network) &&
		rule.outbound === proxyOutbound &&
		!('port' in rule) &&
		!('port_range' in rule) &&
		!('domain' in rule) &&
		!('domain_suffix' in rule) &&
		!('domain_keyword' in rule) &&
		!('domain_regex' in rule) &&
		!('ip_cidr' in rule) &&
		!('source_ip_cidr' in rule) &&
		!('rule_set' in rule) &&
		!('protocol' in rule);

	const getRouteState = (config: unknown) => {
		const proxyOutbound = getPrimaryProxyOutboundTag(config);

		if (!isRecord(config) || !proxyOutbound) {
			return {
				canToggle: false,
				enabled: false,
				proxyOutbound
			};
		}

		const route = isRecord(config.route) ? config.route : {};
		const finalOutbound = typeof route.final === 'string' ? route.final : '';
		const rules = getRulesArray(route.rules);
		const hasBroadUdpRule = rules.some((rule) => isBroadUdpProxyRule(rule, proxyOutbound));

		return {
			canToggle: true,
			enabled: finalOutbound === proxyOutbound && hasBroadUdpRule,
			proxyOutbound
		};
	};

	const getManagedRuleAction = (
		config: unknown,
		rule: Record<string, unknown>
	): RunetFreedomAction => {
		const proxyOutbound = getPrimaryProxyOutboundTag(config);
		const directOutbound = getFirstOutboundTagByType(config, 'direct');
		const blockOutbound = getFirstOutboundTagByType(config, 'block');

		if (blockOutbound && rule.outbound === blockOutbound) {
			return 'block';
		}

		if (rule.action === 'reject' || rule.outbound === 'block') {
			return 'block';
		}

		if (proxyOutbound && rule.outbound === proxyOutbound) {
			return 'proxy';
		}

		if (directOutbound && rule.outbound === directOutbound) {
			return 'direct';
		}

		return rule.outbound === 'direct' ? 'direct' : 'direct';
	};

	const getManagedRuleFields = (
		config: unknown,
		action: RunetFreedomAction
	): Record<string, unknown> => {
		if (action === 'proxy') {
			const proxyOutbound = getPrimaryProxyOutboundTag(config);

			if (!proxyOutbound) {
				throw new Error('No proxy outbound found.');
			}

			return {
				action: 'route',
				outbound: proxyOutbound
			};
		}

		if (action === 'direct') {
			const directOutbound = getFirstOutboundTagByType(config, 'direct');

			if (!directOutbound) {
				throw new Error('No direct outbound found.');
			}

			return {
				action: 'route',
				outbound: directOutbound
			};
		}

		const blockOutbound = getFirstOutboundTagByType(config, 'block');

		if (!blockOutbound) {
			throw new Error('No block outbound found.');
		}

		return {
			action: 'route',
			outbound: blockOutbound
		};
	};

	const isManagedClientRoutingRule = (rule: Record<string, unknown>) => {
		const sourceCidrs = Array.isArray(rule.source_ip_cidr)
			? rule.source_ip_cidr.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
			: [];

		if (sourceCidrs.length === 0) {
			return false;
		}

		for (const key of Object.keys(rule)) {
			if (!['source_ip_cidr', 'action', 'outbound'].includes(key)) {
				return false;
			}
		}

		return true;
	};

	const getClientRoutingRuleAction = (
		config: unknown,
		rule: Record<string, unknown>
	): Exclude<ClientRoutingAction, 'all'> => {
		const action = getManagedRuleAction(config, rule);

		return action === 'block' ? 'block' : 'direct';
	};

	const isValidIpv4Octet = (value: string) => {
		if (!/^\d{1,3}$/.test(value)) {
			return false;
		}

		const number = Number(value);

		return number >= 0 && number <= 255;
	};

	const normalizeClientRoutingCidr = (value: string) => {
		const trimmed = value.trim();

		if (!trimmed) {
			throw new Error('Enter an IP address or CIDR.');
		}

		const [ipPart, prefixPart] = trimmed.split('/');
		const octets = ipPart.split('.');

		if (octets.length !== 4 || octets.some((octet) => !isValidIpv4Octet(octet))) {
			throw new Error('Use a valid IPv4 address or CIDR.');
		}

		if (prefixPart === undefined) {
			return `${octets.join('.')}/32`;
		}

		if (!/^\d{1,2}$/.test(prefixPart)) {
			throw new Error('Use a valid CIDR prefix.');
		}

		const prefix = Number(prefixPart);

		if (prefix < 0 || prefix > 32) {
			throw new Error('Use a CIDR prefix between 0 and 32.');
		}

		return `${octets.join('.')}/${prefix}`;
	};

	const normalizeIpv4OrCidr = (value: string) => {
		const trimmed = value.trim();

		if (!trimmed) {
			throw new Error('Empty IP value.');
		}

		return normalizeClientRoutingCidr(trimmed);
	};

	const normalizeManualDomain = (value: string) => {
		const normalized = value.trim().toLowerCase().replace(/\.$/, '');

		if (
			!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/i.test(
				normalized
			)
		) {
			throw new Error('Invalid domain.');
		}

		return normalized;
	};

	const parseManualRuleText = (rawText: string) => {
		const ipCidrs: string[] = [];
		const domains: string[] = [];
		const ipSeen = new Set<string>();
		const domainSeen = new Set<string>();
		const tokenPattern =
			/\b\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?\b|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}\b/gi;

		for (const line of rawText.split('\n')) {
			const matches = line.match(tokenPattern) ?? [];

			for (const token of matches) {
				if (token.includes('.')) {
					try {
						const cidr = normalizeIpv4OrCidr(token);

						if (!ipSeen.has(cidr)) {
							ipSeen.add(cidr);
							ipCidrs.push(cidr);
						}
						continue;
					} catch {
						// Fall through to domain parsing.
					}
				}

				try {
					const domain = normalizeManualDomain(token);

					if (!domainSeen.has(domain)) {
						domainSeen.add(domain);
						domains.push(domain);
					}
				} catch {
					// Ignore non-domain tokens.
				}
			}
		}

		if (ipCidrs.length === 0 && domains.length === 0) {
			throw new Error('Add at least one IP, CIDR, or domain.');
		}

		return {
			ipCidrs,
			domains
		};
	};

	const getManualRuleSignature = (
		value:
			| ManualRuleEntry
			| {
					action: ManualRuleAction;
					ipCidrs: string[];
					domains: string[];
			  }
	) => {
		const parsed =
			'rawText' in value
				? parseManualRuleText(value.rawText)
				: {
						ipCidrs: value.ipCidrs,
						domains: value.domains
					};

		return JSON.stringify({
			action: value.action,
			ipCidrs: [...parsed.ipCidrs].sort(),
			domains: [...parsed.domains].sort()
		});
	};

	const isManagedManualRule = (rule: Record<string, unknown>) => {
		const ipCidrs = Array.isArray(rule.ip_cidr)
			? rule.ip_cidr.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
			: [];
		const domains = Array.isArray(rule.domain_suffix)
			? rule.domain_suffix.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
			: [];

		if (ipCidrs.length === 0 && domains.length === 0) {
			return false;
		}

		for (const key of Object.keys(rule)) {
			if (!['ip_cidr', 'domain_suffix', 'action', 'outbound'].includes(key)) {
				return false;
			}
		}

		return true;
	};

	const getAntizapretRuleState = (config: unknown) => {
		if (!isRecord(config)) {
			return {
				enabled: false,
				action: 'direct' as 'direct' | 'block' | 'proxy'
			};
		}

		const route = isRecord(config.route) ? config.route : {};
		const rules = getRulesArray(route.rules);
		const matchingRule = rules.find((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));

		if (!matchingRule) {
			return {
				enabled: false,
				action: 'direct' as 'direct' | 'block' | 'proxy'
			};
		}

		return {
			enabled: true,
			action: getManagedRuleAction(config, matchingRule)
		};
	};

	const getAntizapretRuleFields = (
		config: unknown,
		action: 'direct' | 'block' | 'proxy'
	): Record<string, unknown> => getManagedRuleFields(config, action);

	const applyAntizapretRuleFields = (
		rule: Record<string, unknown>,
		config: unknown,
		action: 'direct' | 'block' | 'proxy'
	) => {
		const nextRule: Record<string, unknown> = {
			...rule,
			rule_set: ANTIZAPRET_TAG
		};

		delete nextRule.outbound;
		delete nextRule.action;
		delete nextRule.method;
		delete nextRule.no_drop;

		return {
			...nextRule,
			...getAntizapretRuleFields(config, action)
		};
	};

	const stripDeprecatedInboundSniffFields = (config: Record<string, unknown>) => {
		const inbounds = Array.isArray(config.inbounds) ? [...config.inbounds] : [];
		let changed = false;

		for (let index = 0; index < inbounds.length; index += 1) {
			const inbound = inbounds[index];

			if (!isRecord(inbound)) {
				continue;
			}

			const nextInbound: Record<string, unknown> = { ...inbound };
			let inboundChanged = false;

			for (const field of [
				'sniff',
				'sniff_override_destination',
				'sniff_timeout',
				'domain_strategy',
				'udp_disable_domain_unmapping'
			]) {
				if (field in nextInbound) {
					delete nextInbound[field];
					inboundChanged = true;
				}
			}

			if (inboundChanged) {
				inbounds[index] = nextInbound;
				changed = true;
			}
		}

		if (changed) {
			config.inbounds = inbounds;
		}

		return changed;
	};

	const ensureAntizapretSniffRule = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const sniffRule = {
			action: 'sniff',
			sniffer: ['tls', 'http', 'quic'],
			timeout: '1s'
		};
		const sniffRuleIndex = rules.findIndex((rule) => rule.action === 'sniff');

		if (sniffRuleIndex !== -1) {
			const existingRule = rules[sniffRuleIndex];
			rules.splice(sniffRuleIndex, 1);
			rules.unshift({
				...existingRule,
				...sniffRule
			});
			route.rules = rules;
			config.route = route;
			return sniffRuleIndex !== 0;
		}

		rules.unshift(sniffRule);
		route.rules = rules;
		config.route = route;

		return true;
	};

	const normalizeAntizapretRuleOrder = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const antizapretRuleIndex = rules.findIndex((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));

		if (antizapretRuleIndex === -1) {
			return false;
		}

		const antizapretRule = rules[antizapretRuleIndex];
		rules.splice(antizapretRuleIndex, 1);

		const sniffRuleIndex = rules.findIndex((rule) => rule.action === 'sniff');
		const clientRuleIndexes = rules
			.map((rule, index) => (isManagedClientRoutingRule(rule) ? index : -1))
			.filter((index) => index !== -1);
		const insertIndex =
			clientRuleIndexes.length > 0
				? clientRuleIndexes[clientRuleIndexes.length - 1] + 1
				: sniffRuleIndex === -1
					? 0
					: sniffRuleIndex + 1;
		rules.splice(insertIndex, 0, antizapretRule);

		route.rules = rules;
		config.route = route;

		return antizapretRuleIndex !== insertIndex;
	};

	const refreshAntizapretMatching = (config: Record<string, unknown>) => {
		const removedLegacySniff = stripDeprecatedInboundSniffFields(config);
		const sniffRuleChanged = ensureAntizapretSniffRule(config);
		const antizapretRuleMoved = normalizeAntizapretRuleOrder(config);

		return removedLegacySniff || sniffRuleChanged || antizapretRuleMoved;
	};

	const prepareAntizapretConfig = (
		config: Record<string, unknown>,
		action: 'direct' | 'block' | 'proxy'
	) => {
		if (action === 'block') {
			ensureTypedOutbound(config, 'block', ANTIZAPRET_BLOCK_OUTBOUND_TAG);
		}

		return refreshAntizapretMatching(config);
	};

	const normalizeClientRoutingRuleOrder = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const managedRules = rules.filter(isManagedClientRoutingRule);

		if (managedRules.length === 0) {
			return false;
		}

		const keptRules = rules.filter((rule) => !isManagedClientRoutingRule(rule));
		const sniffRuleIndex = keptRules.findIndex((rule) => rule.action === 'sniff');
		const normalizedRules = [...keptRules];
		const insertIndex = sniffRuleIndex === -1 ? 0 : sniffRuleIndex + 1;

		normalizedRules.splice(insertIndex, 0, ...managedRules);
		route.rules = normalizedRules;
		config.route = route;

		return normalizedRules.some((rule, index) => rules[index] !== rule);
	};

	const extractClientRoutingEntriesFromConfig = (config: unknown) => {
		if (!isRecord(config)) {
			return [] as ClientRoutingEntry[];
		}

		const route = isRecord(config.route) ? config.route : {};
		const rules = getRulesArray(route.rules);
		const entries: ClientRoutingEntry[] = [];

		for (const rule of rules) {
			if (!isManagedClientRoutingRule(rule)) {
				continue;
			}

			const action = getClientRoutingRuleAction(config, rule);
			const sourceCidrs = Array.isArray(rule.source_ip_cidr)
				? rule.source_ip_cidr.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
				: [];

			for (const cidr of sourceCidrs) {
				entries.push(createClientRoutingEntry(cidr, '', action));
			}
		}

		return entries.sort((left, right) => left.cidr.localeCompare(right.cidr));
	};

	const extractManualRulesFromConfig = (config: unknown) => {
		if (!isRecord(config)) {
			return [] as ManualRuleEntry[];
		}

		const route = isRecord(config.route) ? config.route : {};
		const rules = getRulesArray(route.rules);
		const entries: ManualRuleEntry[] = [];

		for (const rule of rules) {
			if (!isManagedManualRule(rule)) {
				continue;
			}

			const ipCidrs = Array.isArray(rule.ip_cidr)
				? rule.ip_cidr.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
				: [];
			const domains = Array.isArray(rule.domain_suffix)
				? rule.domain_suffix.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
				: [];
			const rawText = [...ipCidrs, ...domains].join('\n');

			entries.push(
				createManualRuleEntry({
					rawText,
					action: getManagedRuleAction(config, rule),
					enabled: true
				})
			);
		}

		return entries;
	};

	const persistClientRoutingEntries = (entries: ClientRoutingEntry[]) => {
		saveClientRoutingState($activeConnection.host, entries);
	};

	const persistManualRules = (entries: ManualRuleEntry[]) => {
		saveManualRuleState($activeConnection.host, entries);
	};

	const mergeClientRoutingState = (
		configEntries: ClientRoutingEntry[],
		storedEntries: ClientRoutingEntry[]
	) => {
		const storedByCidr = new Map(storedEntries.map((entry) => [entry.cidr, entry]));
		const merged = configEntries.map((entry) => {
			const storedEntry = storedByCidr.get(entry.cidr);

			return {
				...entry,
				name: storedEntry?.name ?? entry.name
			};
		});

		for (const entry of storedEntries) {
			if (entry.action !== 'all' || merged.some((current) => current.cidr === entry.cidr)) {
				continue;
			}

			merged.push(entry);
		}

		return merged.sort((left, right) => left.cidr.localeCompare(right.cidr));
	};

	const applyClientRoutingStateToConfig = (
		config: Record<string, unknown>,
		entries: ClientRoutingEntry[]
	) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const existingRules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const rules = existingRules.filter((rule) => !isManagedClientRoutingRule(rule));
		const directCidrs = entries
			.filter((entry) => entry.action === 'direct')
			.map((entry) => entry.cidr);
		const blockCidrs = entries
			.filter((entry) => entry.action === 'block')
			.map((entry) => entry.cidr);

		if (directCidrs.length > 0) {
			rules.push({
				source_ip_cidr: directCidrs,
				...getManagedRuleFields(config, 'direct')
			});
		}

		if (blockCidrs.length > 0) {
			ensureTypedOutbound(config, 'block', 'client-routing-block');
			rules.push({
				source_ip_cidr: blockCidrs,
				...getManagedRuleFields(config, 'block')
			});
		}

		route.rules = rules;
		config.route = route;

		return refreshManagedRulesMatching(config);
	};

	const mergeManualRuleState = (configEntries: ManualRuleEntry[], storedEntries: ManualRuleEntry[]) => {
		const storedBySignature = new Map(
			storedEntries.filter((entry) => entry.enabled).map((entry) => [getManualRuleSignature(entry), entry])
		);
		const merged = configEntries.map((entry) => {
			const storedEntry = storedBySignature.get(getManualRuleSignature(entry));

			return storedEntry
				? {
						...storedEntry,
						rawText: entry.rawText,
						action: entry.action,
						enabled: true
					}
				: entry;
		});

		for (const entry of storedEntries) {
			if (!entry.enabled) {
				merged.push(entry);
			}
		}

		return merged;
	};

	const normalizeManualRuleOrder = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const managedRules = rules.filter(isManagedManualRule);

		if (managedRules.length === 0) {
			return false;
		}

		const keptRules = rules.filter((rule) => !isManagedManualRule(rule));
		const clientRuleIndexes = keptRules
			.map((rule, index) => (isManagedClientRoutingRule(rule) ? index : -1))
			.filter((index) => index !== -1);
		const sniffRuleIndex = keptRules.findIndex((rule) => rule.action === 'sniff');
		const insertIndex =
			clientRuleIndexes.length > 0
				? clientRuleIndexes[clientRuleIndexes.length - 1] + 1
				: sniffRuleIndex === -1
					? 0
					: sniffRuleIndex + 1;
		const normalizedRules = [...keptRules];

		normalizedRules.splice(insertIndex, 0, ...managedRules);
		route.rules = normalizedRules;
		config.route = route;

		return normalizedRules.some((rule, index) => rules[index] !== rule);
	};

	const applyManualRuleStateToConfig = (config: Record<string, unknown>, entries: ManualRuleEntry[]) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const existingRules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const rules = existingRules.filter((rule) => !isManagedManualRule(rule));

		for (const entry of entries) {
			if (!entry.enabled) {
				continue;
			}

			const parsed = parseManualRuleText(entry.rawText);

			rules.push({
				...(parsed.ipCidrs.length > 0 ? { ip_cidr: parsed.ipCidrs } : {}),
				...(parsed.domains.length > 0 ? { domain_suffix: parsed.domains } : {}),
				...getManagedRuleFields(config, entry.action)
			});
		}

		route.rules = rules;
		config.route = route;

		return refreshManagedRulesMatching(config) || normalizeManualRuleOrder(config);
	};

	const buildRunetFreedomTag = (selection: Pick<RunetFreedomSelection, 'kind' | 'name'>) =>
		`${RUNETFREEDOM_TAG_PREFIX}${selection.kind}-${selection.name}`;

	const isRunetFreedomTag = (tag: string) => tag.startsWith(RUNETFREEDOM_TAG_PREFIX);

	const getRunetFreedomRuleSetPath = (selection: RunetFreedomSelection) =>
		srsFiles.find((file) => file.name === selection.fileName)?.path ??
		`${DEFAULT_SRS_DIR}/${selection.fileName}`;

	const extractRunetFreedomSelectionsFromConfig = (config: unknown) => {
		if (!isRecord(config)) {
			return [] as RunetFreedomSelection[];
		}

		const route = isRecord(config.route) ? config.route : {};
		const ruleSetEntries = getRuleSetArray(route.rule_set);
		const rules = getRulesArray(route.rules);

		return ruleSetEntries
			.filter((entry) => typeof entry.tag === 'string' && isRunetFreedomTag(entry.tag))
			.map((entry) => {
				const tag = entry.tag as string;
				const kind = tag.startsWith(`${RUNETFREEDOM_TAG_PREFIX}geoip-`) ? 'geoip' : 'geosite';
				const name = tag.replace(`${RUNETFREEDOM_TAG_PREFIX}${kind}-`, '');
				const matchingRule = rules.find((rule) => getRuleSetTags(rule).includes(tag));
				const selection = createRunetFreedomSelection(
					{
						key: `${kind}:${name}`,
						kind,
						name,
						fileName: `${name}.srs`,
						sourceUrl:
							kind === 'geoip'
								? `https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geoip/${name}.srs`
								: `https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geosite/${name}.srs`,
						downloadUrl:
							kind === 'geoip'
								? `https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geoip/${name}.srs`
								: `https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geosite/${name}.srs`
					},
					matchingRule ? getManagedRuleAction(config, matchingRule) : 'direct'
				);

				return selection;
			})
			.sort((left, right) => left.name.localeCompare(right.name));
	};

	const normalizeRunetFreedomRuleOrder = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const managedRules = rules.filter((rule) => getRuleSetTags(rule).some(isRunetFreedomTag));

		if (managedRules.length === 0) {
			return false;
		}

		const keptRules = rules.filter((rule) => !getRuleSetTags(rule).some(isRunetFreedomTag));
		const sniffRuleIndex = keptRules.findIndex((rule) => rule.action === 'sniff');
		const antizapretRuleIndex = keptRules.findIndex((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));
		const insertIndex = antizapretRuleIndex !== -1 ? antizapretRuleIndex + 1 : sniffRuleIndex + 1;
		const normalizedRules = [...keptRules];

		normalizedRules.splice(Math.max(insertIndex, 0), 0, ...managedRules);
		route.rules = normalizedRules;
		config.route = route;

		return normalizedRules.some((rule, index) => rules[index] !== rule);
	};

	const refreshManagedRulesMatching = (config: Record<string, unknown>) => {
		const clientRoutingChanged = normalizeClientRoutingRuleOrder(config);
		const manualRuleChanged = normalizeManualRuleOrder(config);
		const antizapretChanged = refreshAntizapretMatching(config);
		const runetFreedomChanged = normalizeRunetFreedomRuleOrder(config);
		const karingGeoChanged = normalizeKaringGeoRuleOrder(config);

		return (
			clientRoutingChanged ||
			manualRuleChanged ||
			antizapretChanged ||
			runetFreedomChanged ||
			karingGeoChanged
		);
	};

	const applyRunetFreedomStateToConfig = (
		config: Record<string, unknown>,
		selections: RunetFreedomSelection[],
		enabled: boolean
	) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const existingRules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const existingRuleSetEntries = getRuleSetArray(route.rule_set).map((entry) => ({ ...entry }));
		const rules = existingRules.filter((rule) => !getRuleSetTags(rule).some(isRunetFreedomTag));
		const ruleSetEntries = existingRuleSetEntries.filter(
			(entry) => !(typeof entry.tag === 'string' && isRunetFreedomTag(entry.tag))
		);

		if (enabled && selections.length > 0) {
			if (selections.some((selection) => selection.action === 'block')) {
				ensureTypedOutbound(config, 'block', RUNETFREEDOM_BLOCK_OUTBOUND_TAG);
			}

			for (const selection of selections) {
				const tag = buildRunetFreedomTag(selection);

				ruleSetEntries.push({
					type: 'local',
					format: 'binary',
					tag,
					path: getRunetFreedomRuleSetPath(selection)
				});

				rules.push({
					rule_set: tag,
					...getManagedRuleFields(config, selection.action)
				});
			}
		}

		route.rules = rules;
		route.rule_set = ruleSetEntries;
		config.route = route;

		return enabled && selections.length > 0 ? refreshManagedRulesMatching(config) : false;
	};

	const applyKaringGeoStateToConfig = (
		config: Record<string, unknown>,
		selections: KaringGeoSelection[],
		enabled: boolean
	) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const existingRules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const existingRuleSetEntries = getRuleSetArray(route.rule_set).map((entry) => ({ ...entry }));
		const rules = existingRules.filter((rule) => !getRuleSetTags(rule).some(isKaringGeoTag));
		const ruleSetEntries = existingRuleSetEntries.filter(
			(entry) => !(typeof entry.tag === 'string' && isKaringGeoTag(entry.tag))
		);

		if (enabled && selections.length > 0) {
			if (selections.some((selection) => selection.action === 'block')) {
				ensureTypedOutbound(config, 'block', KARING_GEO_BLOCK_OUTBOUND_TAG);
			}

			for (const selection of selections) {
				const tag = buildKaringGeoTag(selection);

				ruleSetEntries.push({
					type: 'local',
					format: 'binary',
					tag,
					path: getKaringGeoRuleSetPath(selection)
				});

				rules.push({
					rule_set: tag,
					...getManagedRuleFields(config, selection.action)
				});
			}
		}

		route.rules = rules;
		route.rule_set = ruleSetEntries;
		config.route = route;

		return enabled && selections.length > 0 ? refreshManagedRulesMatching(config) : false;
	};

	const buildKaringGeoTag = (selection: Pick<KaringGeoSelection, 'kind' | 'name'>) =>
		`${KARING_GEO_TAG_PREFIX}${selection.kind}-${selection.name}`;

	const isKaringGeoTag = (tag: string) => tag.startsWith(KARING_GEO_TAG_PREFIX);

	const getKaringGeoRuleSetPath = (selection: KaringGeoSelection) =>
		srsFiles.find((file) => file.name === selection.fileName)?.path ??
		`${DEFAULT_SRS_DIR}/${selection.fileName}`;

	const extractKaringGeoSelectionsFromConfig = (config: unknown) => {
		if (!isRecord(config)) {
			return [] as KaringGeoSelection[];
		}

		const route = isRecord(config.route) ? config.route : {};
		const ruleSetEntries = getRuleSetArray(route.rule_set);
		const rules = getRulesArray(route.rules);

		return ruleSetEntries
			.filter((entry) => typeof entry.tag === 'string' && isKaringGeoTag(entry.tag))
			.map((entry) => {
				const tag = entry.tag as string;
				const kind = tag.startsWith(`${KARING_GEO_TAG_PREFIX}geoip-`) ? 'geoip' : 'geosite';
				const name = tag.replace(`${KARING_GEO_TAG_PREFIX}${kind}-`, '');
				const matchingRule = rules.find((rule) => getRuleSetTags(rule).includes(tag));
				const selection = createKaringGeoSelection(
					{
						key: `${kind}:${name}`,
						kind,
						name,
						fileName: `${name}.srs`,
						sourceUrl:
							kind === 'geoip'
								? `https://github.com/KaringX/karing-ruleset/blob/sing/geo/geoip/${name}.srs`
								: `https://github.com/KaringX/karing-ruleset/blob/sing/geo/geosite/${name}.srs`,
						downloadUrl:
							kind === 'geoip'
								? `https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geoip/${name}.srs`
								: `https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geosite/${name}.srs`
					},
					matchingRule ? getManagedRuleAction(config, matchingRule) : 'direct'
				);

				return selection;
			})
			.sort((left, right) => left.name.localeCompare(right.name));
	};

	const normalizeKaringGeoRuleOrder = (config: Record<string, unknown>) => {
		const route = isRecord(config.route) ? { ...config.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const managedRules = rules.filter((rule) => getRuleSetTags(rule).some(isKaringGeoTag));

		if (managedRules.length === 0) {
			return false;
		}

		const keptRules = rules.filter((rule) => !getRuleSetTags(rule).some(isKaringGeoTag));
		const runetFreedomRuleIndexes = keptRules
			.map((rule, index) => (getRuleSetTags(rule).some(isRunetFreedomTag) ? index : -1))
			.filter((index) => index !== -1);
		const antizapretRuleIndex = keptRules.findIndex((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));
		const sniffRuleIndex = keptRules.findIndex((rule) => rule.action === 'sniff');
		const insertIndex =
			runetFreedomRuleIndexes.length > 0
				? runetFreedomRuleIndexes[runetFreedomRuleIndexes.length - 1] + 1
				: antizapretRuleIndex !== -1
					? antizapretRuleIndex + 1
					: sniffRuleIndex + 1;
		const normalizedRules = [...keptRules];

		normalizedRules.splice(Math.max(insertIndex, 0), 0, ...managedRules);
		route.rules = normalizedRules;
		config.route = route;

		return normalizedRules.some((rule, index) => rules[index] !== rule);
	};

	const parsedDraftConfig = $derived.by(() => {
		try {
			return parseJson(rawDraft);
		} catch {
			return null;
		}
	});

	const generalRouteState = $derived(getRouteState(parsedDraftConfig));
	const currentProxyOutbound = $derived.by(() => {
		if (!isRecord(parsedDraftConfig)) {
			return null;
		}

		const index = getPrimaryProxyOutboundIndex(parsedDraftConfig);
		const outbounds = Array.isArray(parsedDraftConfig.outbounds) ? parsedDraftConfig.outbounds : [];
		const outbound = index >= 0 ? outbounds[index] : null;

		return isRecord(outbound) ? outbound : null;
	});

	const currentProxySummary = $derived.by(() => {
		if (!currentProxyOutbound) {
			return {
				tag: '',
				server: '',
				type: ''
			};
		}

		return {
			tag: typeof currentProxyOutbound.tag === 'string' ? currentProxyOutbound.tag : '',
			server:
				typeof currentProxyOutbound.server === 'string' &&
				typeof currentProxyOutbound.server_port === 'number'
					? `${currentProxyOutbound.server}:${currentProxyOutbound.server_port}`
					: '',
			type: typeof currentProxyOutbound.type === 'string' ? currentProxyOutbound.type : ''
		};
	});

	const antizapretInstalledFile = $derived.by(
		() => srsFiles.find((file) => file.name === ANTIZAPRET_FILE_NAME) ?? null
	);
	const antizapretRuleState = $derived(getAntizapretRuleState(parsedDraftConfig));
	const runetFreedomSelectionKeys = $derived.by(
		() => new Set(runetFreedomSelections.map((selection) => selection.key))
	);
	const filteredRunetFreedomGeoipCatalog = $derived.by(() => {
		const query = runetFreedomGeoipQuery.trim().toLowerCase();
		const resultLimit = query ? 10 : 3;

		return runetFreedomGeoipCatalog
			.filter((item) => !runetFreedomSelectionKeys.has(item.key))
			.filter((item) => !query || item.name.toLowerCase().includes(query))
			.slice(0, resultLimit);
	});
	const filteredRunetFreedomGeositeCatalog = $derived.by(() => {
		const query = runetFreedomGeositeQuery.trim().toLowerCase();
		const resultLimit = query ? 10 : 3;

		return runetFreedomGeositeCatalog
			.filter((item) => !runetFreedomSelectionKeys.has(item.key))
			.filter((item) => !query || item.name.toLowerCase().includes(query))
			.slice(0, resultLimit);
	});
	const karingGeoSelectionKeys = $derived.by(() => new Set(karingGeoSelections.map((selection) => selection.key)));
	const filteredKaringGeoGeoipCatalog = $derived.by(() => {
		const query = karingGeoGeoipQuery.trim().toLowerCase();
		const resultLimit = query ? 10 : 3;

		return karingGeoGeoipCatalog
			.filter((item) => !karingGeoSelectionKeys.has(item.key))
			.filter((item) => !query || item.name.toLowerCase().includes(query))
			.slice(0, resultLimit);
	});
	const filteredKaringGeoGeositeCatalog = $derived.by(() => {
		const query = karingGeoGeositeQuery.trim().toLowerCase();
		const resultLimit = query ? 10 : 3;

		return karingGeoGeositeCatalog
			.filter((item) => !karingGeoSelectionKeys.has(item.key))
			.filter((item) => !query || item.name.toLowerCase().includes(query))
			.slice(0, resultLimit);
	});

	const getRequiredSearchParam = (searchParams: URLSearchParams, key: string, label: string) => {
		const value = searchParams.get(key)?.trim() ?? '';

		if (!value) {
			throw new Error(`VLESS URL is missing ${label}.`);
		}

		return value;
	};

	const parseVlessUrlToOutbound = (link: string, existingTag: string) => {
		const trimmed = link.trim();

		if (!trimmed) {
			throw new Error('Paste a VLESS URL first.');
		}

		let url: URL;

		try {
			url = new URL(trimmed);
		} catch {
			throw new Error('Invalid VLESS URL.');
		}

		if (url.protocol !== 'vless:') {
			throw new Error('Only VLESS URLs are supported here.');
		}

		const uuid = decodeURIComponent(url.username).trim();

		if (!uuid) {
			throw new Error('VLESS URL is missing UUID.');
		}

		const server = url.hostname.trim();
		const serverPort = Number(url.port);

		if (!server) {
			throw new Error('VLESS URL is missing server address.');
		}

		if (!Number.isInteger(serverPort) || serverPort < 1 || serverPort > 65535) {
			throw new Error('VLESS URL has an invalid port.');
		}

		const searchParams = url.searchParams;
		const transportType = (searchParams.get('type') ?? 'tcp').trim().toLowerCase();
		const security = (searchParams.get('security') ?? 'none').trim().toLowerCase();
		const encryption = (searchParams.get('encryption') ?? 'none').trim().toLowerCase();

		if (encryption && encryption !== 'none') {
			throw new Error('Only VLESS URLs with encryption=none are supported.');
		}

		if (transportType !== 'tcp') {
			throw new Error(`Unsupported VLESS transport: ${transportType}.`);
		}

		if (security && security !== 'none' && security !== 'tls' && security !== 'reality') {
			throw new Error(`Unsupported VLESS security mode: ${security}.`);
		}

		const outbound: Record<string, unknown> = {
			type: 'vless',
			tag: existingTag || decodeURIComponent(url.hash.slice(1)).trim() || 'vless-out',
			server,
			server_port: serverPort,
			uuid,
			network: 'tcp'
		};

		const flow = searchParams.get('flow')?.trim();

		if (flow) {
			outbound.flow = flow;
		}

		if (security !== 'none') {
			const tls: Record<string, unknown> = {
				enabled: true
			};
			const serverName = searchParams.get('sni')?.trim();
			const alpn = (searchParams.get('alpn') ?? '')
				.split(',')
				.map((value) => value.trim())
				.filter(Boolean);
			const fingerprint = searchParams.get('fp')?.trim();

			if (serverName) {
				tls.server_name = serverName;
			}

			if (alpn.length > 0) {
				tls.alpn = alpn;
			}

			if (fingerprint) {
				tls.utls = {
					enabled: true,
					fingerprint
				};
			}

			if (security === 'reality') {
				const publicKey = getRequiredSearchParam(searchParams, 'pbk', 'Reality public key');
				const shortId = searchParams.get('sid')?.trim();
				const reality: Record<string, unknown> = {
					enabled: true,
					public_key: publicKey
				};

				if (shortId) {
					reality.short_id = shortId;
				}

				tls.reality = reality;
			}

			outbound.tls = tls;
		}

		return outbound;
	};

	const getDraftPayload = () => {
		try {
			const parsed = parseJson(rawDraft);

			return {
				parsed,
				formatted: formatJson(parsed)
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Invalid JSON';
			validationResult = makeClientCommandResult(message);
			notice = { tone: 'error', text: 'Fix JSON before continuing.' };
			return null;
		}
	};

	const loadConfigFromServer = async () => {
		isLoadingConfig = true;
		configError = '';

		try {
			if ($previewMode) {
				const previewState = getPreviewDashboardState();
				currentConfig = previewState.config;
				rawDraft = previewState.config.raw;
				return;
			}

			const response = await getConfig($activeConnection);
			currentConfig = response;
			rawDraft = response.raw;
		} catch (error) {
			configError = error instanceof Error ? error.message : 'Unable to load config';
		} finally {
			isLoadingConfig = false;
		}
	};

	const loadBackupsFromServer = async () => {
		isLoadingBackups = true;
		backupsError = '';

		try {
			if ($previewMode) {
				const previewState = getPreviewDashboardState();
				backups = previewState.backups.map((snapshot) => snapshot.entry);
				previewBackupSnapshots = previewState.backups;
				return;
			}

			const response = await listBackups($activeConnection);
			backups = response.backups;
		} catch (error) {
			backupsError = error instanceof Error ? error.message : 'Unable to load backups';
		} finally {
			isLoadingBackups = false;
		}
	};

	const loadSrsFromServer = async () => {
		isLoadingSrs = true;

		try {
			if ($previewMode) {
				const previewState = getPreviewDashboardState();
				srsFiles = previewState.srsFiles;
				return;
			}

			const response = await listSrsFiles($activeConnection);
			srsFiles = response.files;
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to load SRS files.'
			};
		} finally {
			isLoadingSrs = false;
		}
	};

	const loadRunetFreedomCatalogs = async () => {
		if (
			hasRequestedRunetFreedomCatalog ||
			isLoadingRunetFreedomCatalog ||
			runetFreedomGeoipCatalog.length > 0 ||
			runetFreedomGeositeCatalog.length > 0
		) {
			return;
		}

		isLoadingRunetFreedomCatalog = true;
		hasRequestedRunetFreedomCatalog = true;
		runetFreedomCatalogError = '';

		try {
			if ($previewMode) {
				runetFreedomGeoipCatalog = [...PREVIEW_RUNETFREEDOM_GEOIP];
				runetFreedomGeositeCatalog = [...PREVIEW_RUNETFREEDOM_GEOSITE];
				return;
			}

			const [geoipCatalog, geositeCatalog] = await Promise.all([
				loadRunetFreedomCatalog('geoip'),
				loadRunetFreedomCatalog('geosite')
			]);

			runetFreedomGeoipCatalog = geoipCatalog;
			runetFreedomGeositeCatalog = geositeCatalog;
		} catch (error) {
			runetFreedomCatalogError =
				error instanceof Error ? error.message : 'Unable to load RunetFreedom rules.';
		} finally {
			isLoadingRunetFreedomCatalog = false;
		}
	};

	const persistRunetFreedomState = (
		selections: RunetFreedomSelection[],
		enabled: boolean
	) => {
		saveRunetFreedomState($activeConnection.host, {
			enabled,
			selections
		});
	};

	const applyRunetFreedomDraft = (
		selections: RunetFreedomSelection[],
		enabled: boolean,
		successMessage: string
	) => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return false;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return false;
		}

		const nextConfig = structuredClone(parsed);
		applyRunetFreedomStateToConfig(nextConfig, selections, enabled);
		runetFreedomSelections = selections;
		runetFreedomEnabled = enabled;
		persistRunetFreedomState(selections, enabled);
		updateDraftFromTool(nextConfig, successMessage);

		return true;
	};

	const handleAddRunetFreedomRule = async (item: RunetFreedomCatalogItem) => {
		if (addingRunetFreedomKey) {
			return;
		}

		addingRunetFreedomKey = item.key;
		notice = null;

		try {
			if ($previewMode) {
				ensurePreviewSrsFile(item.fileName, `${DEFAULT_SRS_DIR}/${item.fileName}`);
			} else if (!srsFiles.some((file) => file.name === item.fileName)) {
				const response = await downloadSrsFile($activeConnection, item.downloadUrl);
				srsFiles = [response.file, ...srsFiles.filter((file) => file.name !== response.file.name)];
			}

			const nextSelections = [...runetFreedomSelections, createRunetFreedomSelection(item)].sort((left, right) =>
				left.name.localeCompare(right.name)
			);

			if (runetFreedomEnabled) {
				applyRunetFreedomDraft(nextSelections, true, 'RunetFreedom rule added to draft.');
			} else {
				runetFreedomSelections = nextSelections;
				persistRunetFreedomState(nextSelections, false);
				notice = { tone: 'success', text: 'RunetFreedom rule added.' };
			}

			if (item.kind === 'geoip') {
				runetFreedomGeoipQuery = '';
			} else {
				runetFreedomGeositeQuery = '';
			}
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to add RunetFreedom rule.'
			};
		} finally {
			addingRunetFreedomKey = '';
		}
	};

	const handleDeleteRunetFreedomRule = (selectionKey: string) => {
		const nextSelections = runetFreedomSelections.filter((selection) => selection.key !== selectionKey);

		if (runetFreedomEnabled) {
			applyRunetFreedomDraft(nextSelections, nextSelections.length > 0, 'RunetFreedom rules updated in draft.');
			return;
		}

		runetFreedomSelections = nextSelections;
		persistRunetFreedomState(nextSelections, false);
		notice = { tone: 'success', text: 'RunetFreedom rule removed.' };
	};

	const handleSetRunetFreedomAction = (
		selectionKey: string,
		nextAction: RunetFreedomAction
	) => {
		const nextSelections = runetFreedomSelections.map((selection) =>
			selection.key === selectionKey ? { ...selection, action: nextAction } : selection
		);

		if (runetFreedomEnabled) {
			applyRunetFreedomDraft(nextSelections, true, 'RunetFreedom rules updated in draft.');
			return;
		}

		runetFreedomSelections = nextSelections;
		persistRunetFreedomState(nextSelections, false);
		notice = { tone: 'success', text: 'RunetFreedom action saved.' };
	};

	const handleToggleRunetFreedom = () => {
		const nextEnabled = !runetFreedomEnabled;

		if (nextEnabled && runetFreedomSelections.length === 0) {
			notice = { tone: 'error', text: 'Add at least one RunetFreedom rule first.' };
			return;
		}

		applyRunetFreedomDraft(
			runetFreedomSelections,
			nextEnabled,
			nextEnabled ? 'RunetFreedom enabled in draft.' : 'RunetFreedom disabled in draft.'
		);
	};

	const loadKaringGeoCatalogs = async () => {
		if (
			hasRequestedKaringGeoCatalog ||
			isLoadingKaringGeoCatalog ||
			karingGeoGeoipCatalog.length > 0 ||
			karingGeoGeositeCatalog.length > 0
		) {
			return;
		}

		isLoadingKaringGeoCatalog = true;
		hasRequestedKaringGeoCatalog = true;
		karingGeoCatalogError = '';

		try {
			if ($previewMode) {
				karingGeoGeoipCatalog = [...PREVIEW_KARING_GEO_GEOIP];
				karingGeoGeositeCatalog = [...PREVIEW_KARING_GEO_GEOSITE];
				return;
			}

			const [geoipCatalog, geositeCatalog] = await Promise.all([
				loadKaringGeoCatalog('geoip'),
				loadKaringGeoCatalog('geosite')
			]);

			karingGeoGeoipCatalog = geoipCatalog;
			karingGeoGeositeCatalog = geositeCatalog;
		} catch (error) {
			karingGeoCatalogError = error instanceof Error ? error.message : 'Unable to load KaringX geo rules.';
		} finally {
			isLoadingKaringGeoCatalog = false;
		}
	};

	const persistKaringGeoState = (selections: KaringGeoSelection[], enabled: boolean) => {
		saveKaringGeoState($activeConnection.host, {
			enabled,
			selections
		});
	};

	const applyKaringGeoDraft = (
		selections: KaringGeoSelection[],
		enabled: boolean,
		successMessage: string
	) => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return false;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return false;
		}

		const nextConfig = structuredClone(parsed);
		applyKaringGeoStateToConfig(nextConfig, selections, enabled);
		karingGeoSelections = selections;
		karingGeoEnabled = enabled;
		persistKaringGeoState(selections, enabled);
		updateDraftFromTool(nextConfig, successMessage);

		return true;
	};

	const handleAddKaringGeoRule = async (item: KaringGeoCatalogItem) => {
		if (addingKaringGeoKey) {
			return;
		}

		addingKaringGeoKey = item.key;
		notice = null;

		try {
			if ($previewMode) {
				ensurePreviewSrsFile(item.fileName, `${DEFAULT_SRS_DIR}/${item.fileName}`);
			} else if (!srsFiles.some((file) => file.name === item.fileName)) {
				const response = await downloadSrsFile($activeConnection, item.downloadUrl);
				srsFiles = [response.file, ...srsFiles.filter((file) => file.name !== response.file.name)];
			}

			const nextSelections = [...karingGeoSelections, createKaringGeoSelection(item)].sort((left, right) =>
				left.name.localeCompare(right.name)
			);

			if (karingGeoEnabled) {
				applyKaringGeoDraft(nextSelections, true, 'KaringX geo rule added to draft.');
			} else {
				karingGeoSelections = nextSelections;
				persistKaringGeoState(nextSelections, false);
				notice = { tone: 'success', text: 'KaringX geo rule added.' };
			}

			if (item.kind === 'geoip') {
				karingGeoGeoipQuery = '';
			} else {
				karingGeoGeositeQuery = '';
			}
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to add KaringX geo rule.'
			};
		} finally {
			addingKaringGeoKey = '';
		}
	};

	const handleDeleteKaringGeoRule = (selectionKey: string) => {
		const nextSelections = karingGeoSelections.filter((selection) => selection.key !== selectionKey);

		if (karingGeoEnabled) {
			applyKaringGeoDraft(nextSelections, nextSelections.length > 0, 'KaringX geo rules updated in draft.');
			return;
		}

		karingGeoSelections = nextSelections;
		persistKaringGeoState(nextSelections, false);
		notice = { tone: 'success', text: 'KaringX geo rule removed.' };
	};

	const handleSetKaringGeoAction = (selectionKey: string, nextAction: KaringGeoAction) => {
		const nextSelections = karingGeoSelections.map((selection) =>
			selection.key === selectionKey ? { ...selection, action: nextAction } : selection
		);

		if (karingGeoEnabled) {
			applyKaringGeoDraft(nextSelections, true, 'KaringX geo rules updated in draft.');
			return;
		}

		karingGeoSelections = nextSelections;
		persistKaringGeoState(nextSelections, false);
		notice = { tone: 'success', text: 'KaringX geo action saved.' };
	};

	const handleToggleKaringGeo = () => {
		const nextEnabled = !karingGeoEnabled;

		if (nextEnabled && karingGeoSelections.length === 0) {
			notice = { tone: 'error', text: 'Add at least one KaringX geo rule first.' };
			return;
		}

		applyKaringGeoDraft(
			karingGeoSelections,
			nextEnabled,
			nextEnabled ? 'KaringX geo enabled in draft.' : 'KaringX geo disabled in draft.'
		);
	};

	const syncClientRoutingDraft = (entries: ClientRoutingEntry[], successMessage: string) => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return false;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return false;
		}

		const nextConfig = structuredClone(parsed);
		applyClientRoutingStateToConfig(nextConfig, entries);
		clientRoutingEntries = entries;
		persistClientRoutingEntries(entries);
		updateDraftFromTool(nextConfig, successMessage);

		return true;
	};

	const handleAddClientRoutingEntry = () => {
		let cidr = '';

		try {
			cidr = normalizeClientRoutingCidr(clientRoutingIpInput);
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to add entry.'
			};
			return;
		}

		if (clientRoutingEntries.some((entry) => entry.cidr === cidr)) {
			notice = { tone: 'error', text: 'This IP is already in the list.' };
			return;
		}

		const nextEntries = [...clientRoutingEntries, createClientRoutingEntry(cidr, clientRoutingNameInput.trim())].sort(
			(left, right) => left.cidr.localeCompare(right.cidr)
		);

		clientRoutingIpInput = '';
		clientRoutingNameInput = '';
		syncClientRoutingDraft(nextEntries, 'Client rules updated in draft.');
	};

	const handleDeleteClientRoutingEntry = (cidr: string) => {
		const nextEntries = clientRoutingEntries.filter((entry) => entry.cidr !== cidr);
		syncClientRoutingDraft(nextEntries, 'Client rules updated in draft.');
	};

	const handleSetClientRoutingAction = (cidr: string, nextAction: ClientRoutingAction) => {
		const nextEntries = clientRoutingEntries.map((entry) =>
			entry.cidr === cidr ? { ...entry, action: nextAction } : entry
		);
		syncClientRoutingDraft(nextEntries, 'Client rules updated in draft.');
	};

	const startEditingClientRoutingName = async (entry: ClientRoutingEntry) => {
		editingClientRoutingCidr = entry.cidr;
		editingClientRoutingName = entry.name;
		await tick();
		clientRoutingNameEditor?.focus();
		clientRoutingNameEditor?.select();
	};

	const cancelEditingClientRoutingName = () => {
		editingClientRoutingCidr = '';
		editingClientRoutingName = '';
	};

	const applyClientRoutingNameEdit = (cidr: string) => {
		if (editingClientRoutingCidr !== cidr) {
			return;
		}

		const nextName = editingClientRoutingName.trim();
		const nextEntries = clientRoutingEntries.map((entry) =>
			entry.cidr === cidr ? { ...entry, name: nextName } : entry
		);

		clientRoutingEntries = nextEntries;
		persistClientRoutingEntries(nextEntries);
		cancelEditingClientRoutingName();
		notice = { tone: 'success', text: 'Name saved.' };
	};

	const syncManualRulesDraft = (entries: ManualRuleEntry[], successMessage: string) => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return false;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return false;
		}

		try {
			for (const entry of entries) {
				if (entry.enabled) {
					parseManualRuleText(entry.rawText);
				}
			}
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to parse rule set.'
			};
			return false;
		}

		const nextConfig = structuredClone(parsed);
		applyManualRuleStateToConfig(nextConfig, entries);
		manualRules = entries;
		persistManualRules(entries);
		updateDraftFromTool(nextConfig, successMessage);

		return true;
	};

	const handleAddManualRule = () => {
		const rawText = manualRuleTextInput.trim();

		if (!rawText) {
			notice = { tone: 'error', text: 'Paste some IPs or domains first.' };
			return;
		}

		try {
			parseManualRuleText(rawText);
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to parse rule set.'
			};
			return;
		}

		const nextEntries = [
			...manualRules,
			createManualRuleEntry({
				name: manualRuleNameInput,
				rawText,
				action: 'direct',
				enabled: true
			})
		];

		manualRuleNameInput = '';
		manualRuleTextInput = '';
		syncManualRulesDraft(nextEntries, 'Manual rule set updated in draft.');
	};

	const handleDeleteManualRule = (id: string) => {
		const nextEntries = manualRules.filter((entry) => entry.id !== id);
		syncManualRulesDraft(nextEntries, 'Manual rule set updated in draft.');
	};

	const handleSetManualRuleAction = (id: string, nextAction: ManualRuleAction) => {
		const nextEntries = manualRules.map((entry) =>
			entry.id === id ? { ...entry, action: nextAction } : entry
		);
		syncManualRulesDraft(nextEntries, 'Manual rule set updated in draft.');
	};

	const handleToggleManualRule = (id: string) => {
		const nextEntries = manualRules.map((entry) =>
			entry.id === id ? { ...entry, enabled: !entry.enabled } : entry
		);
		syncManualRulesDraft(nextEntries, 'Manual rule set updated in draft.');
	};

	const startEditingManualRuleName = async (entry: ManualRuleEntry) => {
		editingManualRuleId = entry.id;
		editingManualRuleName = entry.name;
		await tick();
		manualRuleNameEditor?.focus();
		manualRuleNameEditor?.select();
	};

	const cancelEditingManualRuleName = () => {
		editingManualRuleId = '';
		editingManualRuleName = '';
	};

	const applyManualRuleNameEdit = (id: string) => {
		if (editingManualRuleId !== id) {
			return;
		}

		const nextEntries = manualRules.map((entry) =>
			entry.id === id ? { ...entry, name: editingManualRuleName.trim() } : entry
		);

		manualRules = nextEntries;
		persistManualRules(nextEntries);
		cancelEditingManualRuleName();
		notice = { tone: 'success', text: 'Name saved.' };
	};

	const loadDashboard = async () => {
		isLoadingDashboard = true;
		notice = null;
		validationResult = null;
		diffModalOpen = false;
		pendingConfig = null;
		pendingConfigRaw = '';

		if ($previewMode) {
			const previewState = getPreviewDashboardState();
			currentConfig = previewState.config;
			rawDraft = previewState.config.raw;
			backups = previewState.backups.map((snapshot) => snapshot.entry);
			previewBackupSnapshots = previewState.backups;
			srsFiles = previewState.srsFiles;
			isLoadingDashboard = false;
			return;
		}

		await Promise.all([loadConfigFromServer(), loadBackupsFromServer(), loadSrsFromServer()]);
		isLoadingDashboard = false;
	};

	const handleValidate = async () => {
		const payload = getDraftPayload();

		if (!payload) {
			return;
		}

		isValidating = true;
		notice = null;

		try {
			validationResult = $previewMode
				? makePreviewCommandResult('Preview mode validation passed.')
				: await checkConfig($activeConnection, payload.parsed);
			notice = validationResult.success
				? { tone: 'success', text: 'Validation passed.' }
				: { tone: 'error', text: 'Validation failed.' };
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Validation failed';
			validationResult = makeClientCommandResult(message);
			notice = { tone: 'error', text: message };
		} finally {
			isValidating = false;
		}
	};

	const handlePrepareSave = async () => {
		const payload = getDraftPayload();

		if (!payload) {
			return;
		}

		isPreparingSave = true;
		notice = null;

		try {
			const result = $previewMode
				? makePreviewCommandResult('Preview mode validation passed.')
				: await checkConfig($activeConnection, payload.parsed);
			validationResult = result;

			if (!result.success) {
				notice = { tone: 'error', text: 'Validation failed. Save blocked.' };
				return;
			}

			if (currentConfig && payload.formatted === currentConfig.raw) {
				notice = { tone: 'success', text: 'No changes to save.' };
				return;
			}

			pendingConfig = payload.parsed;
			pendingConfigRaw = payload.formatted;
			diffModalOpen = true;
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unable to validate config';
			validationResult = makeClientCommandResult(message);
			notice = { tone: 'error', text: message };
		} finally {
			isPreparingSave = false;
		}
	};

	const handleConfirmSave = async () => {
		if (pendingConfig === null) {
			return;
		}

		isConfirmingSave = true;
		notice = null;

		try {
			if ($previewMode) {
				const savedConfig = buildPreviewConfigResponse(pendingConfig);
				const backupName = `preview-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
				const previousConfig = currentConfig;

				currentConfig = savedConfig;
				rawDraft = savedConfig.raw;
				diffModalOpen = false;

				if (previousConfig) {
					previewBackupSnapshots = [
						{
							entry: {
								name: backupName,
								path: `/preview/backups/${backupName}`,
								size_bytes: previousConfig.raw.length,
								modified_at: new Date().toISOString()
							},
							config: previousConfig
						},
						...previewBackupSnapshots
					];
					backups = previewBackupSnapshots.map((snapshot) => snapshot.entry);
				}

				await restartSingBox();
				notice = { tone: 'success', text: 'Preview config saved.' };
				return;
			}

			await updateConfig($activeConnection, pendingConfig);

			diffModalOpen = false;

			try {
				await restartSingBox();
				notice = { tone: 'success', text: 'Config saved and restarted.' };
			} catch (error) {
				const message = error instanceof Error ? error.message : 'Restart failed';
				notice = { tone: 'error', text: `Config saved. ${message}` };
			}

			await Promise.all([loadConfigFromServer(), loadBackupsFromServer()]);
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unable to save config';
			notice = { tone: 'error', text: message };
		} finally {
			isConfirmingSave = false;
		}
	};

	const handleRestoreBackup = async (backup: BackupEntry) => {
		restoringBackupName = backup.name;
		notice = null;

		try {
			if ($previewMode) {
				const snapshot = previewBackupSnapshots.find((entry) => entry.entry.name === backup.name);

				if (!snapshot) {
					throw new Error('Preview backup not found');
				}

				currentConfig = buildPreviewConfigResponse(snapshot.config.json ?? {});
				rawDraft = currentConfig.raw;
				await restartSingBox();
				notice = { tone: 'success', text: `Restored ${backup.name}.` };
				currentTab = 'raw';
				return;
			}

			await restoreBackup($activeConnection, backup.name);

			try {
				await restartSingBox();
				notice = { tone: 'success', text: `Restored ${backup.name}.` };
			} catch (error) {
				const message = error instanceof Error ? error.message : 'Restart failed';
				notice = { tone: 'error', text: `Backup restored. ${message}` };
			}

			await Promise.all([loadConfigFromServer(), loadBackupsFromServer()]);
			currentTab = 'raw';
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unable to restore backup';
			notice = { tone: 'error', text: message };
		} finally {
			restoringBackupName = '';
		}
	};

	const updateDraftFromTool = (nextConfig: unknown, successMessage: string) => {
		rawDraft = formatJson(nextConfig);
		notice = { tone: 'success', text: successMessage };
	};

	const handleToggleProxyAll = () => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return;
		}

		const proxyOutbound = generalRouteState.proxyOutbound;

		if (!proxyOutbound) {
			notice = { tone: 'error', text: 'No proxy outbound found.' };
			return;
		}

		const nextConfig = structuredClone(parsed);
		const route = isRecord(nextConfig.route) ? { ...nextConfig.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const enableProxyAll = !generalRouteState.enabled;
		const broadUdpRuleIndex = rules.findIndex((rule) => isBroadUdpProxyRule(rule, proxyOutbound));

		route.final = enableProxyAll ? proxyOutbound : 'direct';

		if (enableProxyAll) {
			if (broadUdpRuleIndex === -1) {
				rules.unshift({
					network: 'udp',
					outbound: proxyOutbound
				});
			}
		} else if (broadUdpRuleIndex !== -1) {
			rules.splice(broadUdpRuleIndex, 1);
		}

		route.rules = rules;
		nextConfig.route = route;
		refreshManagedRulesMatching(nextConfig);

		updateDraftFromTool(
			nextConfig,
			enableProxyAll ? 'Proxy all enabled in draft.' : 'Proxy all disabled in draft.'
		);
	};

	const handleImportProxyUrl = () => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return;
		}

		const proxyOutboundIndex = getPrimaryProxyOutboundIndex(parsed);

		if (proxyOutboundIndex === -1) {
			notice = { tone: 'error', text: 'No existing proxy outbound found.' };
			return;
		}

		const nextConfig = structuredClone(parsed);
		const outbounds = Array.isArray(nextConfig.outbounds) ? [...nextConfig.outbounds] : [];
		const existingOutbound = outbounds[proxyOutboundIndex];

		if (!isRecord(existingOutbound)) {
			notice = { tone: 'error', text: 'Existing proxy outbound is invalid.' };
			return;
		}

		try {
			const tag = typeof existingOutbound.tag === 'string' ? existingOutbound.tag : '';
			outbounds[proxyOutboundIndex] = parseVlessUrlToOutbound(proxyUrlInput, tag);
			nextConfig.outbounds = outbounds;
			proxyUrlInput = proxyUrlInput.trim();
			updateDraftFromTool(nextConfig, 'Proxy outbound replaced in draft.');
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unable to import VLESS URL.';
			notice = { tone: 'error', text: message };
		}
	};

	const getAntizapretRuleSetPath = () =>
		antizapretInstalledFile?.path ?? `${DEFAULT_SRS_DIR}/${ANTIZAPRET_FILE_NAME}`;

	const handleInstallAntizapret = async () => {
		isInstallingAntizapret = true;
		notice = null;

		try {
			if ($previewMode) {
				ensurePreviewSrsFile(ANTIZAPRET_FILE_NAME, `${DEFAULT_SRS_DIR}/${ANTIZAPRET_FILE_NAME}`);
			} else {
				const response = await downloadSrsFile($activeConnection, ANTIZAPRET_SOURCE_URL);
				srsFiles = [
					response.file,
					...srsFiles.filter((file) => file.name !== response.file.name)
				];
			}
			notice = { tone: 'success', text: 'Antizapret ruleset downloaded.' };
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to download Antizapret ruleset.'
			};
		} finally {
			isInstallingAntizapret = false;
		}
	};

	const handleSetAntizapretAction = (nextAction: 'direct' | 'block' | 'proxy') => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return;
		}

		const nextConfig = structuredClone(parsed);
		const matchingChanged = prepareAntizapretConfig(nextConfig, nextAction);

		try {
			getAntizapretRuleFields(nextConfig, nextAction);
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to resolve outbound.'
			};
			return;
		}

		antizapretAction = nextAction;

		if (!antizapretRuleState.enabled) {
			notice = { tone: 'success', text: 'Action will be used when Antizapret is enabled.' };
			return;
		}

		const route = isRecord(nextConfig.route) ? { ...nextConfig.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const ruleIndex = rules.findIndex((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));

		if (ruleIndex === -1) {
			notice = { tone: 'error', text: 'Antizapret rule is missing.' };
			return;
		}

		rules[ruleIndex] = applyAntizapretRuleFields(rules[ruleIndex], nextConfig, nextAction);

		route.rules = rules;
		nextConfig.route = route;
		const finalMatchingChanged = refreshAntizapretMatching(nextConfig);

		updateDraftFromTool(
			nextConfig,
			matchingChanged || finalMatchingChanged
				? 'Antizapret action updated in draft. Matching rule refreshed.'
				: 'Antizapret action updated in draft.'
		);
	};

	const handleToggleAntizapret = () => {
		if (draftParseError) {
			notice = { tone: 'error', text: 'Fix JSON before using tools.' };
			return;
		}

		const parsed = parsedDraftConfig;

		if (!isRecord(parsed)) {
			notice = { tone: 'error', text: 'Config root must be a JSON object.' };
			return;
		}

		const nextConfig = structuredClone(parsed);
		const nextEnabled = !antizapretRuleState.enabled;
		const matchingChanged = nextEnabled
			? prepareAntizapretConfig(nextConfig, antizapretAction)
			: false;

		if (!antizapretRuleState.enabled && !antizapretInstalledFile) {
			notice = { tone: 'error', text: 'Install Antizapret first.' };
			return;
		}

		try {
			getAntizapretRuleFields(nextConfig, antizapretAction);
		} catch (error) {
			notice = {
				tone: 'error',
				text: error instanceof Error ? error.message : 'Unable to resolve outbound.'
			};
			return;
		}

		const route = isRecord(nextConfig.route) ? { ...nextConfig.route } : {};
		const rules = getRulesArray(route.rules).map((rule) => ({ ...rule }));
		const ruleSetEntries = getRuleSetArray(route.rule_set).map((entry) => ({ ...entry }));
		const ruleIndex = rules.findIndex((rule) => getRuleSetTags(rule).includes(ANTIZAPRET_TAG));
		const ruleSetIndex = ruleSetEntries.findIndex(
			(entry) => typeof entry.tag === 'string' && entry.tag === ANTIZAPRET_TAG
		);

		if (nextEnabled) {
			if (ruleSetIndex === -1) {
				ruleSetEntries.push({
					type: 'local',
					format: 'binary',
					tag: ANTIZAPRET_TAG,
					path: getAntizapretRuleSetPath()
				});
			} else {
				ruleSetEntries[ruleSetIndex] = {
					...ruleSetEntries[ruleSetIndex],
					type: 'local',
					format: 'binary',
					tag: ANTIZAPRET_TAG,
					path: getAntizapretRuleSetPath()
				};
			}

			if (ruleIndex === -1) {
				rules.unshift(
					applyAntizapretRuleFields(
						{
							rule_set: ANTIZAPRET_TAG
						},
						nextConfig,
						antizapretAction
					)
				);
			} else {
				rules[ruleIndex] = applyAntizapretRuleFields(rules[ruleIndex], nextConfig, antizapretAction);
			}
		} else if (ruleIndex !== -1) {
			rules.splice(ruleIndex, 1);
		}

		route.rules = rules;
		route.rule_set = ruleSetEntries;
		nextConfig.route = route;
		const finalMatchingChanged = nextEnabled ? refreshAntizapretMatching(nextConfig) : false;

		updateDraftFromTool(
			nextConfig,
			nextEnabled
				? matchingChanged || finalMatchingChanged
					? 'Antizapret enabled in draft. Matching rule refreshed.'
					: 'Antizapret enabled in draft.'
				: 'Antizapret disabled in draft.'
		);
	};

	$effect(() => {
		try {
			parseJson(rawDraft);
			draftParseError = '';
		} catch (error) {
			draftParseError = error instanceof Error ? error.message : 'Invalid JSON';
		}
	});

	$effect(() => {
		const connectionKey = `${$activeConnection.host}|${$activeConnection.secret}`;

		if ($health.status === 'ok' && connectionKey && connectionKey !== loadedConnectionKey) {
			loadedConnectionKey = connectionKey;
			void loadDashboard();
		}
	});

	$effect(() => {
		if (antizapretRuleState.enabled) {
			antizapretAction = antizapretRuleState.action;
		}
	});

	$effect(() => {
		if (currentToolTab === 'rules') {
			void loadRunetFreedomCatalogs();
			void loadKaringGeoCatalogs();
		}
	});

	$effect(() => {
		const stateKey = `${$activeConnection.host}|${currentConfig?.raw ?? ''}`;

		if (!currentConfig || stateKey === loadedRunetFreedomStateKey) {
			return;
		}

		loadedRunetFreedomStateKey = stateKey;

		const selectionsFromConfig = extractRunetFreedomSelectionsFromConfig(currentConfig.json);

		if (selectionsFromConfig.length > 0) {
			runetFreedomSelections = selectionsFromConfig;
			runetFreedomEnabled = true;
			persistRunetFreedomState(selectionsFromConfig, true);
			return;
		}

		const storedState = loadRunetFreedomState($activeConnection.host);
		runetFreedomSelections = storedState.selections;
		runetFreedomEnabled = storedState.enabled && storedState.selections.length > 0;
	});

	$effect(() => {
		const stateKey = `${$activeConnection.host}|${currentConfig?.raw ?? ''}`;

		if (!currentConfig || stateKey === loadedKaringGeoStateKey) {
			return;
		}

		loadedKaringGeoStateKey = stateKey;

		const selectionsFromConfig = extractKaringGeoSelectionsFromConfig(currentConfig.json);

		if (selectionsFromConfig.length > 0) {
			karingGeoSelections = selectionsFromConfig;
			karingGeoEnabled = true;
			persistKaringGeoState(selectionsFromConfig, true);
			return;
		}

		const storedState = loadKaringGeoState($activeConnection.host);
		karingGeoSelections = storedState.selections;
		karingGeoEnabled = storedState.enabled && storedState.selections.length > 0;
	});

	$effect(() => {
		const stateKey = `${$activeConnection.host}|${currentConfig?.raw ?? ''}`;

		if (!currentConfig || stateKey === loadedClientRoutingStateKey) {
			return;
		}

		loadedClientRoutingStateKey = stateKey;

		const storedEntries = loadClientRoutingState($activeConnection.host);
		const configEntries = extractClientRoutingEntriesFromConfig(currentConfig.json);
		const nextEntries =
			configEntries.length > 0 ? mergeClientRoutingState(configEntries, storedEntries) : storedEntries;

		clientRoutingEntries = nextEntries;
		persistClientRoutingEntries(nextEntries);
	});

	$effect(() => {
		const stateKey = `${$activeConnection.host}|${currentConfig?.raw ?? ''}`;

		if (!currentConfig || stateKey === loadedManualRuleStateKey) {
			return;
		}

		loadedManualRuleStateKey = stateKey;

		const storedEntries = loadManualRuleState($activeConnection.host);
		const configEntries = extractManualRulesFromConfig(currentConfig.json);
		const nextEntries = mergeManualRuleState(configEntries, storedEntries);

		manualRules = nextEntries;
		persistManualRules(nextEntries);
	});

	const diffLines = $derived(createDiffLines(currentConfig?.raw ?? '', pendingConfigRaw));
	const changedDiffLines = $derived(diffLines.filter((line) => line.type !== 'context'));
</script>

<div class="relative min-h-[var(--min-height-screen-dynamic)]">
	<div
		aria-hidden="true"
		class="pointer-events-none absolute inset-x-0 top-0 h-[28rem] bg-[radial-gradient(circle_at_top,_rgba(61,174,255,0.12),_transparent_34%),linear-gradient(180deg,_#ffffff_0%,_rgba(248,250,252,0.2)_100%)]"
	></div>

	<div class="relative mx-auto flex min-h-[var(--min-height-screen-dynamic)] max-w-6xl flex-col px-4 py-4 sm:px-6 lg:px-8">
		<header
			class="relative z-30 flex flex-col gap-3 rounded-[24px] border border-slate-200/80 bg-white/92 px-4 py-3 shadow-[0_4px_6px_rgba(0,0,0,0.08)] backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:rounded-full"
		>
			<div class="flex min-w-0 items-center gap-2.5">
				<h1 class="font-display text-[24px] leading-[1.1] font-medium text-ink">Config</h1>
				<div
					class="hidden max-w-[16rem] items-center rounded-full bg-slate-100 px-3 py-1.5 font-data text-[12px] text-slate-500 sm:inline-flex"
				>
					<span class="truncate">{$activeConnection.host}</span>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2 sm:justify-end">
				<div
					class="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 font-ui"
					title={$health.message || healthLabelMap[$health.status]}
				>
					<span class={['h-2.5 w-2.5 rounded-full transition-all', healthToneMap[$health.status]]}></span>
					<span class="text-[12px] font-medium text-slate-400">Backend</span>
					<span class="text-[13px] font-medium text-slate-700">{healthLabelMap[$health.status]}</span>
				</div>

				<div class="group relative">
					<div
						class="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 font-ui"
					>
						<span
							class={['h-2.5 w-2.5 rounded-full transition-all', singBoxToneMap[$singBoxStatus.status]]}
						></span>
						<span class="text-[12px] font-medium text-slate-400">sing-box</span>
						<span class="text-[13px] font-medium text-slate-700">
							{singBoxLabelMap[$singBoxStatus.status]}
						</span>
					</div>

					{#if $singBoxStatus.stdout}
						<div
							class="pointer-events-none absolute right-0 top-[calc(100%+0.75rem)] z-[120] hidden w-[min(38rem,calc(100vw-2rem))] rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08)] group-hover:block group-focus-within:block"
						>
							<div class="mb-2 flex items-center justify-between gap-3">
								<p class="font-ui text-[12px] font-semibold tracking-[0.02em] text-slate-500">
									Status stdout
								</p>
								{#if $singBoxStatus.exitCode !== null}
									<p class="font-data text-[11px] text-slate-400">
										exit {$singBoxStatus.exitCode}
									</p>
								{/if}
							</div>

							<pre
								class="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-[16px] bg-slate-50 p-3 font-data text-[12px] leading-[1.5] text-slate-700"
							>{($singBoxStatus.stdout || '').trimEnd()}</pre>
						</div>
					{/if}
				</div>

				<div
					class="inline-flex max-w-full items-center rounded-full bg-slate-100 px-3 py-1.5 font-data text-[12px] text-slate-500 sm:hidden"
				>
					<span class="truncate">{$activeConnection.host}</span>
				</div>

				<button
					class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
					disabled={$isRestarting}
					onclick={() => {
						void restartSingBox();
					}}
					type="button"
				>
					{#if $isRestarting}
						<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
					{/if}
					<span>{$isRestarting ? 'Restarting' : 'Restart'}</span>
				</button>

				<button
					class="inline-flex items-center justify-center rounded-full bg-slate-100 px-4 py-2 font-ui text-[13px] font-medium text-slate-700 transition hover:bg-slate-200"
					onclick={openBackendModal}
					type="button"
				>
					Backend
				</button>
			</div>
		</header>

		<main class="flex-1 py-6">
			<section
				class="rounded-[24px] border border-slate-200/80 bg-white p-4 shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08)] sm:p-5"
			>
				<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div class="inline-flex w-fit rounded-full bg-slate-100 p-1">
						{#each tabs as tab}
							<button
								class={[
									'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
									currentTab === tab.id
										? 'bg-white text-slate-900 shadow-[0_4px_6px_rgba(0,0,0,0.08)]'
										: 'text-slate-500 hover:text-slate-800'
								]}
								onclick={() => {
									currentTab = tab.id;
								}}
								type="button"
							>
								{tab.label}
							</button>
						{/each}
					</div>

					{#if notice}
						<div
							class={[
								'rounded-full px-3 py-2 font-ui text-[12px] font-medium',
								notice.tone === 'success'
									? 'bg-emerald-50 text-emerald-700'
									: 'bg-rose-50 text-rose-700'
							]}
						>
							{notice.text}
						</div>
					{/if}
				</div>

				{#if isLoadingDashboard && !currentConfig}
					<div class="mt-6 grid gap-4 lg:grid-cols-[1.35fr_0.9fr]">
						<div class="h-96 rounded-[24px] bg-slate-100"></div>
						<div class="grid gap-4">
							<div class="h-48 rounded-[24px] bg-slate-100"></div>
							<div class="h-44 rounded-[24px] bg-slate-100/80"></div>
						</div>
					</div>
				{:else}
					{#if currentTab === 'tools'}
						<div class="mt-6 space-y-4">
							<div class="flex flex-wrap items-center justify-between gap-3">
								<div class="inline-flex w-fit rounded-full bg-slate-100 p-1">
									<button
										class={[
											'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
											currentToolTab === 'general'
												? 'bg-white text-slate-900 shadow-[0_4px_6px_rgba(0,0,0,0.08)]'
												: 'text-slate-500 hover:text-slate-800'
										]}
										onclick={() => {
											currentToolTab = 'general';
										}}
										type="button"
									>
										General
									</button>

										<button
											class={[
												'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
												currentToolTab === 'rules'
													? 'bg-white text-slate-900 shadow-[0_4px_6px_rgba(0,0,0,0.08)]'
													: 'text-slate-500 hover:text-slate-800'
											]}
											onclick={() => {
												currentToolTab = 'rules';
											}}
											type="button"
										>
											Rules
										</button>

										<button
											class={[
												'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
												currentToolTab === 'clients'
													? 'bg-white text-slate-900 shadow-[0_4px_6px_rgba(0,0,0,0.08)]'
													: 'text-slate-500 hover:text-slate-800'
											]}
											onclick={() => {
												currentToolTab = 'clients';
											}}
											type="button"
										>
											Clients
										</button>

										<button
											class={[
												'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
												currentToolTab === 'proxy'
													? 'bg-white text-slate-900 shadow-[0_4px_6px_rgba(0,0,0,0.08)]'
													: 'text-slate-500 hover:text-slate-800'
											]}
											onclick={() => {
												currentToolTab = 'proxy';
											}}
											type="button"
										>
											Proxy
										</button>
									</div>

								<div class="flex flex-wrap items-center gap-2">
									<button
										class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
										disabled={isValidating}
										onclick={() => {
											void handleValidate();
										}}
										type="button"
									>
										{#if isValidating}
											<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
										{/if}
										<span>{isValidating ? 'Validating' : 'Validate'}</span>
									</button>

									<button
										class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 px-4 py-2 font-ui text-[13px] font-semibold text-slate-800 transition hover:bg-slate-200 disabled:cursor-wait disabled:opacity-80"
										disabled={isPreparingSave}
										onclick={() => {
											void handlePrepareSave();
										}}
										type="button"
									>
										{#if isPreparingSave}
											<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"></span>
										{/if}
										<span>{isPreparingSave ? 'Preparing' : 'Save'}</span>
									</button>
								</div>
							</div>

							{#if configError}
								<div class="rounded-[20px] border border-rose-200 bg-rose-50 p-4 font-ui text-[13px] text-rose-700">
									{configError}
								</div>
							{/if}

							{#if currentToolTab === 'general'}
								<div class="space-y-4">
										<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
											<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
											<div class="max-w-xl">
														<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															General
														</p>
												<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
													Proxy all traffic
												</h2>
												<div class="mt-3 flex flex-wrap items-center gap-2">
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Final: {generalRouteState.enabled ? generalRouteState.proxyOutbound : 'direct'}
													</div>
													{#if generalRouteState.proxyOutbound}
														<div class="rounded-full bg-white px-3 py-1.5 font-data text-[12px] text-slate-500">
															Proxy: {generalRouteState.proxyOutbound}
														</div>
													{/if}
												</div>
											</div>

											<div class="rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)] sm:min-w-[22rem]">
												<div class="flex items-center justify-between gap-4">
													<div>
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Default route
														</div>
														<div class="mt-2 flex flex-wrap items-center gap-2">
															<div
																class={[
																	'rounded-full px-3 py-1.5 font-ui text-[12px] transition',
																	generalRouteState.enabled
																		? 'bg-slate-100 text-slate-500'
																		: 'bg-slate-950 text-white'
																]}
															>
																Direct
															</div>
															<div
																class={[
																	'rounded-full px-3 py-1.5 font-ui text-[12px] transition',
																	generalRouteState.enabled
																		? 'bg-slate-950 text-white'
																		: 'bg-slate-100 text-slate-500'
																]}
															>
																Proxy
															</div>
														</div>
													</div>

													<button
														aria-pressed={generalRouteState.enabled}
														class={[
															'relative inline-flex h-8 w-14 items-center rounded-full transition',
															generalRouteState.enabled ? 'bg-slate-950' : 'bg-slate-200',
															!generalRouteState.canToggle ? 'cursor-not-allowed opacity-50' : ''
														]}
														disabled={!generalRouteState.canToggle}
														onclick={handleToggleProxyAll}
														type="button"
													>
														<span
															class={[
																'inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition',
																generalRouteState.enabled ? 'translate-x-7' : 'translate-x-1'
															]}
														></span>
													</button>
												</div>

												{#if !generalRouteState.canToggle}
													<div class="mt-4 rounded-[18px] bg-slate-50 px-4 py-3 font-ui text-[13px] text-slate-500">
														<div>Add at least one</div>
														<div class="mt-1 flex flex-wrap items-center gap-1">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-data text-[12px] text-slate-700">
																direct
															</span>
															<span>alternative outbound to use this toggle.</span>
														</div>
													</div>
												{/if}
											</div>
											</div>
										</section>

									</div>
								{/if}

								{#if currentToolTab === 'rules'}
									<div class="space-y-4">
										<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
											<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
												<div class="max-w-xl">
													<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
														Rules
													</p>
													<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
														Manual
													</h2>
													<div class="mt-3 space-y-1 font-ui text-[14px] leading-[1.5] text-slate-500">
														<div>Paste IPs, CIDRs, or domains.</div>
														<div>Each saved set can be routed separately.</div>
													</div>
												</div>

												<div class="w-full max-w-2xl space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
													<div class="grid gap-3">
														<input
															bind:value={manualRuleNameInput}
															class="w-full rounded-[16px] border border-slate-200 bg-slate-50 px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400 focus:bg-white"
															placeholder="Rule set name (optional)"
															spellcheck="false"
															type="text"
														/>
														<textarea
															bind:value={manualRuleTextInput}
															class="min-h-36 w-full rounded-[20px] border border-slate-200 bg-slate-50 px-4 py-3 font-data text-[13px] leading-[1.6] text-slate-700 outline-none transition focus:border-slate-400 focus:bg-white"
															placeholder={"8.8.8.8\n1.1.1.0/24\nexample.com\n\"example.org\","}
															spellcheck="false"
														></textarea>
														<div class="flex flex-wrap items-center justify-between gap-3">
															<div class="space-y-1 font-ui text-[12px] text-slate-500">
																<div>One item per line.</div>
																<div>Quotes, commas, and extra text are ignored.</div>
															</div>
															<button
																class="inline-flex items-center justify-center rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900"
																onclick={handleAddManualRule}
																type="button"
															>
																Add rule set
															</button>
														</div>
													</div>

													<div class="rounded-[18px] bg-slate-50 p-4">
														<div class="flex items-center justify-between gap-3">
															<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
																Saved sets
															</div>
															<div class="font-ui text-[12px] text-slate-400">
																{manualRules.length} total
															</div>
														</div>

														<div class="mt-3 space-y-3">
															{#if manualRules.length === 0}
																<div class="rounded-[16px] border border-dashed border-slate-200 bg-white px-4 py-4 font-ui text-[13px] text-slate-500">
																	Add a custom list to create a rule set.
																</div>
															{:else}
																{#each manualRules as entry}
																	<div class="rounded-[16px] border border-slate-200 bg-white p-4">
																		<div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
																			<div class="min-w-0 flex-1">
																				<div class="flex flex-wrap items-center gap-2">
																					<div class="rounded-full bg-slate-100 px-2.5 py-1 font-ui text-[11px] font-medium text-slate-600">
																						{entry.enabled ? 'Enabled' : 'Disabled'}
																					</div>
																					<div class="rounded-full bg-slate-100 px-2.5 py-1 font-ui text-[11px] font-medium text-slate-600">
																						{(() => {
																							const parsed = parseManualRuleText(entry.rawText);
																							return `${parsed.ipCidrs.length} IPs · ${parsed.domains.length} domains`;
																						})()}
																					</div>
																				</div>
																				{#if editingManualRuleId === entry.id}
																					<input
																						bind:this={manualRuleNameEditor}
																						bind:value={editingManualRuleName}
																						class="mt-3 w-full rounded-[14px] border border-slate-200 bg-slate-50 px-3 py-2 font-ui text-[14px] font-medium text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
																						onblur={() => {
																							applyManualRuleNameEdit(entry.id);
																						}}
																						onkeydown={(event) => {
																							if (event.key === 'Enter') {
																								applyManualRuleNameEdit(entry.id);
																							} else if (event.key === 'Escape') {
																								cancelEditingManualRuleName();
																							}
																						}}
																						placeholder="Rule set name (optional)"
																						spellcheck="false"
																						type="text"
																					/>
																				{:else}
																					<button
																						class="mt-3 block max-w-full text-left"
																						onclick={() => {
																							void startEditingManualRuleName(entry);
																						}}
																						type="button"
																					>
																						<div class="truncate font-ui text-[15px] font-semibold text-slate-900">
																							{entry.name || 'Add name'}
																						</div>
																					</button>
																				{/if}
																				<pre class="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-[14px] bg-slate-50 p-3 font-data text-[12px] leading-[1.5] text-slate-500">{entry.rawText.trim()}</pre>
																			</div>

																			<div class="flex flex-col items-start gap-3 sm:items-end">
																				<button
																					aria-pressed={entry.enabled}
																					class={[
																						'relative inline-flex h-8 w-14 items-center rounded-full transition',
																						entry.enabled ? 'bg-slate-950' : 'bg-slate-200'
																					]}
																					onclick={() => {
																						handleToggleManualRule(entry.id);
																					}}
																					type="button"
																				>
																					<span
																						class={[
																							'inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition',
																							entry.enabled ? 'translate-x-7' : 'translate-x-1'
																						]}
																					></span>
																				</button>
																				<button
																					class="inline-flex items-center justify-center rounded-full bg-slate-100 px-3 py-1.5 font-ui text-[12px] font-medium text-slate-700 transition hover:bg-slate-200"
																					onclick={() => {
																						handleDeleteManualRule(entry.id);
																					}}
																					type="button"
																				>
																					Delete
																				</button>
																			</div>
																		</div>

																		<div class="mt-4 inline-flex w-fit rounded-full bg-slate-100 p-1">
																			<button
																				class={[
																					'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																					entry.action === 'direct'
																						? 'bg-slate-950 text-white'
																						: 'text-slate-500 hover:text-slate-800'
																				]}
																				onclick={() => {
																					handleSetManualRuleAction(entry.id, 'direct');
																				}}
																				type="button"
																			>
																				Direct
																			</button>
																			<button
																				class={[
																					'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																					entry.action === 'block'
																						? 'bg-slate-950 text-white'
																						: 'text-slate-500 hover:text-slate-800'
																				]}
																				onclick={() => {
																					handleSetManualRuleAction(entry.id, 'block');
																				}}
																				type="button"
																			>
																				Block
																			</button>
																			<button
																				class={[
																					'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																					entry.action === 'proxy'
																						? 'bg-slate-950 text-white'
																						: 'text-slate-500 hover:text-slate-800'
																				]}
																				onclick={() => {
																					handleSetManualRuleAction(entry.id, 'proxy');
																				}}
																				type="button"
																			>
																				Proxy
																			</button>
																		</div>
																	</div>
																{/each}
															{/if}
														</div>
													</div>
												</div>
											</div>
										</section>

										<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
										<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
											<div class="max-w-xl">
												<div class="flex items-center gap-2">
														<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Rules
														</p>
													<a
														aria-label="Open Antizapret source"
														class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white font-ui text-[12px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
														href={ANTIZAPRET_INFO_URL}
														rel="noreferrer"
														target="_blank"
													>
														i
													</a>
												</div>

												<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
													Antizapret
												</h2>
												<div class="mt-3 space-y-1 font-ui text-[14px] leading-[1.5] text-slate-500">
													<div>Routes Antizapret targets through</div>
													<div>a dedicated rule-set.</div>
												</div>
												<div class="mt-3 flex flex-wrap items-center gap-2">
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														{antizapretRuleState.enabled ? 'Enabled' : 'Disabled'}
													</div>
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Action: {antizapretAction}
													</div>
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														{antizapretInstalledFile ? 'Installed' : 'Not installed'}
													</div>
												</div>
											</div>

											<div class="w-full max-w-2xl space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
												<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
													<div>
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Feature
														</div>
														<div class="mt-2 font-ui text-[14px] font-medium text-slate-900">
															Enable Antizapret
														</div>
													</div>

													<button
														aria-pressed={antizapretRuleState.enabled}
														class={[
															'relative inline-flex h-8 w-14 items-center rounded-full transition',
															antizapretRuleState.enabled ? 'bg-slate-950' : 'bg-slate-200'
														]}
														onclick={handleToggleAntizapret}
														type="button"
													>
														<span
															class={[
																'inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition',
																antizapretRuleState.enabled ? 'translate-x-7' : 'translate-x-1'
															]}
														></span>
													</button>
												</div>

												<div class="rounded-[18px] bg-slate-50 p-4">
													<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
														<div>
															<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
																Ruleset
															</div>
															<div class="mt-2 font-ui text-[14px] font-medium text-slate-900">
																Install or update Antizapret
															</div>
															{#if antizapretInstalledFile}
																<div class="mt-1 font-data text-[12px] text-slate-500">
																	{formatDateTime(antizapretInstalledFile.modified_at)}
																</div>
															{/if}
														</div>

														<button
															class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
															disabled={isInstallingAntizapret || isLoadingSrs}
															onclick={() => {
																void handleInstallAntizapret();
															}}
															type="button"
														>
															{#if isInstallingAntizapret}
																<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
															{/if}
															<span>
																{isInstallingAntizapret
																	? 'Updating'
																	: antizapretInstalledFile
																		? 'Update'
																		: 'Install'}
															</span>
														</button>
													</div>
												</div>

												<div class="rounded-[18px] bg-slate-50 p-4">
													<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
														Action
													</div>
													<div class="mt-3 inline-flex w-fit rounded-full bg-white p-1">
														<button
															class={[
																'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																antizapretAction === 'direct'
																	? 'bg-slate-950 text-white'
																	: 'text-slate-500 hover:text-slate-800'
															]}
															onclick={() => {
																handleSetAntizapretAction('direct');
															}}
															type="button"
														>
															Direct
														</button>
														<button
															class={[
																'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																antizapretAction === 'block'
																	? 'bg-slate-950 text-white'
																	: 'text-slate-500 hover:text-slate-800'
															]}
															onclick={() => {
																handleSetAntizapretAction('block');
															}}
															type="button"
														>
															Block
														</button>
														<button
															class={[
																'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																antizapretAction === 'proxy'
																	? 'bg-slate-950 text-white'
																	: 'text-slate-500 hover:text-slate-800'
															]}
															onclick={() => {
																handleSetAntizapretAction('proxy');
															}}
															type="button"
														>
															Proxy
														</button>
													</div>

													<div class="mt-3 space-y-2 font-ui text-[13px] text-slate-500">
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																Direct
															</span>
															<span>Keeps these targets outside the proxy.</span>
														</div>
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																Block
															</span>
															<span>Denies all connections that match the rule-set.</span>
														</div>
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																Proxy
															</span>
															<span>Sends all Antizapret targets through the current proxy outbound.</span>
														</div>
													</div>
												</div>
											</div>
										</div>
									</section>

									<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
										<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
											<div class="max-w-xl">
												<div class="flex items-center gap-2">
														<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Rules
														</p>
													<a
														aria-label="Open RunetFreedom source"
														class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white font-ui text-[12px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
														href={RUNETFREEDOM_INFO_URL}
														rel="noreferrer"
														target="_blank"
													>
														i
													</a>
												</div>

												<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
													RunetFreedom
												</h2>
												<div class="mt-3 space-y-1 font-ui text-[14px] leading-[1.5] text-slate-500">
													<div>Search geoip and geosite rules,</div>
													<div>then route each one separately.</div>
												</div>
												<div class="mt-3 flex flex-wrap items-center gap-2">
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														{runetFreedomEnabled ? 'Enabled' : 'Disabled'}
													</div>
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Rules: {runetFreedomSelections.length}
													</div>
												</div>
											</div>

											<div class="w-full max-w-2xl space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
												<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
													<div>
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Feature
														</div>
														<div class="mt-2 font-ui text-[14px] font-medium text-slate-900">
															Enable RunetFreedom rules
														</div>
													</div>

													<button
														aria-pressed={runetFreedomEnabled}
														class={[
															'relative inline-flex h-8 w-14 items-center rounded-full transition',
															runetFreedomEnabled ? 'bg-slate-950' : 'bg-slate-200',
															runetFreedomSelections.length === 0 ? 'cursor-not-allowed opacity-50' : ''
														]}
														disabled={runetFreedomSelections.length === 0}
														onclick={handleToggleRunetFreedom}
														type="button"
													>
														<span
															class={[
																'inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition',
																runetFreedomEnabled ? 'translate-x-7' : 'translate-x-1'
															]}
														></span>
													</button>
												</div>

												{#if runetFreedomCatalogError}
													<div class="rounded-[18px] border border-rose-200 bg-rose-50 px-4 py-3 font-ui text-[13px] text-rose-700">
														{runetFreedomCatalogError}
													</div>
												{/if}

												<div class="grid gap-4 lg:grid-cols-2">
													<div class="rounded-[18px] bg-slate-50 p-4">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															GeoIP
														</div>
														<input
															bind:value={runetFreedomGeoipQuery}
															class="mt-3 w-full rounded-[16px] border border-slate-200 bg-white px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400"
															placeholder="Search IP rule"
															spellcheck="false"
															type="text"
														/>
														<div class="mt-3 space-y-2">
															{#if isLoadingRunetFreedomCatalog && runetFreedomGeoipCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">Loading rules…</div>
															{:else if filteredRunetFreedomGeoipCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">No matching IP rules.</div>
															{:else}
																{#each filteredRunetFreedomGeoipCatalog as item}
																	<div class="flex items-center justify-between gap-3 rounded-[16px] border border-slate-200 bg-white px-3 py-3">
																		<div class="min-w-0">
																			<div class="truncate font-data text-[13px] text-slate-900">
																				{item.name}
																			</div>
																		</div>

																		<button
																			class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-3 py-1.5 font-ui text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
																			disabled={addingRunetFreedomKey === item.key}
																			onclick={() => {
																				void handleAddRunetFreedomRule(item);
																			}}
																			type="button"
																		>
																			{#if addingRunetFreedomKey === item.key}
																				<span class="h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
																			{/if}
																			<span>Add</span>
																		</button>
																	</div>
																{/each}
															{/if}
														</div>
													</div>

													<div class="rounded-[18px] bg-slate-50 p-4">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															GeoSite
														</div>
														<input
															bind:value={runetFreedomGeositeQuery}
															class="mt-3 w-full rounded-[16px] border border-slate-200 bg-white px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400"
															placeholder="Search site rule"
															spellcheck="false"
															type="text"
														/>
														<div class="mt-3 space-y-2">
															{#if isLoadingRunetFreedomCatalog && runetFreedomGeositeCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">Loading rules…</div>
															{:else if filteredRunetFreedomGeositeCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">No matching site rules.</div>
															{:else}
																{#each filteredRunetFreedomGeositeCatalog as item}
																	<div class="flex items-center justify-between gap-3 rounded-[16px] border border-slate-200 bg-white px-3 py-3">
																		<div class="min-w-0">
																			<div class="truncate font-data text-[13px] text-slate-900">
																				{item.name}
																			</div>
																		</div>

																		<button
																			class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-3 py-1.5 font-ui text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
																			disabled={addingRunetFreedomKey === item.key}
																			onclick={() => {
																				void handleAddRunetFreedomRule(item);
																			}}
																			type="button"
																		>
																			{#if addingRunetFreedomKey === item.key}
																				<span class="h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
																			{/if}
																			<span>Add</span>
																		</button>
																	</div>
																{/each}
															{/if}
														</div>
													</div>
												</div>

												<div class="rounded-[18px] bg-slate-50 p-4">
													<div class="flex items-center justify-between gap-3">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Selected rules
														</div>
														<div class="font-ui text-[12px] text-slate-400">
															Each rule can use its own route action.
														</div>
													</div>

													<div class="mt-3 space-y-3">
														{#if runetFreedomSelections.length === 0}
															<div class="rounded-[16px] border border-dashed border-slate-200 bg-white px-4 py-4 font-ui text-[13px] text-slate-500">
																Add geoip or geosite rules from search.
															</div>
														{:else}
															{#each runetFreedomSelections as selection}
																<div class="rounded-[16px] border border-slate-200 bg-white p-4">
																	<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
																		<div class="min-w-0">
																			<div class="flex flex-wrap items-center gap-2">
																				<div class="rounded-full bg-slate-100 px-2.5 py-1 font-ui text-[11px] font-medium text-slate-600">
																					{selection.kind === 'geoip' ? 'GeoIP' : 'GeoSite'}
																				</div>
																				{#if srsFiles.some((file) => file.name === selection.fileName)}
																					<div class="rounded-full bg-emerald-50 px-2.5 py-1 font-ui text-[11px] font-medium text-emerald-700">
																						Installed
																					</div>
																				{/if}
																			</div>
																			<div class="mt-2 font-data text-[14px] text-slate-900">
																				{selection.name}
																			</div>
																			<a
																				class="mt-1 inline-flex font-ui text-[12px] text-slate-500 underline decoration-slate-300 underline-offset-3 transition hover:text-slate-700"
																				href={selection.sourceUrl}
																				rel="noreferrer"
																				target="_blank"
																			>
																				Open source
																			</a>
																		</div>

																		<button
																			class="inline-flex items-center justify-center rounded-full bg-slate-100 px-3 py-1.5 font-ui text-[12px] font-medium text-slate-700 transition hover:bg-slate-200"
																			onclick={() => {
																				handleDeleteRunetFreedomRule(selection.key);
																			}}
																			type="button"
																		>
																			Delete
																		</button>
																	</div>

																	<div class="mt-4 inline-flex w-fit rounded-full bg-slate-100 p-1">
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'direct'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetRunetFreedomAction(selection.key, 'direct');
																			}}
																			type="button"
																		>
																			Direct
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'block'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetRunetFreedomAction(selection.key, 'block');
																			}}
																			type="button"
																		>
																			Block
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'proxy'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetRunetFreedomAction(selection.key, 'proxy');
																			}}
																			type="button"
																		>
																			Proxy
																		</button>
																	</div>
																</div>
															{/each}
														{/if}
													</div>
												</div>
											</div>
										</div>
									</section>

									<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
										<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
											<div class="max-w-xl">
												<div class="flex items-center gap-2">
													<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
														General
													</p>
													<a
														aria-label="Open KaringX geo source"
														class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white font-ui text-[12px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
														href={KARING_GEO_INFO_URL}
														rel="noreferrer"
														target="_blank"
													>
														i
													</a>
												</div>

												<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
													KaringX geo
												</h2>
												<div class="mt-3 space-y-1 font-ui text-[14px] leading-[1.5] text-slate-500">
													<div>Search the general geo catalog,</div>
													<div>then route each rule separately.</div>
												</div>
												<div class="mt-3 flex flex-wrap items-center gap-2">
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														{karingGeoEnabled ? 'Enabled' : 'Disabled'}
													</div>
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Rules: {karingGeoSelections.length}
													</div>
												</div>
											</div>

											<div class="w-full max-w-2xl space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
												<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
													<div>
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Feature
														</div>
														<div class="mt-2 font-ui text-[14px] font-medium text-slate-900">
															Enable KaringX geo rules
														</div>
													</div>

													<button
														aria-pressed={karingGeoEnabled}
														class={[
															'relative inline-flex h-8 w-14 items-center rounded-full transition',
															karingGeoEnabled ? 'bg-slate-950' : 'bg-slate-200',
															karingGeoSelections.length === 0 ? 'cursor-not-allowed opacity-50' : ''
														]}
														disabled={karingGeoSelections.length === 0}
														onclick={handleToggleKaringGeo}
														type="button"
													>
														<span
															class={[
																'inline-block h-6 w-6 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.12)] transition',
																karingGeoEnabled ? 'translate-x-7' : 'translate-x-1'
															]}
														></span>
													</button>
												</div>

												{#if karingGeoCatalogError}
													<div class="rounded-[18px] border border-rose-200 bg-rose-50 px-4 py-3 font-ui text-[13px] text-rose-700">
														{karingGeoCatalogError}
													</div>
												{/if}

												<div class="grid gap-4 lg:grid-cols-2">
													<div class="rounded-[18px] bg-slate-50 p-4">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															GeoIP
														</div>
														<input
															bind:value={karingGeoGeoipQuery}
															class="mt-3 w-full rounded-[16px] border border-slate-200 bg-white px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400"
															placeholder="Search IP rule"
															spellcheck="false"
															type="text"
														/>
														<div class="mt-3 space-y-2">
															{#if isLoadingKaringGeoCatalog && karingGeoGeoipCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">Loading rules…</div>
															{:else if filteredKaringGeoGeoipCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">No matching IP rules.</div>
															{:else}
																{#each filteredKaringGeoGeoipCatalog as item}
																	<div class="flex items-center justify-between gap-3 rounded-[16px] border border-slate-200 bg-white px-3 py-3">
																		<div class="min-w-0">
																			<div class="truncate font-data text-[13px] text-slate-900">
																				{item.name}
																			</div>
																		</div>

																		<button
																			class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-3 py-1.5 font-ui text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
																			disabled={addingKaringGeoKey === item.key}
																			onclick={() => {
																				void handleAddKaringGeoRule(item);
																			}}
																			type="button"
																		>
																			{#if addingKaringGeoKey === item.key}
																				<span class="h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
																			{/if}
																			<span>Add</span>
																		</button>
																	</div>
																{/each}
															{/if}
														</div>
													</div>

													<div class="rounded-[18px] bg-slate-50 p-4">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															GeoSite
														</div>
														<input
															bind:value={karingGeoGeositeQuery}
															class="mt-3 w-full rounded-[16px] border border-slate-200 bg-white px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400"
															placeholder="Search site rule"
															spellcheck="false"
															type="text"
														/>
														<div class="mt-3 space-y-2">
															{#if isLoadingKaringGeoCatalog && karingGeoGeositeCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">Loading rules…</div>
															{:else if filteredKaringGeoGeositeCatalog.length === 0}
																<div class="font-ui text-[13px] text-slate-500">No matching site rules.</div>
															{:else}
																{#each filteredKaringGeoGeositeCatalog as item}
																	<div class="flex items-center justify-between gap-3 rounded-[16px] border border-slate-200 bg-white px-3 py-3">
																		<div class="min-w-0">
																			<div class="truncate font-data text-[13px] text-slate-900">
																				{item.name}
																			</div>
																		</div>

																		<button
																			class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-3 py-1.5 font-ui text-[12px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
																			disabled={addingKaringGeoKey === item.key}
																			onclick={() => {
																				void handleAddKaringGeoRule(item);
																			}}
																			type="button"
																		>
																			{#if addingKaringGeoKey === item.key}
																				<span class="h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
																			{/if}
																			<span>Add</span>
																		</button>
																	</div>
																{/each}
															{/if}
														</div>
													</div>
												</div>

												<div class="rounded-[18px] bg-slate-50 p-4">
													<div class="flex items-center justify-between gap-3">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Selected rules
														</div>
														<div class="font-ui text-[12px] text-slate-400">
															Each rule can use its own route action.
														</div>
													</div>

													<div class="mt-3 space-y-3">
														{#if karingGeoSelections.length === 0}
															<div class="rounded-[16px] border border-dashed border-slate-200 bg-white px-4 py-4 font-ui text-[13px] text-slate-500">
																Add geoip or geosite rules from search.
															</div>
														{:else}
															{#each karingGeoSelections as selection}
																<div class="rounded-[16px] border border-slate-200 bg-white p-4">
																	<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
																		<div class="min-w-0">
																			<div class="flex flex-wrap items-center gap-2">
																				<div class="rounded-full bg-slate-100 px-2.5 py-1 font-ui text-[11px] font-medium text-slate-600">
																					{selection.kind === 'geoip' ? 'GeoIP' : 'GeoSite'}
																				</div>
																				{#if srsFiles.some((file) => file.name === selection.fileName)}
																					<div class="rounded-full bg-emerald-50 px-2.5 py-1 font-ui text-[11px] font-medium text-emerald-700">
																						Installed
																					</div>
																				{/if}
																			</div>
																			<div class="mt-2 font-data text-[14px] text-slate-900">
																				{selection.name}
																			</div>
																			<a
																				class="mt-1 inline-flex font-ui text-[12px] text-slate-500 underline decoration-slate-300 underline-offset-3 transition hover:text-slate-700"
																				href={selection.sourceUrl}
																				rel="noreferrer"
																				target="_blank"
																			>
																				Open source
																			</a>
																		</div>

																		<button
																			class="inline-flex items-center justify-center rounded-full bg-slate-100 px-3 py-1.5 font-ui text-[12px] font-medium text-slate-700 transition hover:bg-slate-200"
																			onclick={() => {
																				handleDeleteKaringGeoRule(selection.key);
																			}}
																			type="button"
																		>
																			Delete
																		</button>
																	</div>

																	<div class="mt-4 inline-flex w-fit rounded-full bg-slate-100 p-1">
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'direct'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetKaringGeoAction(selection.key, 'direct');
																			}}
																			type="button"
																		>
																			Direct
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'block'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetKaringGeoAction(selection.key, 'block');
																			}}
																			type="button"
																		>
																			Block
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				selection.action === 'proxy'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetKaringGeoAction(selection.key, 'proxy');
																			}}
																			type="button"
																		>
																			Proxy
																		</button>
																	</div>
																</div>
															{/each}
														{/if}
													</div>
												</div>
											</div>
										</div>
									</section>
								</div>
							{/if}

								{#if currentToolTab === 'clients'}
									<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
										<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
											<div class="max-w-xl">
												<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
													Clients
												</p>
												<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
													Client rules
												</h2>
												<div class="mt-3 space-y-1 font-ui text-[14px] leading-[1.5] text-slate-500">
													<div>Choose how traffic from a device</div>
													<div>or app should behave.</div>
												</div>
												<div class="mt-3 space-y-1 font-ui text-[13px] text-slate-500">
													<div>Add one IP or CIDR, then set it to</div>
													<div class="space-y-1">
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																All
															</span>
															<span>uses the normal general rules.</span>
														</div>
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																Direct
															</span>
															<span>skips proxy and special rules.</span>
														</div>
														<div class="flex flex-wrap items-center gap-2">
															<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-ui text-[12px] font-medium text-slate-700">
																Block
															</span>
															<span>denies all traffic from this IP.</span>
														</div>
													</div>
												</div>
											</div>

											<div class="w-full max-w-2xl space-y-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
												<div class="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]">
													<input
														bind:value={clientRoutingIpInput}
														class="w-full rounded-[16px] border border-slate-200 bg-slate-50 px-4 py-3 font-data text-[13px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400 focus:bg-white"
														onkeydown={(event) => {
															if (event.key === 'Enter') {
																handleAddClientRoutingEntry();
															}
														}}
														placeholder="IP or CIDR"
														spellcheck="false"
														type="text"
													/>
													<input
														bind:value={clientRoutingNameInput}
														class="w-full rounded-[16px] border border-slate-200 bg-slate-50 px-4 py-3 font-ui text-[14px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400 focus:bg-white"
														onkeydown={(event) => {
															if (event.key === 'Enter') {
																handleAddClientRoutingEntry();
															}
														}}
														placeholder="Name (optional)"
														spellcheck="false"
														type="text"
													/>
													<button
														class="inline-flex items-center justify-center rounded-full bg-slate-950 px-4 py-3 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900"
														onclick={handleAddClientRoutingEntry}
														type="button"
													>
														Add
													</button>
												</div>

												<div class="rounded-[18px] bg-slate-50 p-4">
													<div class="flex items-center justify-between gap-3">
														<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
															Entries
														</div>
														<div class="font-ui text-[12px] text-slate-400">
															{clientRoutingEntries.length} total
														</div>
													</div>

													<div class="mt-3 space-y-3">
														{#if clientRoutingEntries.length === 0}
															<div class="rounded-[16px] border border-dashed border-slate-200 bg-white px-4 py-4 font-ui text-[13px] text-slate-500">
																Add a device or app IP to start.
															</div>
														{:else}
															{#each clientRoutingEntries as entry}
																<div class="rounded-[16px] border border-slate-200 bg-white p-4">
																	<div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
																		<div class="min-w-0">
																			{#if editingClientRoutingCidr === entry.cidr}
																				<input
																					bind:value={editingClientRoutingName}
																					bind:this={clientRoutingNameEditor}
																					class="w-full rounded-[14px] border border-slate-200 bg-slate-50 px-3 py-2 font-ui text-[14px] font-medium text-slate-900 outline-none transition focus:border-slate-400 focus:bg-white"
																					onblur={() => {
																						applyClientRoutingNameEdit(entry.cidr);
																					}}
																					onkeydown={(event) => {
																						if (event.key === 'Enter') {
																							applyClientRoutingNameEdit(entry.cidr);
																						} else if (event.key === 'Escape') {
																							cancelEditingClientRoutingName();
																						}
																					}}
																					placeholder="Name (optional)"
																					spellcheck="false"
																					type="text"
																				/>
																			{:else}
																				<button
																					class="block max-w-full text-left"
																					onclick={() => {
																						startEditingClientRoutingName(entry);
																					}}
																					type="button"
																				>
																					<div class="truncate font-ui text-[15px] font-semibold text-slate-900">
																						{entry.name || 'Add name'}
																					</div>
																					<div class="mt-1 truncate font-data text-[12px] text-slate-500">
																						{entry.cidr}
																					</div>
																				</button>
																			{/if}
																		</div>

																		<button
																			class="inline-flex items-center justify-center rounded-full bg-slate-100 px-3 py-1.5 font-ui text-[12px] font-medium text-slate-700 transition hover:bg-slate-200"
																			onclick={() => {
																				handleDeleteClientRoutingEntry(entry.cidr);
																			}}
																			type="button"
																		>
																			Delete
																		</button>
																	</div>

																	<div class="mt-4 inline-flex w-fit rounded-full bg-slate-100 p-1">
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				entry.action === 'all'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetClientRoutingAction(entry.cidr, 'all');
																			}}
																			type="button"
																		>
																			All
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				entry.action === 'direct'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetClientRoutingAction(entry.cidr, 'direct');
																			}}
																			type="button"
																		>
																			Direct
																		</button>
																		<button
																			class={[
																				'rounded-full px-4 py-2 font-ui text-[13px] font-medium transition',
																				entry.action === 'block'
																					? 'bg-slate-950 text-white'
																					: 'text-slate-500 hover:text-slate-800'
																			]}
																			onclick={() => {
																				handleSetClientRoutingAction(entry.cidr, 'block');
																			}}
																			type="button"
																		>
																			Block
																		</button>
																	</div>
																</div>
															{/each}
														{/if}
													</div>
												</div>
											</div>
										</div>
									</section>
								{/if}

								{#if currentToolTab === 'proxy'}
								<section class="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
									<div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
										<div class="max-w-xl">
											<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
												Proxy
											</p>
											<h2 class="mt-2 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
												Replace VLESS outbound
											</h2>
											<div class="mt-3 flex flex-wrap items-center gap-2">
												{#if currentProxySummary.tag}
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Tag: {currentProxySummary.tag}
													</div>
												{/if}
												{#if currentProxySummary.type}
													<div class="rounded-full bg-white px-3 py-1.5 font-ui text-[12px] text-slate-600">
														Type: {currentProxySummary.type}
													</div>
												{/if}
												{#if currentProxySummary.server}
													<div class="rounded-full bg-white px-3 py-1.5 font-data text-[12px] text-slate-500">
														{currentProxySummary.server}
													</div>
												{/if}
											</div>
										</div>

										<div class="w-full max-w-2xl rounded-[24px] border border-slate-200 bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.04)]">
											<label class="block">
												<div class="font-ui text-[13px] font-medium text-slate-700">VLESS URL</div>
												<textarea
													bind:value={proxyUrlInput}
													class="mt-3 min-h-32 w-full rounded-[22px] border border-slate-200 bg-slate-50 px-4 py-3 font-data text-[13px] leading-[1.5] text-slate-700 outline-none transition focus:border-slate-400 focus:bg-white"
													placeholder="vless://..."
													spellcheck="false"
												></textarea>
											</label>

											<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
												<div class="space-y-1 font-ui text-[12px] text-slate-500">
													<div class="flex flex-wrap items-center gap-1">
														<span>Current importer supports</span>
														<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-data text-[12px] text-slate-700">
															vless://
														</span>
														<span>with</span>
														<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-data text-[12px] text-slate-700">
															type=tcp
														</span>
													</div>
													<div class="flex flex-wrap items-center gap-1">
														<span>and</span>
														<span class="inline-flex rounded-full bg-white px-2 py-0.5 font-data text-[12px] text-slate-700">
															security=tls|reality|none
														</span>
													</div>
												</div>

												<button
													class="inline-flex items-center justify-center rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
													disabled={!currentProxySummary.tag}
													onclick={handleImportProxyUrl}
													type="button"
												>
													Replace outbound
												</button>
											</div>
										</div>
									</div>
								</section>
							{/if}
						</div>
					{/if}

					{#if currentTab === 'raw'}
						<div class="mt-6 space-y-4">
							<div class="flex flex-wrap items-center justify-between gap-3">
								<div class="flex flex-wrap items-center gap-2">
									<button
										class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
										disabled={isValidating}
										onclick={() => {
											void handleValidate();
										}}
										type="button"
									>
										{#if isValidating}
											<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
										{/if}
										<span>{isValidating ? 'Validating' : 'Validate'}</span>
									</button>

									<button
										class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 px-4 py-2 font-ui text-[13px] font-semibold text-slate-800 transition hover:bg-slate-200 disabled:cursor-wait disabled:opacity-80"
										disabled={isPreparingSave}
										onclick={() => {
											void handlePrepareSave();
										}}
										type="button"
									>
										{#if isPreparingSave}
											<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"></span>
										{/if}
										<span>{isPreparingSave ? 'Preparing' : 'Save'}</span>
									</button>
								</div>

								<div
									class={[
										'rounded-full px-3 py-2 font-ui text-[12px] font-medium',
										draftParseError ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
									]}
								>
									{draftParseError ? 'JSON invalid' : 'JSON valid'}
								</div>
							</div>

							<div class="overflow-hidden rounded-[24px] border border-slate-200 bg-slate-50/70">
								<div class="border-b border-slate-200 px-4 py-3">
									<div class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">
										Raw config
									</div>
								</div>

								<MonacoJsonEditor bind:value={rawDraft} height="32rem" />
							</div>

							{#if draftParseError}
								<div class="rounded-[20px] border border-rose-200 bg-rose-50 p-4">
									<p class="font-ui text-[12px] font-semibold tracking-[0.02em] text-rose-700">
										Local parser
									</p>
									<pre
										class="mt-2 whitespace-pre-wrap break-words font-data text-[12px] leading-[1.5] text-rose-700"
									>{draftParseError}</pre>
								</div>
							{/if}

							{#if validationResult}
								<div
									class={[
										'rounded-[20px] border p-4',
										validationResult.success
											? 'border-emerald-200 bg-emerald-50/70'
											: 'border-rose-200 bg-rose-50/70'
									]}
								>
									<div class="flex flex-wrap items-center justify-between gap-3">
										<div>
											<p
												class={[
													'font-ui text-[12px] font-semibold tracking-[0.02em]',
													validationResult.success ? 'text-emerald-700' : 'text-rose-700'
												]}
											>
												Validation response
											</p>
											<p class="mt-1 font-data text-[12px] text-slate-500">
												{validationResult.command}
											</p>
										</div>

										<div
											class={[
												'rounded-full px-3 py-1.5 font-ui text-[12px] font-medium',
												validationResult.success
													? 'bg-emerald-100 text-emerald-700'
													: 'bg-rose-100 text-rose-700'
											]}
										>
											{validationResult.success ? 'Valid' : 'Invalid'}
										</div>
									</div>

									{#if validationResult.stdout}
										<div class="mt-4">
											<p class="font-ui text-[12px] font-medium text-slate-500">stdout</p>
											<pre
												class="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-[16px] bg-white/80 p-3 font-data text-[12px] leading-[1.5] text-slate-700"
											>{validationResult.stdout.trimEnd()}</pre>
										</div>
									{/if}

									{#if validationResult.stderr}
										<div class="mt-4">
											<p class="font-ui text-[12px] font-medium text-slate-500">stderr</p>
											<pre
												class="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-[16px] bg-white/80 p-3 font-data text-[12px] leading-[1.5] text-slate-700"
											>{validationResult.stderr.trimEnd()}</pre>
										</div>
									{/if}
								</div>
							{/if}
						</div>
					{/if}

					{#if currentTab === 'backups'}
						<div class="mt-6 space-y-4">
							{#if backupsError}
								<div class="rounded-[20px] border border-rose-200 bg-rose-50 p-4 font-ui text-[13px] text-rose-700">
									{backupsError}
								</div>
							{/if}

							{#if isLoadingBackups && backups.length === 0}
								<div class="grid gap-3">
									<div class="h-20 rounded-[20px] bg-slate-100"></div>
									<div class="h-20 rounded-[20px] bg-slate-100/80"></div>
								</div>
							{:else if backups.length === 0}
								<div class="rounded-[20px] border border-slate-200 bg-slate-50/70 p-5">
									<p class="font-ui text-[14px] font-medium text-slate-700">No backups yet.</p>
								</div>
							{:else}
								<div class="grid gap-3">
									{#each backups as backup}
										<article
											class="flex flex-col gap-4 rounded-[20px] border border-slate-200 bg-slate-50/70 p-4 md:flex-row md:items-center md:justify-between"
										>
											<div class="min-w-0">
												<h2 class="truncate font-ui text-[15px] font-semibold text-slate-900">
													{backup.name}
												</h2>
												<div class="mt-2 flex flex-wrap items-center gap-2">
													<div class="rounded-full bg-white px-3 py-1.5 font-data text-[12px] text-slate-500">
														{formatDateTime(backup.modified_at)}
													</div>
													<div class="rounded-full bg-white px-3 py-1.5 font-data text-[12px] text-slate-500">
														{formatBytes(backup.size_bytes)}
													</div>
												</div>
											</div>

											<button
												class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
												disabled={restoringBackupName === backup.name}
												onclick={() => {
													void handleRestoreBackup(backup);
												}}
												type="button"
											>
												{#if restoringBackupName === backup.name}
													<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
												{/if}
												<span>
													{restoringBackupName === backup.name ? 'Restoring' : 'Use as config'}
												</span>
											</button>
										</article>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
				{/if}
			</section>

			<footer class="mt-10 pb-8 pt-2">
				<div class="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 font-ui text-[13px] text-slate-500">
					<span>Made with</span>
					<span aria-hidden="true" class="inline-flex min-w-[1.15em] items-center justify-center align-middle text-[15px] leading-none">
						{FOOTER_EMOJIS[footerEmojiIndex]}
					</span>
					<span>by</span>
					<a
						class="font-semibold text-slate-700 transition hover:text-slate-950"
						href="https://tab.mk"
						rel="noreferrer noopener"
						target="_blank"
					>
						TAB_mk
					</a>
				</div>
			</footer>
		</main>
	</div>
</div>

{#if diffModalOpen}
	<div class="fixed inset-0 z-40 flex items-center justify-center bg-white/78 px-4 py-6 backdrop-blur-xl">
		<div
			class="w-full max-w-5xl rounded-[24px] border border-slate-200/80 bg-white p-4 shadow-[0_12px_16px_-4px_rgba(36,36,36,0.08)] sm:p-5"
		>
			<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<p class="font-ui text-[12px] font-medium tracking-[0.02em] text-slate-500">Save diff</p>
					<h2 class="mt-1 font-display text-[28px] leading-[1.1] font-medium text-slate-900">
						Confirm config update
					</h2>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<button
						class="inline-flex items-center justify-center rounded-full bg-slate-100 px-4 py-2 font-ui text-[13px] font-medium text-slate-700 transition hover:bg-slate-200"
						onclick={() => {
							diffModalOpen = false;
						}}
						type="button"
					>
						Close
					</button>

					<button
						class="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2 font-ui text-[13px] font-semibold text-white transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-80"
						disabled={isConfirmingSave}
						onclick={() => {
							void handleConfirmSave();
						}}
						type="button"
					>
						{#if isConfirmingSave}
							<span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white"></span>
						{/if}
						<span>{isConfirmingSave ? 'Applying' : 'Confirm'}</span>
					</button>
				</div>
			</div>

			<div class="mt-5 overflow-hidden rounded-[20px] border border-slate-200 bg-slate-50/70">
				<div class="max-h-[32rem] overflow-auto p-3 font-data text-[12px] leading-[1.5]">
					{#if changedDiffLines.length === 0}
						<div class="px-2 py-2 font-ui text-[13px] text-slate-500">No visible changes.</div>
					{/if}

					{#each changedDiffLines as line}
						<div
							class={[
								'flex gap-3 rounded-md px-2 py-0.5',
								line.type === 'add'
									? 'bg-emerald-50 text-emerald-800'
									: line.type === 'remove'
										? 'bg-rose-50 text-rose-800'
										: 'text-slate-500'
							]}
						>
							<span class="w-3 shrink-0 text-center">
								{line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
							</span>
							<pre class="min-w-0 whitespace-pre-wrap break-words">{line.value}</pre>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
{/if}
