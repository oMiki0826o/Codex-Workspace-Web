const key = 'codex-last-model';

export function restoreModel(models: readonly {id: string}[]) {
  try {
    const saved = localStorage.getItem(key);
    return models.find(model => model.id === saved)?.id ?? '';
  } catch {
    return '';
  }
}

export function rememberModel(id: string) {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    // The picker still works in memory when browser storage is blocked.
  }
}

const effortPrefix = 'codex-effort:';

export function restoreEffort(model?: {id: string; reasoningEfforts: string[]}) {
  if (!model) return '';
  try {
    const saved = localStorage.getItem(effortPrefix + model.id);
    return saved && model.reasoningEfforts?.includes(saved) ? saved : '';
  } catch {
    return '';
  }
}

export function rememberEffort(modelId: string, effort: string) {
  if (!modelId) return;
  try {
    if (effort) localStorage.setItem(effortPrefix + modelId, effort);
    else localStorage.removeItem(effortPrefix + modelId);
  } catch {
    // Continue using the current in-memory selection.
  }
}
