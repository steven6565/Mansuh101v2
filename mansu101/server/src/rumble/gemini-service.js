import crypto from 'node:crypto';
import { config } from '../config.js';
import { ValidationError } from '../lib/http.js';
import { vault } from '../lib/vault.js';

const DRAFT_KIND = 'rumbleCommentDraft';
const CONFIG_KIND = 'rumbleGeminiConfig';
const CONFIG_ID = 'default';

const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

function now() { return new Date().toISOString(); }

function defaultModel() {
  return config.geminiModel || 'gemini-1.5-flash';
}

function maskKey(key) {
  if (!key) return null;
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

function friendlyError(error) {
  const message = error?.message || String(error);
  if (/API key not valid|invalid api key/i.test(message)) return 'Invalid API key.';
  if (/401/.test(message)) return 'Authentication failed. Check the API key.';
  if (/403/.test(message)) return 'Access forbidden. The key may be restricted or revoked.';
  if (/429|quota/i.test(message)) return 'Quota exceeded or rate limited. Try again later.';
  if (/400/.test(message)) return 'Bad request. The selected model may be unsupported.';
  if (/500/.test(message)) return 'Gemini service error. Try again later.';
  if (/timeout|aborted/i.test(message)) return 'Network timeout while contacting Gemini.';
  return message;
}

async function fetchWithRetry(url, options, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.status === 429 || response.status >= 500) {
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          continue;
        }
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastError || new Error('Gemini request failed');
}

