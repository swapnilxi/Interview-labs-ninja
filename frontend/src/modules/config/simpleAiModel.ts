import type { UserModel, UserSettings } from '@/lib/services/settingsService';
import { userModelValue } from '@/lib/services/settingsService';

import { alreadyListed, PROVIDER_BY_KEY, SLUG_OF, type ProviderKey } from './catalog';

export const MAX_CUSTOM_MODELS = 100;

type Candidate = { error: string } | { value: string; ollamaModel?: string; entry?: UserModel };

export function customModelCandidate(
  provider: Exclude<ProviderKey, 'Custom'>,
  typed: string,
  existing: UserSettings,
  id: string
): Candidate {
  const model = typed.trim();
  if (!model || model.length > 200 || /\s/.test(model))
    return { error: 'Enter the exact model ID without spaces (up to 200 characters).' };

  const preset = PROVIDER_BY_KEY[provider].models.find(
    (item) =>
      item.id.toLowerCase() === model.toLowerCase() ||
      (provider === 'Vertex' &&
        item.id.replace(/^vertex_gemini_/, '').toLowerCase() === model.toLowerCase())
  );
  // The Ollama preset is a routing placeholder, not a real model ID.
  if (preset && provider !== 'Ollama') return { value: preset.id };
  const saved = existing.customModels.find(
    (item) =>
      item.provider === SLUG_OF[provider] && item.model.toLowerCase() === model.toLowerCase()
  );
  if (saved)
    return {
      value: userModelValue(saved),
      ...(provider === 'Ollama' ? { ollamaModel: saved.model } : {}),
    };
  if (provider === 'Vertex' && model.startsWith('vertex_gemini_'))
    return { error: 'Enter the Vertex model ID without the vertex_gemini_ prefix.' };
  if (provider === 'Ollama' && alreadyListed(provider, model, existing))
    return { error: 'Enter a pulled Ollama model name, such as llama3.2.' };
  if (existing.customModels.length >= MAX_CUSTOM_MODELS)
    return { error: `You can save up to ${MAX_CUSTOM_MODELS} custom models.` };
  const entry: UserModel = { id, provider: SLUG_OF[provider], model };
  return {
    value: userModelValue(entry),
    entry,
    ...(provider === 'Ollama' ? { ollamaModel: model } : {}),
  };
}
