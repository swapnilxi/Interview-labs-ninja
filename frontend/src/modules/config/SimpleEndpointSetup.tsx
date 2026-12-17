'use client';

import { useId, useState } from 'react';
import { userModelValue, type UserModel, type UserSettings } from '@/lib/services/settingsService';
import { newUserModelId, userModelsFor } from './catalog';
import { useConfig } from './ConfigContext';
import { FIELD, SecretInput } from './parts';
import { MAX_ADDED_MODELS, normalizeEndpointBaseUrl } from './simpleEndpoint';

const button = 'todo-btn min-h-[44px] px-4';
const label = 'mb-1.5 block text-sm font-medium text-foreground';

function EndpointForm({
  disabled,
  canCancel,
  initialBaseUrl,
  onCancel,
  onUse,
}: {
  disabled: boolean;
  canCancel: boolean;
  initialBaseUrl?: string;
  onCancel: () => void;
  onUse: (value: string, patch: Partial<UserSettings>) => void;
}) {
  const id = useId();
  const { settings } = useConfig();
  const [name, setName] = useState('');
  const [url, setUrl] = useState(initialBaseUrl ?? '');
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');

  function add() {
    if (disabled) return;
    const baseUrl = normalizeEndpointBaseUrl(url);
    if (!baseUrl) {
      setError(
        'Enter an HTTP or HTTPS base URL without credentials, query parameters, a fragment, or /chat/completions.'
      );
      return;
    }
    if (!model.trim()) {
      setError('Enter the model ID exactly as your provider lists it.');
      return;
    }
    if (
      userModelsFor('Custom', settings).some(
        (saved) =>
          normalizeEndpointBaseUrl(saved.baseUrl ?? '') === baseUrl && saved.model === model.trim()
      )
    ) {
      setError('This model is already saved for that endpoint. Choose it from the list.');
      return;
    }
    if (settings.customModels.length >= MAX_ADDED_MODELS) {
      setError(
        `You can keep up to ${MAX_ADDED_MODELS} added models. Remove one in Advanced model settings first.`
      );
      return;
    }
    const entry: UserModel = {
      id: newUserModelId(),
      provider: 'custom',
      baseUrl,
      model: model.trim(),
      ...(name.trim() ? { name: name.trim() } : {}),
    };
    onUse(userModelValue(entry), {
      customModels: [...settings.customModels, entry],
      ...(key.trim() ? { endpointKeys: { ...settings.endpointKeys, [entry.id]: key.trim() } } : {}),
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <fieldset disabled={disabled} className="min-w-0 space-y-3">
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Add an endpoint model
        </legend>
        <div>
          <label htmlFor={`${id}-url`} className={label}>
            Base URL
          </label>
          <input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={500}
            placeholder="https://api.example.com/v1"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError('');
            }}
            className={`${FIELD} w-full`}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Use the base URL, without /chat/completions.
          </p>
        </div>
        <div>
          <label htmlFor={`${id}-model`} className={label}>
            Model ID
          </label>
          <input
            id={`${id}-model`}
            type="text"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={200}
            value={model}
            placeholder="e.g. organization/model-name"
            onChange={(e) => {
              setModel(e.target.value);
              setError('');
            }}
            className={`${FIELD} w-full`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-name`} className={label}>
            Display name <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <input
            id={`${id}-name`}
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${FIELD} w-full`}
          />
        </div>
        <div>
          <label htmlFor={`${id}-key`} className={label}>
            API key <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <SecretInput id={`${id}-key`} value={key} onChange={setKey} />
          <p className="mt-1 text-xs text-muted-foreground">
            Saved only in this browser. Leave blank if your endpoint doesn’t require one.
          </p>
        </div>
        {error && (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${button} todo-btn-primary`}>
            Add and use model
          </button>
          {canCancel && (
            <button type="button" onClick={onCancel} className={`${button} todo-btn-quiet`}>
              Cancel
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}

/** Keep keys local and let people reconnect a synced endpoint from this browser. */
function SavedEndpointActions({
  value,
  endpointId,
  disabled,
  onUse,
  onAdd,
}: {
  value: string;
  endpointId?: string;
  disabled: boolean;
  onUse: (value: string, patch?: Partial<UserSettings>) => void;
  onAdd: () => void;
}) {
  const id = useId();
  const { settings } = useConfig();
  const savedKey = endpointId ? (settings.endpointKeys[endpointId] ?? '') : settings.customKey;
  const [draft, setDraft] = useState<string | null>(null);
  const key = draft ?? savedKey;
  const changed = key.trim() !== savedKey;
  const current = value === settings.textGenerationModel;

  function useEndpoint() {
    let patch: Partial<UserSettings> | undefined;
    if (changed) {
      if (endpointId) {
        const keys = { ...settings.endpointKeys };
        if (key.trim()) keys[endpointId] = key.trim();
        else delete keys[endpointId];
        patch = { endpointKeys: keys };
      } else {
        patch = { customKey: key.trim() };
      }
    }
    setDraft(null);
    onUse(value, patch);
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <div>
        <label htmlFor={id} className={label}>
          API key <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <SecretInput id={id} value={key} onChange={setDraft} />
        <p className="mt-1 text-xs text-muted-foreground">Saved only in this browser.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={useEndpoint}
          disabled={!value || (current && !changed)}
          className={`${button} todo-btn-primary`}
        >
          {current ? 'Save key' : 'Use this model'}
        </button>
        <button type="button" onClick={onAdd} className={`${button} todo-btn-secondary`}>
          Add endpoint model
        </button>
      </div>
    </fieldset>
  );
}

export default function SimpleEndpointSetup({
  onUse,
  disabled = false,
}: {
  onUse: (value: string, patch?: Partial<UserSettings>) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const { settings } = useConfig();
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const endpoints = userModelsFor('Custom', settings);
  const legacy = !!(settings.customBaseUrl.trim() && settings.customModel.trim());
  const models = [
    ...endpoints.map((endpoint) => ({
      value: userModelValue(endpoint),
      label: [
        endpoint.name || endpoint.model,
        endpoint.name ? endpoint.model : normalizeEndpointBaseUrl(endpoint.baseUrl ?? ''),
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    ...(legacy ? [{ value: 'custom', label: `${settings.customModel} · Earlier endpoint` }] : []),
  ];
  const value =
    [selected, settings.textGenerationModel].find((v) => models.some((m) => m.value === v)) ??
    models[0]?.value ??
    '';
  const selectedEndpoint = endpoints.find((entry) => userModelValue(entry) === value);
  const selectedBaseUrl = normalizeEndpointBaseUrl(
    selectedEndpoint?.baseUrl ?? (value === 'custom' ? settings.customBaseUrl : '')
  );
  const showForm = adding || !models.length;

  return (
    <div className="space-y-4">
      {!showForm && (
        <>
          <div>
            <label htmlFor={id} className={label}>
              Endpoint model
            </label>
            <select
              id={id}
              value={value}
              onChange={(event) => setSelected(event.target.value)}
              disabled={disabled}
              className={`${FIELD} w-full`}
            >
              {models.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.label}
                </option>
              ))}
            </select>
            {value === settings.textGenerationModel && (
              <p className="mt-1 text-xs text-muted-foreground">Currently in use.</p>
            )}
          </div>
          <SavedEndpointActions
            key={value}
            value={value}
            endpointId={selectedEndpoint?.id}
            disabled={disabled}
            onUse={onUse}
            onAdd={() => setAdding(true)}
          />
        </>
      )}
      {showForm && (
        <EndpointForm
          disabled={disabled}
          canCancel={models.length > 0}
          initialBaseUrl={selectedBaseUrl ?? undefined}
          onCancel={() => setAdding(false)}
          onUse={(next, patch) => {
            onUse(next, patch);
            setSelected(next);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
