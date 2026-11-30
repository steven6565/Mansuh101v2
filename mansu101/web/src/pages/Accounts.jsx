import { useEffect, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock, Badge } from '../components/ui.jsx';
import { Plus, Trash, Play, Alert, Shield } from '../components/Icons.jsx';

const EMPTY_FORM = { nickname: '', username: '', password: '', proxyId: '', videoId: '' };

export default function Accounts({ onNavigate }) {
  const [accounts, setAccounts] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [starting, setStarting] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [a, p, v] = await Promise.all([api('/rumble/accounts'), api('/rumble/proxies'), api('/rumble/videos')]);
      setAccounts(a.accounts || []);
      setProxies(p.proxies || []);
      setVideos(v.videos || []);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function openAdd() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(account) {
    setEditingId(account.id);
    setForm({
      nickname: account.nickname || '',
      username: account.username || '',
      password: '',
      proxyId: account.proxyId || '',
      videoId: account.videoId || '',
    });
    setFormError(null);
    setOpen(true);
  }

  async function saveAccount() {
    setFormError(null);
    if (!form.nickname.trim()) {
      setFormError('Nickname is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        nickname: form.nickname.trim(),
        username: form.username.trim(),
        proxyId: form.proxyId || null,
        videoId: form.videoId || null,
      };
      if (form.password) payload.password = form.password;
      if (editingId) await patch(`/rumble/accounts/${editingId}`, payload);
      else await post('/rumble/accounts', payload);
      setOpen(false);
      setForm(EMPTY_FORM);
      await load();
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeAccount(account) {
    if (!confirm(`Delete "${account.nickname}" and its local browser profile?`)) return;
    setError(null);
    try {
      await del(`/rumble/accounts/${account.id}`);
      await load();
    } catch (e) {
      setError(e);
    }
  }

  async function startSession(account) {
    if (!account.videoId) {
      setError(new Error('Assign a video to this account first, or start the session from Live Screens.'));
      return;
    }
    setStarting(account.id);
    setError(null);
    try {
      const result = await post('/rumble/sessions', { accountId: account.id, videoId: account.videoId });
      if (result.session?.status === 'failed') {
        setError(new Error(result.session.lastError || 'Session failed to start.'));
      } else if (onNavigate) {
        onNavigate('live');
      }
    } catch (e) {
      setError(e);
    } finally {
      setStarting(null);
    }
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Account Manager"
        description="Create, edit and remove isolated Rumble accounts. Passwords are encrypted with AES-256-GCM."
        actions={<button className="btn-primary btn-sm" onClick={openAdd}><Plus size={13} /> Add account</button>}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-negative/20 bg-negative/5 px-3 py-2 text-[12px] text-negative">
          <Alert size={14} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {accounts.length === 0 ? (
        <EmptyState
          title="No accounts"
          description="Add an account you own or are authorized to manage. Credentials stay local and encrypted."
          action={<button className="btn-primary btn-sm" onClick={openAdd}><Plus size={13} /> Add account</button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => (
            <Card
              key={account.id}
              title={account.nickname}
              description={account.username || 'No username saved'}
              actions={<Badge tone={account.hasPassword ? 'positive' : 'warning'} dot>{account.hasPassword ? 'encrypted' : 'no password'}</Badge>}
            >
              <div className="space-y-2 text-[11.5px]">
                <div className="flex items-center gap-1.5 text-muted">
                  <Shield size={12} />
                  <span>Status: {account.status || 'configured'}</span>
                </div>
                <div className="flex justify-between gap-2"><span className="text-faint">Proxy</span><span className="truncate text-ink">{proxies.find((p) => p.id === account.proxyId)?.host || 'direct'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-faint">Video</span><span className="truncate text-ink">{videos.find((v) => v.id === account.videoId)?.title || 'not assigned'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-faint">Last login</span><span className="text-ink">{account.lastLoginAt ? new Date(account.lastLoginAt).toLocaleString() : '—'}</span></div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(account)}>Edit</button>
                  <button className="btn-secondary btn-sm" onClick={() => startSession(account)} disabled={starting === account.id}><Play size={12} /> {starting === account.id ? 'Starting…' : 'Start'}</button>
                  <button className="btn-danger btn-sm" onClick={() => removeAccount(account)}><Trash size={12} /> Delete</button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editingId ? 'Edit account' : 'Add account'} size="max-w-lg">
        <div className="space-y-3">
          <Field label="Nickname" hint="A local label — it is not sent to Rumble.">
            <input className="input" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} placeholder="Main account" />
          </Field>
          <Field label="Username or email">
            <input className="input" autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </Field>
          <Field label={editingId ? 'New password (leave blank to keep saved password)' : 'Password'} hint="Encrypted at rest; never returned by the API.">
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Proxy" hint="Optional. Direct connection is the default.">
            <select className="input" value={form.proxyId} onChange={(e) => setForm({ ...form, proxyId: e.target.value })}>
              <option value="">Direct (no proxy)</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.type} · {p.host}:{p.port}</option>)}
            </select>
          </Field>
          <Field label="Default video">
            <select className="input" value={form.videoId} onChange={(e) => setForm({ ...form, videoId: e.target.value })}>
              <option value="">None</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </Field>
          {formError && (
            <div className="flex items-start gap-1.5 rounded-md border border-negative/20 bg-negative/5 px-2.5 py-2 text-[11.5px] text-negative">
              <Alert size={13} className="mt-0.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" disabled={saving} onClick={saveAccount}>{saving ? 'Saving…' : 'Save account'}</button>
        </div>
      </Modal>
    </div>
  );
}
