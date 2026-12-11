import { NextResponse } from 'next/server';
import { userIdOrAuthError } from 'fe-apis/todo/_shared';
import { withNeonRead } from '@/lib/server/neonSync';

/**
 * GET /api/config/env-prefill
 *
 * Reads NEXT_PUBLIC_* and well-known provider env vars from the server
 * (process.env) and returns only the keys that are actually set, so
 * the Config UI can pre-fill the matching fields.
 *
 * Security: only whitelisted env var names are exposed — this route
 * never dumps the full process.env. Login required (the app is login-only), but
 * any approved account gets the raw values of the keys that are set.
 */

/** Map of env var → the UserSettings key it maps to in the frontend. */
const ENV_MAP = [
  // ── AI provider keys ─────────────────────────────────────────────
  { env: 'GEMINI_API_KEY',      setting: 'geminiKey',     label: 'Google Gemini API Key'    },
  { env: 'OPENAI_API_KEY',      setting: 'openaiKey',     label: 'OpenAI API Key'           },
  { env: 'ANTHROPIC_API_KEY',   setting: 'anthropicKey',  label: 'Anthropic API Key'        },
  { env: 'DEEPSEEK_API_KEY',    setting: 'deepseekKey',   label: 'DeepSeek API Key'         },
  { env: 'GROQ_API_KEY',        setting: 'groqKey',       label: 'Groq API Key'             },
  { env: 'OPENROUTER_API_KEY',  setting: 'openrouterKey', label: 'OpenRouter API Key'       },
  { env: 'OPENROUTER_URL',      setting: 'openrouterUrl', label: 'OpenRouter URL'           },
  { env: 'OPENROUTER_BASE_URL', setting: 'openrouterUrl', label: 'OpenRouter Base URL'      },
  { env: 'CUSTOM_AI_API_KEY',   setting: 'customKey',     label: 'Custom Endpoint API Key'  },
  { env: 'CUSTOM_AI_BASE_URL',  setting: 'customBaseUrl', label: 'Custom Endpoint Base URL' },
  { env: 'CUSTOM_AI_MODEL',     setting: 'customModel',   label: 'Custom Endpoint Model'    },
  // ── YouTube ──────────────────────────────────────────────────────
  { env: 'YOUTUBE_API_KEY',     setting: 'youtubeApiKey', label: 'YouTube Data API Key'     },
  // ── Model / URL config ────────────────────────────────────────────
  { env: 'OLLAMA_URL',          setting: 'ollamaUrl',     label: 'Ollama Server URL'        },
  { env: 'OLLAMA_MODEL',        setting: 'ollamaModel',   label: 'Ollama Model'             },
  { env: 'TEXT_GENERATION_MODEL', setting: 'textGenerationModel', label: 'Text Generation Model' },
  { env: 'ANSWER_MODEL',        setting: 'answerModel',   label: 'Answer Evaluation Model'  },
  // 'aiDefault' is not a real setting key: the Config UI maps it to "Use .env default" ('' models).
  { env: 'AI_PROVIDER',         setting: 'aiDefault',     label: 'Default AI Provider'      },
  { env: 'AI_MODEL',            setting: 'aiDefault',     label: 'Default AI Model'         },
] as const;

export const dynamic = 'force-dynamic'; // never cache — env can change at deploy time

export const GET = withNeonRead(async (req: Request) => {
  const auth = userIdOrAuthError(req);
  if (auth instanceof Response) return auth;

  const found: { setting: string; label: string; env: string; masked: string }[] = [];
  const missing: { setting: string; label: string; env: string }[] = [];

  for (const entry of ENV_MAP) {
    const val = process.env[entry.env];
    if (val && val.trim()) {
      found.push({
        setting: entry.setting,
        label: entry.label,
        env: entry.env,
        // Mask the actual value — the caller uses it to pre-fill, but we send it as-is.
        // Client side handles display masking; here we send the real value so
        // it can be written into settings state. Treat this route as
        // server-internal (only hit from the same origin config page).
        masked: val,
      });
    } else {
      missing.push({ setting: entry.setting, label: entry.label, env: entry.env });
    }
  }

  return NextResponse.json({ found, missing });
});
