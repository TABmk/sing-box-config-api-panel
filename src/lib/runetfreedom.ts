import { loadCachedGithubJson } from './github-cache';

export type RunetFreedomKind = 'geoip' | 'geosite';

export type RunetFreedomAction = 'direct' | 'block' | 'proxy';

export type RunetFreedomCatalogItem = {
	key: string;
	kind: RunetFreedomKind;
	name: string;
	fileName: string;
	sourceUrl: string;
	downloadUrl: string;
};

export type RunetFreedomSelection = RunetFreedomCatalogItem & {
	action: RunetFreedomAction;
};

type GithubContentEntry = {
	name?: string;
	type?: string;
};

type StoredRunetFreedomSelection = {
	kind: RunetFreedomKind;
	name: string;
	action: RunetFreedomAction;
};

type StoredRunetFreedomState = {
	enabled: boolean;
	selections: StoredRunetFreedomSelection[];
};

const STORAGE_KEY_PREFIX = 'sing-box-config-api.runetfreedom';
const RULESET_REF = 'sing';
const RULESET_REPO = 'KaringX/karing-ruleset';
const RULESET_INFO_BASE = `https://github.com/${RULESET_REPO}/blob/${RULESET_REF}/russia/runetfreedom/sing-box`;
const RULESET_RAW_BASE = `https://raw.githubusercontent.com/${RULESET_REPO}/${RULESET_REF}/russia/runetfreedom/sing-box`;
const RULESET_API_BASE = `https://api.github.com/repos/${RULESET_REPO}/contents/russia/runetfreedom/sing-box`;
const CATALOG_CACHE_TTL_MS = 1000 * 60 * 60 * 12;

const getDirectoryName = (kind: RunetFreedomKind) =>
	kind === 'geoip' ? 'rule-set-geoip' : 'rule-set-geosite';

const buildFileName = (name: string) => (name.endsWith('.srs') ? name : `${name}.srs`);

const buildCatalogItem = (kind: RunetFreedomKind, name: string): RunetFreedomCatalogItem => {
	const fileName = buildFileName(name);
	const directoryName = getDirectoryName(kind);
	const normalizedName = fileName.replace(/\.srs$/i, '');

	return {
		key: `${kind}:${normalizedName}`,
		kind,
		name: normalizedName,
		fileName,
		sourceUrl: `${RULESET_INFO_BASE}/${directoryName}/${fileName}`,
		downloadUrl: `${RULESET_RAW_BASE}/${directoryName}/${fileName}`
	};
};

export const createRunetFreedomSelection = (
	item: RunetFreedomCatalogItem,
	action: RunetFreedomAction = 'direct'
): RunetFreedomSelection => ({
	...item,
	action
});

export const loadRunetFreedomCatalog = async (
	kind: RunetFreedomKind
): Promise<RunetFreedomCatalogItem[]> => {
	const directoryName = getDirectoryName(kind);
	const entries = await loadCachedGithubJson<GithubContentEntry[]>(
		`runetfreedom.${RULESET_REF}.${directoryName}.v1`,
		`${RULESET_API_BASE}/${directoryName}?ref=${RULESET_REF}`,
		CATALOG_CACHE_TTL_MS
	);

	return entries
		.filter((entry) => entry.type === 'file' && typeof entry.name === 'string' && entry.name.endsWith('.srs'))
		.map((entry) => buildCatalogItem(kind, entry.name ?? ''))
		.sort((left, right) => left.name.localeCompare(right.name));
};

export const getRunetFreedomStorageKey = (host: string) =>
	`${STORAGE_KEY_PREFIX}.${host.trim().toLowerCase() || 'default'}`;

export const loadRunetFreedomState = (host: string) => {
	if (typeof localStorage === 'undefined') {
		return {
			enabled: false,
			selections: [] as RunetFreedomSelection[]
		};
	}

	const rawValue = localStorage.getItem(getRunetFreedomStorageKey(host));

	if (!rawValue) {
		return {
			enabled: false,
			selections: [] as RunetFreedomSelection[]
		};
	}

	try {
		const parsed = JSON.parse(rawValue) as Partial<StoredRunetFreedomState>;
		const storedSelections = Array.isArray(parsed.selections) ? parsed.selections : [];

		return {
			enabled: parsed.enabled === true,
			selections: storedSelections
				.filter(
					(entry): entry is StoredRunetFreedomSelection =>
						(entry?.kind === 'geoip' || entry?.kind === 'geosite') &&
						typeof entry?.name === 'string' &&
						(entry?.action === 'direct' || entry?.action === 'block' || entry?.action === 'proxy')
				)
				.map((entry) => createRunetFreedomSelection(buildCatalogItem(entry.kind, entry.name), entry.action))
		};
	} catch {
		return {
			enabled: false,
			selections: [] as RunetFreedomSelection[]
		};
	}
};

export const saveRunetFreedomState = (
	host: string,
	state: {
		enabled: boolean;
		selections: RunetFreedomSelection[];
	}
) => {
	if (typeof localStorage === 'undefined') {
		return;
	}

	localStorage.setItem(
		getRunetFreedomStorageKey(host),
		JSON.stringify({
			enabled: state.enabled,
			selections: state.selections.map((selection) => ({
				kind: selection.kind,
				name: selection.name,
				action: selection.action
			}))
		} satisfies StoredRunetFreedomState)
	);
};
