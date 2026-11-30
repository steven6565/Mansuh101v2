import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config, dirs } from '../config.js';
import { vault } from '../lib/vault.js';

const KIND = 'rumbleAccount';

function now() { return new Date().toISOString(); }
function id() { return `acct_${crypto.randomUUID()}`; }

function safeAccount(doc) {
  if (!doc) return null;
  const { passwordEncrypted, ...rest } = doc;
  return { ...rest, hasPassword: Boolean(passwordEncrypted) };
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
    async create(input) {
      const accounts = await store.listEntities(KIND, { limit: 100 });
      if (accounts.length >= config.maxSessions) {
        throw new Error(`Maximum of ${config.maxSessions} accounts reached`);
      }
      const accountId = id();
      const profileDir = await ensureProfileDir(accountId);
      const doc = {
        id: accountId,
        nickname: String(input.nickname || input.username || 'Account').trim(),
        username: String(input.username || '').trim(),
        passwordEncrypted: input.password ? vault.encrypt(String(input.password)) : null,
        proxyId: input.proxyId || null,
        videoId: input.videoId || null,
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
    async update(accountId, input) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) throw new Error('Account not found');
      if (input.nickname !== undefined) doc.nickname = String(input.nickname).trim();
      if (input.username !== undefined) doc.username = String(input.username).trim();
      if (input.password) doc.passwordEncrypted = vault.encrypt(String(input.password));
      if (input.proxyId !== undefined) doc.proxyId = input.proxyId || null;
      if (input.videoId !== undefined) doc.videoId = input.videoId || null;
      doc.updatedAt = now();
      await store.putEntity(KIND, doc);
      return safeAccount(doc);
    },
    async remove(accountId) {
      const doc = await store.getEntity(KIND, accountId);
      if (!doc) return false;
      await store.deleteEntity(KIND, accountId);
      await fs.rm(doc.profileDir, { recursive: true, force: true }).catch(() => {});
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
