import crypto from 'node:crypto';
import { normalizeUrl } from '../config.js';

const KIND = 'rumbleVideo';

function now() { return new Date().toISOString(); }
function id() { return `video_${crypto.randomUUID()}`; }

function rumbleIdFromUrl(url) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/v\/([a-zA-Z0-9]+)/) || parsed.pathname.match(/\/([a-zA-Z0-9]{6,})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

async function fetchMetadata(url) {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mansuh101V2/2.0' } });
    if (!response.ok) return {};
    const html = await response.text();
    const titleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<title>([^<]+)<\/title>/i);
    const descMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const thumbMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    return {
      title: titleMatch ? titleMatch[1].trim() : null,
      description: descMatch ? descMatch[1].trim() : null,
      thumbnail: thumbMatch ? thumbMatch[1].trim() : null,
    };
  } catch {
    return {};
  }
}

export function createVideoService({ store, bus }) {
  return {
    async list() {
      return store.listEntities(KIND, { limit: 500 });
    },
    async get(videoId) {
      return store.getEntity(KIND, videoId);
    },
    async add(input) {
      const url = normalizeUrl(input.url);
      if (!url) throw new Error('Invalid video URL');
      const parsed = new URL(url);
      const isRumble = parsed.hostname.includes('rumble.com');
      const isLocalTest = ['localhost', '127.0.0.1'].includes(parsed.hostname);
      if (!isRumble && !isLocalTest) {
        throw new Error('URL must be a Rumble video URL or local test media URL');
      }
      const metadata = await fetchMetadata(url);
      const doc = {
        id: id(),
        url,
        rumbleId: rumbleIdFromUrl(url),
        title: input.title || metadata.title || 'Untitled Rumble video',
        description: input.description || metadata.description || '',
        thumbnail: metadata.thumbnail || null,
        durationSeconds: Number(input.durationSeconds) || null,
        createdAt: now(),
        updatedAt: now(),
      };
      await store.putEntity(KIND, doc);
      bus.log(`VIDEO ADDED — ${doc.title}`, { type: 'video' });
      return doc;
    },
    async update(videoId, input) {
      const doc = await store.getEntity(KIND, videoId);
      if (!doc) throw new Error('Video not found');
      if (input.title !== undefined) doc.title = String(input.title);
      if (input.description !== undefined) doc.description = String(input.description);
      if (input.url !== undefined) {
        const url = normalizeUrl(input.url);
        if (!url) throw new Error('Invalid video URL');
        doc.url = url;
      }
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      return doc;
    },
    async remove(videoId) {
      const doc = await store.getEntity(KIND, videoId);
      if (!doc) return false;
      await store.deleteEntity(KIND, videoId);
      return true;
    },
    async validate(url) {
      const normalized = normalizeUrl(url);
      if (!normalized) return { valid: false, reason: 'Invalid URL' };
      const parsed = new URL(normalized);
      const isRumble = parsed.hostname.includes('rumble.com');
      const isLocalTest = ['localhost', '127.0.0.1'].includes(parsed.hostname);
      if (!isRumble && !isLocalTest) return { valid: false, reason: 'Not a Rumble or local test URL' };
      return { valid: true, url: normalized };
    },
  };
}
