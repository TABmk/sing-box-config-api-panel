export type BackendConnection = {
  host: string;
  secret: string;
};

export type BackendHealthResponse = {
  status: string;
  listen_addr: string;
  config_source: string;
  sing_box_config_path: string;
  backups_dir: string;
};

export type CommandResponse = {
  command: string;
  success: boolean;
  exit_code: number | null;
  stdout: string;
  stderr: string;
};

export type ConfigFileResponse = {
  path: string;
  raw: string;
  json: Record<string, unknown> | unknown[] | null;
  parse_error: string | null;
};

export type BackupEntry = {
  name: string;
  path: string;
  size_bytes: number;
  modified_at: string;
};

export type BackupsResponse = {
  backups: BackupEntry[];
};

export type UpdateConfigResponse = {
  path: string;
  backup: BackupEntry | null;
};

export type RestoreBackupResponse = {
  restored_from: BackupEntry;
  previous_config_backup: BackupEntry | null;
};

export type SrsEntry = {
  name: string;
  path: string;
  size_bytes: number;
  modified_at: string;
};

export type SrsFilesResponse = {
  files: SrsEntry[];
};

export type DownloadSrsResponse = {
  source_url: string;
  file: SrsEntry;
};

type LoadedBackendConnection = {
  connection: BackendConnection;
  hasStoredConnection: boolean;
};

const STORAGE_KEY = 'sing-box-config-api.backend';
const DEFAULT_HOST = '127.0.0.1:17118';
const DEFAULT_SECRET = 'xxx';
const BACKEND_PORT = '17118';
const HEALTH_PATH = '/health';
const STATUS_PATH = '/status';
const CONFIG_PATH = '/config';
const CHECK_PATH = '/check';
const RESTART_PATH = '/restart';
const BACKUPS_PATH = '/backups';
const SRS_PATH = '/srs';

export const getDefaultBackendConnection = (): BackendConnection => ({
  host: DEFAULT_HOST,
  secret: DEFAULT_SECRET
});

export const sanitizeBackendConnection = (
  connection: BackendConnection
): BackendConnection => {
  const normalizedHost = normalizeHostInput(connection.host);

  return {
    host: normalizedHost || DEFAULT_HOST,
    secret: connection.secret.trim() || DEFAULT_SECRET
  };
};

const normalizeHostInput = (value: string) => {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return DEFAULT_HOST;
  }

  const candidate = /^https?:\/\//i.test(trimmedValue)
    ? trimmedValue
    : `http://${trimmedValue}`;

  try {
    const url = new URL(candidate);

    return url.host || DEFAULT_HOST;
  } catch {
    return trimmedValue
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .replace(/\/+$/, '');
  }
};

export const loadBackendConnection = (): LoadedBackendConnection => {
  if (typeof localStorage === 'undefined') {
    return {
      connection: getDefaultBackendConnection(),
      hasStoredConnection: false
    };
  }

  const rawValue = localStorage.getItem(STORAGE_KEY);

  if (!rawValue) {
    return {
      connection: getDefaultBackendConnection(),
      hasStoredConnection: false
    };
  }

  try {
    const parsed = JSON.parse(rawValue) as Partial<BackendConnection>;

    return {
      connection: sanitizeBackendConnection({
        host: parsed.host ?? DEFAULT_HOST,
        secret: parsed.secret ?? DEFAULT_SECRET
      }),
      hasStoredConnection: true
    };
  } catch {
    return {
      connection: getDefaultBackendConnection(),
      hasStoredConnection: false
    };
  }
};

export const saveBackendConnection = (connection: BackendConnection) => {
  if (typeof localStorage === 'undefined') {
    return;
  }

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(sanitizeBackendConnection(connection))
  );
};

export const getBackendBaseUrl = (connection: BackendConnection) => {
  const sanitized = sanitizeBackendConnection(connection);
  const url = new URL(`http://${sanitized.host}`);

  if (!url.port) {
    url.port = BACKEND_PORT;
  }

  return `${url.origin}/api`;
};

const getResponseErrorMessage = (status: number, path: string) => {
  if (status === 401 || status === 403) {
    return 'Wrong secret';
  }

  if (status === 404) {
    if (path === STATUS_PATH) {
      return 'Status endpoint missing';
    }

    if (path === RESTART_PATH) {
      return 'Restart endpoint missing';
    }

    return 'Health endpoint missing';
  }

  return `Request failed (${status})`;
};

const getRequestErrorMessage = (error: unknown) => {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Request timed out';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Connection failed';
};

const requestBackend = async <T>(
  connection: BackendConnection,
  path: string,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
  body?: unknown,
  timeoutMs = 5000
): Promise<T> => {
  const sanitized = sanitizeBackendConnection(connection);
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${getBackendBaseUrl(sanitized)}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-api-secret': sanitized.secret
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(getResponseErrorMessage(response.status, path));
    }

    return (await response.json()) as T;
  } catch (error) {
    throw new Error(getRequestErrorMessage(error));
  } finally {
    window.clearTimeout(timeoutId);
  }
};

export const checkBackendHealth = (
  connection: BackendConnection,
  timeoutMs = 5000
) => requestBackend<BackendHealthResponse>(connection, HEALTH_PATH, 'GET', undefined, timeoutMs);

export const getSingBoxStatus = (
  connection: BackendConnection,
  timeoutMs = 5000
) => requestBackend<CommandResponse>(connection, STATUS_PATH, 'GET', undefined, timeoutMs);

export const restartSingBox = (
  connection: BackendConnection,
  timeoutMs = 10000
) => requestBackend<CommandResponse>(connection, RESTART_PATH, 'POST', undefined, timeoutMs);

export const getConfig = (connection: BackendConnection, timeoutMs = 5000) =>
  requestBackend<ConfigFileResponse>(connection, CONFIG_PATH, 'GET', undefined, timeoutMs);

export const checkConfig = (
  connection: BackendConnection,
  config: unknown,
  timeoutMs = 10000
) =>
  requestBackend<CommandResponse>(
    connection,
    CHECK_PATH,
    'POST',
    { config },
    timeoutMs
  );

export const updateConfig = (
  connection: BackendConnection,
  config: unknown,
  timeoutMs = 10000
) =>
  requestBackend<UpdateConfigResponse>(
    connection,
    CONFIG_PATH,
    'PUT',
    { config },
    timeoutMs
  );

export const listBackups = (connection: BackendConnection, timeoutMs = 5000) =>
  requestBackend<BackupsResponse>(connection, BACKUPS_PATH, 'GET', undefined, timeoutMs);

export const restoreBackup = (
  connection: BackendConnection,
  backupName: string,
  timeoutMs = 10000
) =>
  requestBackend<RestoreBackupResponse>(
    connection,
    `${BACKUPS_PATH}/${encodeURIComponent(backupName)}/restore`,
    'POST',
    undefined,
    timeoutMs
  );

export const listSrsFiles = (connection: BackendConnection, timeoutMs = 5000) =>
  requestBackend<SrsFilesResponse>(connection, SRS_PATH, 'GET', undefined, timeoutMs);

export const downloadSrsFile = (
  connection: BackendConnection,
  url: string,
  timeoutMs = 20000
) =>
  requestBackend<DownloadSrsResponse>(
    connection,
    `${SRS_PATH}/download`,
    'POST',
    { url },
    timeoutMs
  );
