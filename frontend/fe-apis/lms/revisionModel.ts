/** Label the requested model, not inactive controls sent along by Config. Providers may fall back. */
export function requestedRevisionModel(fields: {
  model?: unknown;
  customModel?: unknown;
  ollamaModel?: unknown;
}): string {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const chosen = text(fields.model);
  let label = chosen;
  if (chosen === 'custom') label = text(fields.customModel) || chosen;
  else if (chosen === 'ollama') label = text(fields.ollamaModel) || chosen;
  else if (chosen.startsWith('ollama::')) label = chosen.slice('ollama::'.length).trim() || 'ollama';
  return (label || 'Configured default').slice(0, 160);
}
