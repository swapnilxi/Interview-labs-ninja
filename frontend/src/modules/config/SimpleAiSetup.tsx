'use client';

import { useId, useState } from 'react';
import { userModelValue, type UserSettings } from '@/lib/services/settingsService';
import { useConfig } from './ConfigContext';
import {
  describeChoice,
  describeEnvDefault,
  KEY_FIELD_BY_PROVIDER,
  MODEL_ID_EXAMPLES,
  newUserModelId,
  PROVIDER_BY_KEY,
  PROVIDERS,
  tabOf,
  userModelsFor,
  type ProviderTab,
} from './catalog';
import { FIELD, KeyInput, SectionHeader, SettingField } from './parts';
import { customModelCandidate } from './simpleAiModel';
import SimpleEndpointSetup from './SimpleEndpointSetup';

const MANUAL = '__manual__';
const labelClass = 'mb-1.5 block text-sm font-semibold text-foreground';

export default function SimpleAiSetup({
  loading,
  keyShortcut = false,
}: {
  loading: boolean;
  keyShortcut?: boolean;
}) {
  const { settings, edit, aiDefault, ollama, sameModel } = useConfig();
  const [providerDraft, setProviderDraft] = useState<ProviderTab | null>(null);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const id = useId();
  const current = settings.textGenerationModel;
  const currentProvider = tabOf(current, settings);
  const fromServer = describeEnvDefault(aiDefault, settings.ollamaModel);
  const provider =
    providerDraft ??
    (keyShortcut && currentProvider === 'Default'
      ? (fromServer?.providerKey ?? 'Google')
      : currentProvider === 'Default'
        ? (fromServer?.providerKey ?? 'Google')
        : currentProvider);
  const selected = provider === 'Default' ? null : PROVIDER_BY_KEY[provider];
  const keyField = provider === 'Default' ? undefined : KEY_FIELD_BY_PROVIDER[provider];

  const choices =
    provider === 'Default' || provider === 'Custom'
      ? []
      : (provider === 'Ollama'
          ? [
              ...new Set(
                [
                  settings.ollamaModel,
                  ...ollama.models,
                  ...userModelsFor(provider, settings).map((m) => m.model),
                ].filter(Boolean)
              ),
            ].map((model) => ({ value: model, label: model }))
          : [
              ...[...PROVIDER_BY_KEY[provider].models]
                .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended))
                .map((model) => ({
                  value: model.id,
                  label: model.recommended ? `${model.name} · Recommended` : model.name,
                })),
              ...userModelsFor(provider, settings).map((model) => ({
                value: userModelValue(model),
                label: model.name || model.model,
              })),
            ]
        ).filter(
          (item, i, list) =>
            item.value !== MANUAL && list.findIndex((x) => x.value === item.value) === i
        );
  const currentOption =
    provider === 'Ollama' && currentProvider === 'Ollama' ? settings.ollamaModel : current;
  const picked =
    modelDraft ??
    (choices.some((option) => option.value === currentOption)
      ? currentOption
      : (choices[0]?.value ?? MANUAL));

  function useModel(value: string, patch: Partial<UserSettings> = {}) {
    edit({
      ...patch,
      textGenerationModel: value,
      ...(sameModel ? { answerModel: value } : {}),
    });
    setAnnouncement('Model selected. Settings save automatically.');
    setError('');
  }

  function applyModel() {
    if (provider === 'Default' || provider === 'Custom') return;
    if (picked !== MANUAL) {
      useModel(
        provider === 'Ollama' ? 'ollama' : picked,
        provider === 'Ollama' ? { ollamaModel: picked } : {}
      );
      return;
    }
    const candidate = customModelCandidate(provider, manual, settings, newUserModelId());
    if ('error' in candidate) {
      setError(candidate.error);
      return;
    }
    useModel(candidate.value, {
      ...(candidate.entry ? { customModels: [...settings.customModels, candidate.entry] } : {}),
      ...(candidate.ollamaModel ? { ollamaModel: candidate.ollamaModel } : {}),
    });
    setModelDraft(candidate.ollamaModel ?? candidate.value);
    setManual('');
  }

  const currentChoice = describeChoice(current, settings, aiDefault);

  return (
    <section aria-label="AI setup" className="space-y-4">
      <SectionHeader
        title={keyShortcut ? 'API keys' : 'AI setup'}
        sub="Choose a provider, add its API key, then pick the model you want Labs Ninja to use."
      />
      <div className="rounded-xl border bg-card p-4 sm:p-5">
        <p className="text-xs font-semibold text-muted-foreground">Current model</p>
        <p className="mt-1 break-words text-base font-semibold text-foreground">
          {loading ? 'Loading settings…' : currentChoice.name}
        </p>
      </div>
      <div className="space-y-5 rounded-xl border bg-card p-4 sm:p-5">
        <div>
          <label htmlFor={`${id}-provider`} className={labelClass}>
            1. Provider
          </label>
          <select
            id={`${id}-provider`}
            className={`${FIELD} min-h-[44px] w-full`}
            value={provider}
            disabled={loading}
            onChange={(event) => {
              setProviderDraft(event.target.value as ProviderTab);
              setModelDraft(null);
              setManual('');
              setError('');
              setAnnouncement('');
            }}
          >
            <option value="Default">Use server default</option>
            {PROVIDERS.filter((item) => item.key !== 'Custom').map((item) => (
              <option value={item.key} key={item.key}>
                {item.name}
              </option>
            ))}
            <option value="Custom">OpenAI-compatible endpoint</option>
          </select>
        </div>
        {provider === 'Default' ? (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              {fromServer
                ? `The server currently selects ${fromServer.label}.`
                : 'Use the model configured for this Labs Ninja server.'}{' '}
              To use your own key, choose its provider above.
            </p>
            {current && (
              <button
                type="button"
                onClick={() => useModel('')}
                disabled={loading}
                className="todo-btn todo-btn-primary min-h-[44px]"
              >
                Use server default
              </button>
            )}
          </div>
        ) : provider === 'Custom' ? (
          <SimpleEndpointSetup onUse={useModel} disabled={loading} />
        ) : (
          <>
            <div className="border-t pt-4">
              <p className="mb-2 text-sm font-semibold text-foreground">2. API key</p>
              {keyField ? (
                <KeyInput key={keyField.key} field={keyField} id={`setup-${keyField.key}`} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {provider === 'Ollama'
                    ? 'No API key needed. Use an Ollama server the app can reach.'
                    : 'Vertex uses credentials configured on a compatible server.'}
                </p>
              )}
              {provider === 'Ollama' && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium">
                    Ollama server settings
                  </summary>
                  <div className="mt-2 space-y-2">
                    <SettingField id={`${id}-ollama`} label="Server URL" field="ollamaUrl" />
                    <button
                      type="button"
                      onClick={ollama.refresh}
                      className="todo-btn todo-btn-secondary min-h-[44px]"
                    >
                      Refresh available models
                    </button>
                  </div>
                </details>
              )}
            </div>
            <form
              className="space-y-3 border-t pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                applyModel();
              }}
            >
              <div>
                <label className={labelClass} htmlFor={`${id}-model`}>
                  3. Model
                </label>
                <select
                  className={`${FIELD} min-h-[44px] w-full`}
                  id={`${id}-model`}
                  value={picked}
                  disabled={loading}
                  onChange={(event) => {
                    setModelDraft(event.target.value);
                    setError('');
                    setAnnouncement('');
                  }}
                >
                  {choices.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                  <option value={MANUAL}>Enter a custom model ID</option>
                </select>
              </div>
              {picked === MANUAL && (
                <div>
                  <label className={labelClass} htmlFor={`${id}-custom`}>
                    Custom model ID
                  </label>
                  <input
                    id={`${id}-custom`}
                    className={`${FIELD} min-h-[44px] w-full`}
                    value={manual}
                    maxLength={200}
                    placeholder={MODEL_ID_EXAMPLES[provider]}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(event) => {
                      setManual(event.target.value);
                      setError('');
                    }}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Copy the exact ID from {selected?.name}.
                  </p>
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-error">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="todo-btn todo-btn-primary min-h-[44px]"
              >
                {picked === MANUAL ? 'Add and use model' : 'Use this model'}
              </button>
            </form>
          </>
        )}
        <p role="status" className="text-xs text-muted-foreground">
          {announcement || 'Keys are saved in this browser and don’t sync to other devices.'}
        </p>
      </div>
    </section>
  );
}
