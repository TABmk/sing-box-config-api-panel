export type ClientRoutingAction = 'all' | 'direct' | 'block';

export type ClientRoutingEntry = {
	cidr: string;
	name: string;
	action: ClientRoutingAction;
};

type StoredClientRoutingState = {
	entries: ClientRoutingEntry[];
};

const STORAGE_KEY_PREFIX = 'sing-box-config-api.client-routing';

const getClientRoutingStorageKey = (host: string) =>
	`${STORAGE_KEY_PREFIX}.${host.trim().toLowerCase() || 'default'}`;

const isValidAction = (value: unknown): value is ClientRoutingAction =>
	value === 'all' || value === 'direct' || value === 'block';

export const createClientRoutingEntry = (
	cidr: string,
	name = '',
	action: ClientRoutingAction = 'all'
): ClientRoutingEntry => ({
	cidr,
	name,
	action
});

export const loadClientRoutingState = (host: string) => {
	if (typeof localStorage === 'undefined') {
		return [] as ClientRoutingEntry[];
	}

	const rawValue = localStorage.getItem(getClientRoutingStorageKey(host));

	if (!rawValue) {
		return [] as ClientRoutingEntry[];
	}

	try {
		const parsed = JSON.parse(rawValue) as Partial<StoredClientRoutingState>;
		const entries = Array.isArray(parsed.entries) ? parsed.entries : [];

		return entries
			.filter(
				(entry): entry is ClientRoutingEntry =>
					typeof entry?.cidr === 'string' &&
					typeof entry?.name === 'string' &&
					isValidAction(entry?.action)
			)
			.map((entry) => ({
				cidr: entry.cidr.trim(),
				name: entry.name.trim(),
				action: entry.action
			}))
			.filter((entry) => entry.cidr.length > 0);
	} catch {
		return [] as ClientRoutingEntry[];
	}
};

export const saveClientRoutingState = (host: string, entries: ClientRoutingEntry[]) => {
	if (typeof localStorage === 'undefined') {
		return;
	}

	localStorage.setItem(
		getClientRoutingStorageKey(host),
		JSON.stringify({
			entries: entries.map((entry) => ({
				cidr: entry.cidr,
				name: entry.name,
				action: entry.action
			}))
		} satisfies StoredClientRoutingState)
	);
};
