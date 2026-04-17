export type ManualRuleAction = 'direct' | 'block' | 'proxy';

export type ManualRuleEntry = {
	id: string;
	name: string;
	rawText: string;
	action: ManualRuleAction;
	enabled: boolean;
};

type StoredManualRuleState = {
	entries: ManualRuleEntry[];
};

const STORAGE_KEY_PREFIX = 'sing-box-config-api.manual-rules';

const getManualRulesStorageKey = (host: string) =>
	`${STORAGE_KEY_PREFIX}.${host.trim().toLowerCase() || 'default'}`;

const isValidAction = (value: unknown): value is ManualRuleAction =>
	value === 'direct' || value === 'block' || value === 'proxy';

export const createManualRuleEntry = (
	values: Partial<ManualRuleEntry> & Pick<ManualRuleEntry, 'rawText'>
): ManualRuleEntry => ({
	id: values.id || crypto.randomUUID(),
	name: values.name?.trim() ?? '',
	rawText: values.rawText,
	action: values.action ?? 'direct',
	enabled: values.enabled ?? true
});

export const loadManualRuleState = (host: string) => {
	if (typeof localStorage === 'undefined') {
		return [] as ManualRuleEntry[];
	}

	const rawValue = localStorage.getItem(getManualRulesStorageKey(host));

	if (!rawValue) {
		return [] as ManualRuleEntry[];
	}

	try {
		const parsed = JSON.parse(rawValue) as Partial<StoredManualRuleState>;
		const entries = Array.isArray(parsed.entries) ? parsed.entries : [];

		return entries
			.filter(
				(entry): entry is ManualRuleEntry =>
					typeof entry?.id === 'string' &&
					typeof entry?.name === 'string' &&
					typeof entry?.rawText === 'string' &&
					typeof entry?.enabled === 'boolean' &&
					isValidAction(entry?.action)
			)
			.map((entry) => ({
				id: entry.id,
				name: entry.name.trim(),
				rawText: entry.rawText,
				action: entry.action,
				enabled: entry.enabled
			}));
	} catch {
		return [] as ManualRuleEntry[];
	}
};

export const saveManualRuleState = (host: string, entries: ManualRuleEntry[]) => {
	if (typeof localStorage === 'undefined') {
		return;
	}

	localStorage.setItem(
		getManualRulesStorageKey(host),
		JSON.stringify({
			entries: entries.map((entry) => ({
				id: entry.id,
				name: entry.name,
				rawText: entry.rawText,
				action: entry.action,
				enabled: entry.enabled
			}))
		} satisfies StoredManualRuleState)
	);
};
