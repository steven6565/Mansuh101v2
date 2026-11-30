import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeUrl } from '../config.js';
import { dirs } from '../config.js';
import { ValidationError } from '../lib/http.js';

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

function isAllowedVideoHost(hostname) {
  return hostname.includes('rumble.com') || ['localhost', '127.0.0.1', '::1'].includes(hostname);
}

function isLocalTestMedia(url) {
  try {
    const parsed = new URL(url);
    return ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
      && parsed.pathname.startsWith('/api/rumble/test-media/');
  } catch {
    return false;
  }
}

/**
 * Read the duration from a local MP4 without ffprobe. This is only used for
 * the bundled test media URL so the library can show a duration before a
 * browser session runs.
 */
function probeMp4Duration(url) {
  try {
    const parsed = new URL(url);
    const file = path.basename(decodeURIComponent(parsed.pathname));
    if (!file || !file.toLowerCase().endsWith('.mp4')) return null;
    const filePath = path.join(dirs.data, 'test-media', file);
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(Math.min(stat.size, 256 * 1024));
      fs.readSync(fd, header, 0, header.length, 0);
      const index = header.indexOf('mvhd');
      if (index < 0) return null;
      // 'mvhd' is followed by a version byte, three flags, then creation and
      // modification time. v0 uses 32-bit times, v1 uses 64-bit times.
      const version = header[index + 4];
      const offset = index + 4 + 4 + (version === 1 ? 16 : 8);
      const timescale = header.readUInt32BE(offset);
      const duration = version === 1
        ? Number(header.readBigUInt64BE(offset + 4))
        : header.readUInt32BE(offset + 4);
      if (!timescale || !duration) return null;
      return duration / timescale;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

async function fetchMetadata(url) {
  if (isLocalTestMedia(url)) {
    return { title: null, description: null, thumbnail: null, durationSeconds: probeMp4Duration(url) };
  }
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mansuh101V2/2.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return {};
    const html = await response.text();
    const titleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<title>([^<]+)<\/title>/i);
    const descMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const thumbMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    const durationMeta = html.match(/<meta[^>]+(?:property|name)=["'](?:video:duration|duration)["'][^>]+content=["'](\d+(?:\.\d+)?)["']/i);
    const durationJson = html.match(/["'](?:duration|lengthSeconds|videoDuration)["']\s*:\s*"?([0-9]+(?:\.[0-9]+)?)/i);
    return {
      title: titleMatch ? titleMatch[1].trim() : null,
      description: descMatch ? descMatch[1].trim() : null,
      thumbnail: thumbMatch ? thumbMatch[1].trim() : null,
      durationSeconds: Number(durationMeta?.[1] || durationJson?.[1]) || null,
    };
  } catch {
    return {};
  }
}

function normalizeDuration(value) {
  const duration = Number(value);
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

function normalizeThumbnail(value) {
  if (!value) return null;
  try {
    const parsed = new URL(String(value));
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function createVideoService({ store, bus }) {
  return {
    async list() {
      const docs = await store.listEntities(KIND, { limit: 500 });
      return docs.map((doc) => ({ ...doc, durationSeconds: normalizeDuration(doc.durationSeconds) }));
    },
    async get(videoId) {
      return store.getEntity(KIND, videoId);
    },
    async add(input = {}) {
      const url = normalizeUrl(input.url);
      if (!url) throw new ValidationError('Invalid video URL');
      const parsed = new URL(url);
      if (!isAllowedVideoHost(parsed.hostname)) {
        throw new ValidationError('URL must be a Rumble video URL or local test media URL');
      }
      const metadata = await fetchMetadata(url);
      const doc = {
        id: id(),
        url,
        rumbleId: rumbleIdFromUrl(url),
        title: String(input.title || metadata.title || 'Untitled video').trim() || 'Untitled video',
        description: String(input.description || metadata.description || ''),
        thumbnail: normalizeThumbnail(input.thumbnail || metadata.thumbnail),
        durationSeconds: normalizeDuration(input.durationSeconds) || metadata.durationSeconds || null,
        defaultAccountId: input.defaultAccountId || null,
        notes: input.notes ? String(input.notes) : '',
        createdAt: now(),
        updatedAt: now(),
      };
      await store.putEntity(KIND, doc);
      bus.log(`VIDEO ADDED — ${doc.title}`, { type: 'video' });
      return doc;
    },
    async update(videoId, input = {}) {
      const doc = await store.getEntity(KIND, videoId);
      if (!doc) throw new ValidationError('Video not found');
      if (input.title !== undefined) doc.title = String(input.title).trim() || doc.title;
      if (input.description !== undefined) doc.description = String(input.description);
      if (input.thumbnail !== undefined) doc.thumbnail = normalizeThumbnail(input.thumbnail);
      if (input.notes !== undefined) doc.notes = String(input.notes || '');
      if (input.defaultAccountId !== undefined) doc.defaultAccountId = input.defaultAccountId || null;
      if (input.durationSeconds !== undefined) doc.durationSeconds = normalizeDuration(input.durationSeconds);
      if (input.url !== undefined) {
        const url = normalizeUrl(input.url);
        if (!url) throw new ValidationError('Invalid video URL');
        const parsed = new URL(url);
        if (!isAllowedVideoHost(parsed.hostname)) {
          throw new ValidationError('URL must be a Rumble video URL or local test media URL');
        }
        doc.url = url;
        doc.rumbleId = rumbleIdFromUrl(url);
      }
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      bus.log(`VIDEO UPDATED — ${doc.title}`, { type: 'video' });
      return doc;
    },
    async remove(videoId) {
      const doc = await store.getEntity(KIND, videoId);
      if (!doc) return false;
      await store.deleteEntity(KIND, videoId);
      bus.log(`VIDEO REMOVED — ${doc.title}`, { type: 'video' });
      return true;
    },
    async validate(url) {
      const normalized = normalizeUrl(url);
      if (!normalized) return { valid: false, reason: 'Invalid URL' };
      const parsed = new URL(normalized);
      if (!isAllowedVideoHost(parsed.hostname)) {
        return { valid: false, reason: 'Not a Rumble or local test URL' };
      }
      const metadata = await fetchMetadata(normalized);
      return {
        valid: true,
        url: normalized,
        metadata,
        isLocalTest: isLocalTestMedia(normalized),
      };
    },
  };
}
