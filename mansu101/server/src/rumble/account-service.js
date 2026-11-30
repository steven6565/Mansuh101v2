import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config, dirs } from '../config.js';
import { vault } from '../lib/vault.js';
import { ValidationError } from '../lib/http.js';

const KIND = 'rumbleAccount';

function now() { return new Date().toISOString(); }
function id() { return `acct_${crypto.randomUUID()}`; }

function safeAccount(doc) {
  if (!doc) return null;
  const { passwordEncrypted, ...rest } = doc;
  return { ...rest, hasPassword: Boolean(passwordEncrypted) };
}

function normalizeText(value, field, { required = false, max = 120 } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`${field} is required`);
    return '';
  }
  if (typeof value !== 'string') throw new ValidationError(`${field} must be a string`);
  const text = value.trim();
  if (required && !text) throw new ValidationError(`${field} is required`);
  if (text.length > max) throw new ValidationError(`${field} must be at most ${max} characters`);
  return text;
}

export function createAccountService({ store, bus }) {
  const profileRoot = path.join(dirs.data, 'profiles');

  async function ensureProfileDir(accountId) {
    const dir = path.join(profileRoot, accountId);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }

  return {
    profileRoot,
    async list() {
      const docs = await store.listEntities(KIND, { limit: 100 });
      return docs.map(safeAccount);
    },
    async get(accountId, { includeSecret = false } = {}) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) return null;
      return includeSecret ? doc : safeAccount(doc);
    },
    async create(input = {}) {
      const accounts = await store.listEntities(KIND, { limit: 100 });
      if (accounts.length >= config.maxSessions) {
        throw new ValidationError(`Maximum of ${config.maxSessions} accounts reached`);
      }
      const nickname = normalizeText(input.nickname, 'Nickname', { required: true, max: 80 });
      const username = normalizeText(input.username, 'Username', { max: 160 });
      const accountId = id();
      const profileDir = await ensureProfileDir(accountId);
      const doc = {
        id: accountId,
        nickname,
        username,
        passwordEncrypted: input.password ? vault.encrypt(String(input.password)) : null,
        proxyId: input.proxyId ? String(input.proxyId) : null,
        videoId: input.videoId ? String(input.videoId) : null,
        profileDir,
        status: 'configured',
        lastLoginAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      await store.putEntity(KIND, doc);
      bus.log(`RUMBLE ACCOUNT CREATED — ${doc.nickname}`, { type: 'account' });
      return safeAccount(doc);
    },
    async update(accountId, input = {}) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) throw new ValidationError('Account not found');
      if (input.nickname !== undefined) {
        doc.nickname = normalizeText(input.nickname, 'Nickname', { required: true, max: 80 });
      }
      if (input.username !== undefined) doc.username = normalizeText(input.username, 'Username', { max: 160 });
      if (input.password) doc.passwordEncrypted = vault.encrypt(String(input.password));
      if (input.proxyId !== undefined) doc.proxyId = input.proxyId ? String(input.proxyId) : null;
      if (input.videoId !== undefined) doc.videoId = input.videoId ? String(input.videoId) : null;
      if (input.status !== undefined) doc.status = normalizeText(input.status, 'Status', { max: 40 }) || 'configured';
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      bus.log(`RUMBLE ACCOUNT UPDATED — ${doc.nickname}`, { type: 'account' });
      return safeAccount(doc);
    },
    async remove(accountId) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) return false;
      await store.deleteEntity(KIND, accountId);
      if (doc.profileDir) {
        await fs.rm(doc.profileDir, { recursive: true, force: true }).catch(() => {});
      }
      bus.log(`RUMBLE ACCOUNT REMOVED — ${doc.nickname}`, { type: 'account' });
      return true;
    },
    async markLogin(accountId, status) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) return null;
      doc.status = status;
      if (status === 'authenticated') doc.lastLoginAt = now();
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      return safeAccount(doc);
    },
  };
}
