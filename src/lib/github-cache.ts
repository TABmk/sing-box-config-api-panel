const STORAGE_KEY_PREFIX = 'sing-box-config-api.github-cache';
const DEFAULT_TTL_MS = 1000 * 60 * 60 * 12;

type CachedRecord<T> = {
	expiresAt: number;
	value: T;
};

const memoryCache = new Map<string, CachedRecord<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getStorageKey = (key: string) => `${STORAGE_KEY_PREFIX}.${key}`;

const readStoredRecord = <T>(key: string): CachedRecord<T> | null => {
	const memoryValue = memoryCache.get(key) as CachedRecord<T> | undefined;

	if (memoryValue) {
		return memoryValue;
	}

	if (typeof localStorage === 'undefined') {
		return null;
	}

	const rawValue = localStorage.getItem(getStorageKey(key));

	if (!rawValue) {
		return null;
	}

	try {
		const parsed = JSON.parse(rawValue) as Partial<CachedRecord<T>>;

		if (typeof parsed.expiresAt !== 'number' || !('value' in parsed)) {
			return null;
		}

		const record = {
			expiresAt: parsed.expiresAt,
			value: parsed.value as T
		} satisfies CachedRecord<T>;

		memoryCache.set(key, record);

		return record;
	} catch {
		return null;
	}
};

const writeStoredRecord = <T>(key: string, value: T, ttlMs: number) => {
	const record = {
		expiresAt: Date.now() + ttlMs,
		value
	} satisfies CachedRecord<T>;

	memoryCache.set(key, record);

	if (typeof localStorage === 'undefined') {
		return;
	}

	try {
		localStorage.setItem(getStorageKey(key), JSON.stringify(record));
	} catch {
		// Ignore storage quota and private-mode write failures.
	}
};

export const loadCachedGithubJson = async <T>(
	key: string,
	url: string,
	ttlMs: number = DEFAULT_TTL_MS
): Promise<T> => {
	const cachedRecord = readStoredRecord<T>(key);

	if (cachedRecord && cachedRecord.expiresAt > Date.now()) {
		return cachedRecord.value;
	}

	const existingRequest = inFlightRequests.get(key) as Promise<T> | undefined;

	if (existingRequest) {
		return existingRequest;
	}

	const request = (async () => {
		try {
			const response = await fetch(url, {
				headers: {
					accept: 'application/vnd.github+json'
				}
			});

			if (!response.ok) {
				throw new Error(`GitHub request failed: ${response.status}`);
			}

			const payload = (await response.json()) as T;
			writeStoredRecord(key, payload, ttlMs);

			return payload;
		} catch (error) {
			if (cachedRecord) {
				return cachedRecord.value;
			}

			throw error;
		} finally {
			inFlightRequests.delete(key);
		}
	})();

	inFlightRequests.set(key, request);

	return request;
};
