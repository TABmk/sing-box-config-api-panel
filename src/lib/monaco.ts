import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';

let monacoPromise: Promise<typeof import('monaco-editor')> | null = null;
let themeConfigured = false;

type JsonLanguageDefaults = {
  setDiagnosticsOptions: (options: {
    validate: boolean;
    allowComments: boolean;
    trailingCommas: 'error' | 'warning' | 'ignore';
  }) => void;
};

const configureEnvironment = () => {
  if (typeof self === 'undefined') {
    return;
  }

  const globalSelf = self as typeof self & {
    MonacoEnvironment?: {
      getWorker: (_workerId: string, label: string) => Worker;
    };
  };

  globalSelf.MonacoEnvironment = {
    getWorker: (_workerId: string, label: string) => {
      if (label === 'json') {
        return new JsonWorker();
      }

      return new EditorWorker();
    }
  };
};

export const ensureMonaco = async () => {
  if (!monacoPromise) {
    configureEnvironment();
    monacoPromise = import('monaco-editor');
  }

  const monaco = await monacoPromise;

  if (!themeConfigured) {
    monaco.editor.defineTheme('panel-light', {
      base: 'vs',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#f8fafc',
        'editor.lineHighlightBackground': '#eef2ff55',
        'editorLineNumber.foreground': '#94a3b8',
        'editorLineNumber.activeForeground': '#334155',
        'editorIndentGuide.background1': '#e2e8f0',
        'editorIndentGuide.activeBackground1': '#cbd5e1'
      }
    });

    const jsonDefaults = (
      monaco.languages as unknown as {
        json: { jsonDefaults: JsonLanguageDefaults };
      }
    ).json.jsonDefaults;

    jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: false,
      trailingCommas: 'error'
    });

    themeConfigured = true;
  }

  return monaco;
};
