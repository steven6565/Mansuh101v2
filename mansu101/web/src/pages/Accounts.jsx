import { useEffect, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Plus, Trash, Play, Shield } from '../components/Icons.jsx';

export default function Accounts() {
  const [accounts, setAccounts] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ nickname: '', username: '', password: '', proxyId: '', videoId: '' });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [a, p, v] = await Promise.all([api('/rumble/accounts'), api('/rumble/proxies'), api('/rumble/videos')]);
      setAccounts(a.accounts || []);
      setProxies(p.proxies || []);
      setVideos(v.videos || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function createAccount() {
    setSaving(true);
    try {
      await post('/rumble/accounts', {
        nickname: form.nickname,
        username: form.username,
        password: form.password,
        proxyId: form.proxyId || null,
        videoId: form.videoId || null,
      });
      setOpen(false);
      setForm({ nickname: '', username: '', password: '', proxyId: '', videoId: '' });
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function removeAccount(id) {
    if (!confirm('Delete this account?')) return;
    await del(`/rumble/accounts/${id}`);
    await load();
  }

  async function startSession(accountId, videoId) {
    try {
      await post('/rumble/sessions', { accountId, videoId: videoId || undefined });
      alert('Session started');
    } catch (e) {
      alert(e.message);
    }
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Account Manager" description="Add, edit, and remove isolated Rumble accounts." actions={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={13} /> Add account</button>} />
      {accounts.length === 0 ? (
        <EmptyState title="No accounts" description="Add an authorized account to begin." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <Card key={account.id} title={account.nickname} description={account.username || 'No username'}>
              <div className="space-y-2 text-[12px]">
                <div>Status: {account.status}</div>
                <div>Proxy: {account.proxyId || 'none'}</div>
                <div>Video: {account.videoId || 'none'}</div>
                <div>Password: {account.hasPassword ? 'saved (encrypted)' : 'not set'}</div>
                <div className="flex gap-2 pt-2">
                  <button className="btn-secondary btn-sm" onClick={() => startSession(account.id, account.videoId)}><Play size={12} /> Start</button>
                  <button className="btn-danger btn-sm" onClick={() => removeAccount(account.id)}><Trash size={12} /> Delete</button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add account">
        <div className="space-y-3">
          <Field label="Nickname"><input className="input" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} /></Field>
          <Field label="Username"><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Password"><input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Proxy">
            <select className="input" value={form.proxyId} onChange={(e) => setForm({ ...form, proxyId: e.target.value })}>
              <option value="">None</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.host}:{p.port}</option>)}
            </select>
          </Field>
          <Field label="Video">
            <select className="input" value={form.videoId} onChange={(e) => setForm({ ...form, videoId: e.target.value })}>
              <option value="">None</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" disabled={saving} onClick={createAccount}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </Modal>
    </div>
  );
}
