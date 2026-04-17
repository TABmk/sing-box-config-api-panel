import { loadCachedGithubJson } from './github-cache';

export type KaringGeoKind = 'geoip' | 'geosite';

export type KaringGeoAction = 'direct' | 'block' | 'proxy';

export type KaringGeoCatalogItem = {
	key: string;
	kind: KaringGeoKind;
	name: string;
	fileName: string;
	sourceUrl: string;
	downloadUrl: string;
};

export type KaringGeoSelection = KaringGeoCatalogItem & {
	action: KaringGeoAction;
};

type GithubTreeEntry = {
	path?: string;
	type?: string;
};

type StoredKaringGeoSelection = {
	kind: KaringGeoKind;
	name: string;
	action: KaringGeoAction;
};

type StoredKaringGeoState = {
	enabled: boolean;
	selections: StoredKaringGeoSelection[];
};

const STORAGE_KEY_PREFIX = 'sing-box-config-api.karing-geo';
const RULESET_REF = 'sing';
const RULESET_REPO = 'KaringX/karing-ruleset';
const RULESET_INFO_BASE = `https://github.com/${RULESET_REPO}/blob/${RULESET_REF}/geo`;
const RULESET_RAW_BASE = `https://raw.githubusercontent.com/${RULESET_REPO}/${RULESET_REF}/geo`;
const RULESET_TREE_API = `https://api.github.com/repos/${RULESET_REPO}/git/trees/${RULESET_REF}?recursive=1`;
const CATALOG_CACHE_TTL_MS = 1000 * 60 * 60 * 12;

const getDirectoryName = (kind: KaringGeoKind) => (kind === 'geoip' ? 'geoip' : 'geosite');

const buildFileName = (name: string) => (name.endsWith('.srs') ? name : `${name}.srs`);

const buildCatalogItem = (kind: KaringGeoKind, name: string): KaringGeoCatalogItem => {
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

export const createKaringGeoSelection = (
	item: KaringGeoCatalogItem,
	action: KaringGeoAction = 'direct'
): KaringGeoSelection => ({
	...item,
	action
});

export const loadKaringGeoCatalog = async (
	kind: KaringGeoKind
): Promise<KaringGeoCatalogItem[]> => {
	const directoryName = getDirectoryName(kind);
	const payload = await loadCachedGithubJson<{ tree?: GithubTreeEntry[] }>(
		`karing-geo.${RULESET_REF}.tree.v1`,
		RULESET_TREE_API,
		CATALOG_CACHE_TTL_MS
	);
	const entries = Array.isArray(payload.tree) ? payload.tree : [];
	const prefix = `geo/${directoryName}/`;

	return entries
		.filter(
			(entry) =>
				entry.type === 'blob' &&
				typeof entry.path === 'string' &&
				entry.path.startsWith(prefix) &&
				entry.path.endsWith('.srs')
		)
		.map((entry) => buildCatalogItem(kind, entry.path?.slice(prefix.length) ?? ''))
		.sort((left, right) => left.name.localeCompare(right.name));
};

export const getKaringGeoStorageKey = (host: string) =>
	`${STORAGE_KEY_PREFIX}.${host.trim().toLowerCase() || 'default'}`;

export const loadKaringGeoState = (host: string) => {
	if (typeof localStorage === 'undefined') {
		return {
			enabled: false,
			selections: [] as KaringGeoSelection[]
		};
	}

	const rawValue = localStorage.getItem(getKaringGeoStorageKey(host));

	if (!rawValue) {
		return {
			enabled: false,
			selections: [] as KaringGeoSelection[]
		};
	}

	try {
		const parsed = JSON.parse(rawValue) as Partial<StoredKaringGeoState>;
		const storedSelections = Array.isArray(parsed.selections) ? parsed.selections : [];

		return {
			enabled: parsed.enabled === true,
			selections: storedSelections
				.filter(
					(entry): entry is StoredKaringGeoSelection =>
						(entry?.kind === 'geoip' || entry?.kind === 'geosite') &&
						typeof entry?.name === 'string' &&
						(entry?.action === 'direct' || entry?.action === 'block' || entry?.action === 'proxy')
				)
				.map((entry) => createKaringGeoSelection(buildCatalogItem(entry.kind, entry.name), entry.action))
		};
	} catch {
		return {
			enabled: false,
			selections: [] as KaringGeoSelection[]
		};
	}
};

export const saveKaringGeoState = (
	host: string,
	state: {
		enabled: boolean;
		selections: KaringGeoSelection[];
	}
) => {
	if (typeof localStorage === 'undefined') {
		return;
	}

	localStorage.setItem(
		getKaringGeoStorageKey(host),
		JSON.stringify({
			enabled: state.enabled,
			selections: state.selections.map((selection) => ({
				kind: selection.kind,
				name: selection.name,
				action: selection.action
			}))
		} satisfies StoredKaringGeoState)
	);
};
