import crypto from 'node:crypto';
import { vault } from '../lib/vault.js';
import { ValidationError } from '../lib/http.js';

const KIND = 'rumbleProxy';

function now() { return new Date().toISOString(); }
function id() { return `proxy_${crypto.randomUUID()}`; }

function safeProxy(doc) {
  if (!doc) return null;
  const { passwordEncrypted, ...rest } = doc;
  return { ...rest, hasPassword: Boolean(passwordEncrypted) };
}

function normalizeType(type) {
  const value = String(type || 'http').toLowerCase();
  return ['http', 'https', 'socks4', 'socks5'].includes(value) ? value : 'http';
}

function normalizeHost(value) {
  const host = String(value || '').trim();
  if (!host) throw new ValidationError('Proxy host is required');
  if (host.length > 255) throw new ValidationError('Proxy host is too long');
  return host;
}

function normalizePort(value, { required = true } = {}) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    if (!required && (value === undefined || value === null || value === '')) return null;
    throw new ValidationError('Proxy port must be a number between 1 and 65535');
  }
  return port;
}

export function createProxyService({ store, bus }) {
  return {
    async list() {
      const docs = await store.listEntities(KIND, { limit: 500 });
      return docs.map(safeProxy);
    },
    async get(proxyId, { includeSecret = false } = {}) {
      const doc = await store.getEntity(KIND, proxyId);
      if (!doc) return null;
      return includeSecret ? doc : safeProxy(doc);
    },
    async create(input = {}) {
      const host = normalizeHost(input.host);
      const port = normalizePort(input.port);
      const doc = {
        id: id(),
        type: normalizeType(input.type),
        host,
        port,
        username: input.username ? String(input.username).trim() : null,
        passwordEncrypted: input.password ? vault.encrypt(String(input.password)) : null,
        country: input.country || null,
        countryCode: input.countryCode || null,
        city: input.city || null,
        isp: input.isp || null,
        exitIp: input.exitIp || null,
        latencyMs: null,
        status: 'unchecked',
        lastCheckedAt: null,
        preferred: Boolean(input.preferred),
        createdAt: now(),
        updatedAt: now(),
      };
      await store.putEntity(KIND, doc);
      bus.log(`PROXY ADDED — ${doc.host}:${doc.port} (${doc.type})`, { type: 'proxy' });
      return safeProxy(doc);
    },
    async update(proxyId, input = {}) {
      const doc = await store.getEntity(KIND, proxyId);
      if (!doc) throw new ValidationError('Proxy not found');
      if (input.type !== undefined) doc.type = normalizeType(input.type);
      if (input.host !== undefined) doc.host = normalizeHost(input.host);
      if (input.port !== undefined) doc.port = normalizePort(input.port);
      if (input.username !== undefined) doc.username = input.username ? String(input.username).trim() : null;
      if (input.password) doc.passwordEncrypted = vault.encrypt(String(input.password));
      if (input.country !== undefined) doc.country = input.country || null;
      if (input.preferred !== undefined) doc.preferred = Boolean(input.preferred);
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      return safeProxy(doc);
    },
    async remove(proxyId) {
      const doc = await store.getEntity(KIND, proxyId);
      if (!doc) return false;
      await store.deleteEntity(KIND, proxyId);
      return true;
    },
    async importText(text, type = 'http') {
      const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const created = [];
      const skipped = [];
      for (const line of lines) {
        // host:port or host:port:user:pass or URL
        let host; let port; let username; let password;
        let lineType = type;
        if (line.includes('://')) {
          try {
            const url = new URL(line);
            host = url.hostname;
            port = Number(url.port) || (url.protocol.startsWith('https') ? 443 : 80);
            username = url.username ? decodeURIComponent(url.username) : null;
            password = url.password ? decodeURIComponent(url.password) : null;
            lineType = url.protocol.replace(':', '');
          } catch {
            skipped.push(line);
            continue;
          }
        } else {
          const parts = line.split(':');
          host = parts[0];
          port = Number(parts[1]) || 0;
          username = parts[2] || null;
          password = parts[3] || null;
        }
        if (!host || !port) {
          skipped.push(line);
          continue;
        }
        try {
          const doc = await this.create({ type: lineType, host, port, username, password });
          created.push(doc);
        } catch (error) {
          skipped.push(`${line} (${error.message})`);
        }
      }
      bus.log(`PROXY IMPORT — ${created.length} created, ${skipped.length} skipped`, { type: 'proxy' });
      return { created, skipped };
    },
    async importJson(items) {
      const created = [];
      const skipped = [];
      for (const item of items || []) {
        try {
          created.push(await this.create(item));
        } catch (error) {
          skipped.push({ item, error: error.message });
        }
      }
      return { created, skipped };
    },
  };
}
