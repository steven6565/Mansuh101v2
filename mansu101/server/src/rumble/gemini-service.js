import crypto from 'node:crypto';
import { config } from '../config.js';

const DRAFT_KIND = 'rumbleCommentDraft';

function now() { return new Date().toISOString(); }

function model() {
  return config.geminiModel || 'gemini-1.5-flash';
}

export function createGeminiService({ store, bus }) {
  async function callGemini(prompt) {
    if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY is not configured');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model())}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
      }),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gemini request failed (${response.status}): ${text.slice(0, 300)}`);
    }
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((part) => part.text).join('\n') || '';
    return text;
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
    configured: () => Boolean(config.geminiApiKey),
    model: () => model(),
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
