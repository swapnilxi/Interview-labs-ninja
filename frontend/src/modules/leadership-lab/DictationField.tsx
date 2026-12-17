'use client';

import { useId, useRef } from 'react';
import VoiceMicButton from '@/components/voice/VoiceMicButton';
import { useVoiceInput } from '@/components/voice/useVoiceInput';

interface Props {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  rows?: number;
  maxLength: number;
  required?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  disabled?: boolean;
}

export default function DictationField({ label, rows, onValueChange, ...field }: Props) {
  const id = useId();
  const latest = useRef({ ...field, onValueChange });
  latest.current = { ...field, onValueChange };

  const voice = useVoiceInput((transcript) => {
    const current = latest.current;
    const text = transcript.trim();
    if (!text || current.disabled || current.readOnly) return;
    const separator = current.value && !/\s$/.test(current.value) ? ' ' : '';
    const remaining = current.maxLength - current.value.length - separator.length;
    if (remaining <= 0) return;
    current.value += separator + text.slice(0, remaining);
    current.onValueChange(current.value);
  });

  const shared = {
    ...field,
    id,
    'data-no-mic': true,
    className: 'll-input',
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      latest.current.value = event.target.value;
      onValueChange(event.target.value);
    },
  };

  return (
    <div className="ll-dictation">
      <label htmlFor={id} className="ll-dictation-label">
        {label}
      </label>
      <div className="ll-dictation-row">
        {rows === undefined ? (
          <input type="text" {...shared} />
        ) : (
          <textarea rows={rows} {...shared} />
        )}
        {!field.readOnly && !field.disabled && (
          <VoiceMicButton
            state={voice.state}
            onClick={voice.toggle}
            className="ll-mic"
            fieldLabel={label}
          />
        )}
      </div>
      {voice.error && (
        <p className="ll-muted" role="status">
          {voice.error}
        </p>
      )}
    </div>
  );
}