export function createGeminiService({ store, bus }) {
  async function loadConfig() {
    return store.getEntity(CONFIG_KIND, CONFIG_ID);
  }

  async function resolveCredentials(override = {}) {
    const saved = await loadConfig();
    const apiKey = override.apiKey || (saved?.apiKeyEncrypted ? vault.decrypt(saved.apiKeyEncrypted) : null) || config.geminiApiKey || null;
    const model = override.model || saved?.model || defaultModel();
    return { apiKey, model, saved };
  }

  async function callGemini(prompt, override = {}) {
    const { apiKey, model } = await resolveCredentials(override);
    if (!apiKey) throw new ValidationError('Missing API key. Configure Gemini first.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchWithRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
      }),
    });
    if (!response.ok) {
      const text = await response.text();
      const error = new Error(`Gemini request failed (${response.status}): ${text.slice(0, 300)}`);
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    return data?.candidates?.[0]?.content?.parts?.map((part) => part.text).join('\n') || '';
  }

  function parseJson(text) {
    try {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]);
    } catch {
      /* fall through */
    }
    return null;
  }

  return {
    configured: async () => {
      const { apiKey } = await resolveCredentials();
      return Boolean(apiKey);
    },
    model: async () => {
      const { model } = await resolveCredentials();
      return model;
    },
    async getConfig() {
      const saved = await loadConfig();
      const apiKey = saved?.apiKeyEncrypted ? vault.decrypt(saved.apiKeyEncrypted) : config.geminiApiKey;
      return {
        configured: Boolean(apiKey),
        maskedKey: maskKey(apiKey),
        model: saved?.model || (config.geminiModel || defaultModel()),
        lastConnectedAt: saved?.lastConnectedAt || null,
        lastError: saved?.lastError || null,
        source: saved?.apiKeyEncrypted ? 'stored' : (config.geminiApiKey ? 'env' : 'none'),
      };
    },
    async saveConfig(input = {}) {
      const saved = await loadConfig() || { id: CONFIG_ID, createdAt: now() };
      if (input.apiKey) saved.apiKeyEncrypted = vault.encrypt(String(input.apiKey));
      if (input.model) saved.model = String(input.model);
      saved.updatedAt = now();
      await store.putEntity(CONFIG_KIND, saved);
      bus.log('GEMINI CONFIG SAVED', { type: 'ai' });
      return this.getConfig();
    },
    async removeConfig() {
      const saved = await loadConfig();
      if (saved) {
        saved.apiKeyEncrypted = null;
        saved.lastError = null;
        saved.updatedAt = now();
        await store.putEntity(CONFIG_KIND, saved);
      }
      bus.log('GEMINI CONFIG REMOVED', { type: 'ai' });
      return this.getConfig();
    },
    async testConnection(input = {}) {
      const { apiKey, model } = await resolveCredentials(input);
      if (!apiKey) {
        const saved = await loadConfig() || { id: CONFIG_ID, createdAt: now() };
        saved.lastError = 'Missing API key.';
        saved.updatedAt = now();
        await store.putEntity(CONFIG_KIND, saved);
        return { ok: false, message: 'Missing API key.', model };
      }
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const response = await fetchWithRetry(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply with OK.' }] }], generationConfig: { maxOutputTokens: 8 } }),
        });
        if (!response.ok) {
          const text = await response.text();
          throw new Error(`Gemini request failed (${response.status}): ${text.slice(0, 300)}`);
        }
        const saved = await loadConfig() || { id: CONFIG_ID, createdAt: now() };
        saved.lastConnectedAt = now();
        saved.lastError = null;
        if (input.model) saved.model = input.model;
        if (input.apiKey) saved.apiKeyEncrypted = vault.encrypt(String(input.apiKey));
        saved.updatedAt = now();
        await store.putEntity(CONFIG_KIND, saved);
        bus.log('GEMINI CONNECTION TEST SUCCEEDED', { type: 'ai', level: 'success' });
        return { ok: true, message: 'Connection successful.', model };
      } catch (error) {
        const saved = await loadConfig() || { id: CONFIG_ID, createdAt: now() };
        saved.lastError = friendlyError(error);
        saved.updatedAt = now();
        await store.putEntity(CONFIG_KIND, saved);
        bus.log(`GEMINI CONNECTION TEST FAILED — ${saved.lastError}`, { type: 'ai', level: 'warn' });
        return { ok: false, message: friendlyError(error), model };
      }
    },
    async listModels() {
      const { apiKey } = await resolveCredentials();
      if (!apiKey) return FALLBACK_MODELS;
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
        if (!response.ok) return FALLBACK_MODELS;
        const data = await response.json();
        const remote = (data.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m) => m.name?.replace('models/', ''))
          .filter(Boolean);
        return remote.length ? remote : FALLBACK_MODELS;
      } catch {
        return FALLBACK_MODELS;
      }
    },
    async generateMetadata({ title, description, topic } = {}) {
      const seed = String(topic || title || description || '').trim();
      if (!seed) throw new ValidationError('Provide a topic, title or description first.');
      const prompt = [
        'You help a human operator prepare metadata for their own authorized video.',
        'Return strict JSON only, with keys: title, description, hashtags.',
        'title: one clear, accurate headline under 90 characters.',
        'description: 2-4 factual sentences that do not invent details.',
        'hashtags: an array of 5-10 relevant hashtags, each starting with #.',
        'Do not claim views, engagement, or facts that are not in the input.',
        `Seed: ${seed}`,
        title ? `Existing title: ${title}` : '',
        description ? `Existing description: ${description}` : '',
      ].filter(Boolean).join('\n');
      const text = await callGemini(prompt);
      const parsed = parseJson(text);
      const hashtags = Array.isArray(parsed?.hashtags)
        ? parsed.hashtags.map((tag) => String(tag).trim()).filter(Boolean).map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).slice(0, 12)
        : [];
      return {
        title: String(parsed?.title || '').trim().slice(0, 120) || null,
        description: String(parsed?.description || '').trim() || null,
        hashtags,
        raw: parsed ? null : text,
      };
    },
    async analyzeVideo({ video, title, description }) {
      const resolvedTitle = title || video?.title || 'Untitled video';
      const resolvedDescription = description || video?.description || '';
      const prompt = [
        'You are assisting a human operator with authorized content review.',
        'Analyze the following video metadata and return strict JSON with keys:',
        'summary, topics (array), discussionQuestions (array), commentSuggestions (array of strings), improvements (array), repetitiveWarnings (array).',
        'Comments must be thoughtful and relevant, not spammy. Do not invent video details beyond the provided metadata.',
        `Title: ${resolvedTitle}`,
        `Description: ${resolvedDescription}`,
      ].join('\n');
      const text = await callGemini(prompt);
      const parsed = parseJson(text) || {
        summary: text,
        topics: [],
        discussionQuestions: [],
        commentSuggestions: [],
        improvements: [],
        repetitiveWarnings: [],
      };
      const draft = {
        id: `draft_${crypto.randomUUID()}`,
        videoId: video?.id || null,
        title: resolvedTitle,
        analysis: parsed,
        approvedComment: null,
        status: 'draft',
        createdAt: now(),
        updatedAt: now(),
      };
      await store.putEntity(DRAFT_KIND, draft);
      bus.log(`GEMINI DRAFT CREATED — ${resolvedTitle}`, { type: 'ai' });
      return draft;
    },
    async listDrafts() {
      return store.listEntities(DRAFT_KIND, { limit: 200 });
    },
    async getDraft(draftId) {
      return store.getEntity(DRAFT_KIND, draftId);
    },
    async approveDraft(draftId, comment) {
      const draft = await store.getEntity(DRAFT_KIND, draftId);
      if (!draft) throw new Error('Draft not found');
      draft.approvedComment = String(comment || '').trim();
      draft.status = 'approved';
      draft.updatedAt = now();
      await store.putEntity(DRAFT_KIND, draft);
      bus.log('GEMINI COMMENT APPROVED FOR MANUAL PUBLISHING', { type: 'ai' });
      return draft;
    },
    async improveComment(comment) {
      const prompt = `Improve the following comment for clarity and natural tone. Return only the improved comment text.\n\n${comment}`;
      return callGemini(prompt);
    },
  };
}
