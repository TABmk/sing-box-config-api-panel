import type { Writable } from 'svelte/store';

import type { BackendConnection, CommandResponse } from '$lib/backend';

export type BackendHealthState = {
  status: 'unknown' | 'checking' | 'ok' | 'error';
  message: string;
  checkedAt: number | null;
};

export type SingBoxStatusState = {
  status: 'unknown' | 'checking' | 'ok' | 'error';
  message: string;
  checkedAt: number | null;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  command: string;
};

export type BackendUiContext = {
  activeConnection: Writable<BackendConnection>;
  health: Writable<BackendHealthState>;
  singBoxStatus: Writable<SingBoxStatusState>;
  isRestarting: Writable<boolean>;
  previewMode: Writable<boolean>;
  openBackendModal: () => void;
  restartSingBox: () => Promise<void>;
};

export const BACKEND_UI_CONTEXT = 'backend-ui';

export const getDefaultSingBoxStatusState = (): SingBoxStatusState => ({
  status: 'unknown',
  message: '',
  checkedAt: null,
  stdout: '',
  stderr: '',
  exitCode: null,
  command: ''
});

export const mapCommandResponseToStatusState = (
  response: CommandResponse
): SingBoxStatusState => ({
  status: response.success ? 'ok' : 'error',
  message: response.success
    ? 'Running'
    : response.stderr || `Exit code ${response.exit_code ?? 'unknown'}`,
  checkedAt: Date.now(),
  stdout: response.stdout,
  stderr: response.stderr,
  exitCode: response.exit_code,
  command: response.command
});
