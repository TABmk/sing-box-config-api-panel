type DiffLine = {
  type: 'context' | 'add' | 'remove';
  value: string;
};

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

export const formatJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export const parseJson = (raw: string) => JSON.parse(raw) as unknown;

export const getJsonHighlightHtml = (raw: string) => {
  const escaped = escapeHtml(raw);
  const tokenPattern =
    /("(?:\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+\-]?\d+)?|[{}\[\],:])/g;

  return escaped.replace(tokenPattern, (match, _group, isKey) => {
    let className = 'text-slate-700';

    if (match[0] === '"') {
      className = isKey ? 'text-sky-700' : 'text-emerald-700';
    } else if (/true|false/.test(match)) {
      className = 'text-violet-700';
    } else if (/null/.test(match)) {
      className = 'text-rose-700';
    } else if (/^-?\d/.test(match)) {
      className = 'text-amber-700';
    } else {
      className = 'text-slate-400';
    }

    return `<span class="${className}">${match}</span>`;
  });
};

const buildLcsMatrix = (left: string[], right: string[]) => {
  const matrix = Array.from({ length: left.length + 1 }, () =>
    Array<number>(right.length + 1).fill(0)
  );

  for (let leftIndex = left.length - 1; leftIndex >= 0; leftIndex -= 1) {
    for (let rightIndex = right.length - 1; rightIndex >= 0; rightIndex -= 1) {
      matrix[leftIndex][rightIndex] =
        left[leftIndex] === right[rightIndex]
          ? matrix[leftIndex + 1][rightIndex + 1] + 1
          : Math.max(matrix[leftIndex + 1][rightIndex], matrix[leftIndex][rightIndex + 1]);
    }
  }

  return matrix;
};

export const createDiffLines = (beforeRaw: string, afterRaw: string): DiffLine[] => {
  const before = beforeRaw.split('\n');
  const after = afterRaw.split('\n');
  const matrix = buildLcsMatrix(before, after);
  const diffLines: DiffLine[] = [];

  let beforeIndex = 0;
  let afterIndex = 0;

  while (beforeIndex < before.length && afterIndex < after.length) {
    if (before[beforeIndex] === after[afterIndex]) {
      diffLines.push({ type: 'context', value: before[beforeIndex] });
      beforeIndex += 1;
      afterIndex += 1;
      continue;
    }

    if (matrix[beforeIndex + 1][afterIndex] >= matrix[beforeIndex][afterIndex + 1]) {
      diffLines.push({ type: 'remove', value: before[beforeIndex] });
      beforeIndex += 1;
    } else {
      diffLines.push({ type: 'add', value: after[afterIndex] });
      afterIndex += 1;
    }
  }

  while (beforeIndex < before.length) {
    diffLines.push({ type: 'remove', value: before[beforeIndex] });
    beforeIndex += 1;
  }

  while (afterIndex < after.length) {
    diffLines.push({ type: 'add', value: after[afterIndex] });
    afterIndex += 1;
  }

  return diffLines;
};

export const formatBytes = (value: number) => {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
