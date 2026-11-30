import crypto from 'node:crypto';
import { vault } from '../lib/vault.js';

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
    async create(input) {
      const doc = {
        id: id(),
        type: normalizeType(input.type),
        host: String(input.host || '').trim(),
        port: Number(input.port) || 0,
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
    async update(proxyId, input) {
      const doc = await store.getEntity(KIND, proxyId);
      if (!doc) throw new Error('Proxy not found');
      if (input.type !== undefined) doc.type = normalizeType(input.type);
      if (input.host !== undefined) doc.host = String(input.host).trim();
      if (input.port !== undefined) doc.port = Number(input.port) || doc.port;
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
      for (const line of lines) {
        // host:port or host:port:user:pass or URL
        let host, port, username, password;
        if (line.includes('://')) {
          try {
            const url = new URL(line);
            host = url.hostname;
            port = Number(url.port) || (url.protocol.startsWith('https') ? 443 : 80);
            username = url.username ? decodeURIComponent(url.username) : null;
            password = url.password ? decodeURIComponent(url.password) : null;
            type = url.protocol.replace(':', '');
          } catch {
            continue;
          }
        } else {
          const parts = line.split(':');
          host = parts[0];
          port = Number(parts[1]) || 0;
          username = parts[2] || null;
          password = parts[3] || null;
        }
        if (!host || !port) continue;
        const doc = await this.create({ type, host, port, username, password });
        created.push(doc);
      }
      bus.log(`PROXY IMPORT — ${created.length} proxies`, { type: 'proxy' });
      return created;
    },
    async importJson(items) {
      const created = [];
      for (const item of items || []) {
        const doc = await this.create(item);
        created.push(doc);
      }
      return created;
    },
  };
}
