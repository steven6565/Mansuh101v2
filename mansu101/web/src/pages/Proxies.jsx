import { useEffect, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Plus, Trash, Globe, CheckCircle, Alert } from '../components/Icons.jsx';

const PREFERRED_COUNTRIES = ['United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France'];

export default function Proxies() {
  const [proxies, setProxies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [form, setForm] = useState({ type: 'http', host: '', port: '', username: '', password: '', country: '' });
  const [bulkText, setBulkText] = useState('');
  const [countryFilter, setCountryFilter] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await api('/rumble/proxies');
      setProxies(data.proxies || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function createProxy() {
    await post('/rumble/proxies', { ...form, port: Number(form.port) });
    setOpen(false);
    setForm({ type: 'http', host: '', port: '', username: '', password: '', country: '' });
    await load();
  }

  async function importBulk() {
    await post('/rumble/proxies/import', { text: bulkText, type: form.type || 'http' });
    setBulkOpen(false);
    setBulkText('');
    await load();
  }

  async function checkProxy(id) {
    await post(`/rumble/proxies/${id}/check`);
    await load();
  }

  async function removeProxy(id) {
    if (!confirm('Delete proxy?')) return;
    await del(`/rumble/proxies/${id}`);
    await load();
  }

  const filtered = countryFilter ? proxies.filter((p) => (p.country || '').toLowerCase().includes(countryFilter.toLowerCase())) : proxies;

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Proxy Settings" description="Direct connection is the default. Add and validate proxies only when you choose to use one." actions={
        <>
          <button className="btn-secondary btn-sm" onClick={() => setBulkOpen(true)}>Bulk import</button>
          <button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={13} /> Add proxy</button>
        </>
      } />
      <div className="flex gap-2">
        <input className="input" placeholder="Filter by country" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} />
        <select className="input w-48" value="" onChange={() => {}}>
          <option value="">Preferred countries</option>
          {PREFERRED_COUNTRIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="No proxies" description="Add or import proxies." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((proxy) => (
            <Card key={proxy.id} title={`${proxy.host}:${proxy.port}`} description={proxy.type.toUpperCase()}>
              <div className="space-y-1 text-[12px]">
                <div>Country: {proxy.country || 'unknown'} {proxy.countryCode ? `(${proxy.countryCode})` : ''}</div>
                <div>City: {proxy.city || '—'}</div>
                <div>ISP: {proxy.isp || '—'}</div>
                <div>Exit IP: {proxy.exitIp || '—'}</div>
                <div>Latency: {proxy.latencyMs != null ? `${proxy.latencyMs} ms` : '—'}</div>
                <div>Status: {proxy.status === 'healthy' ? <span className="text-positive">healthy</span> : proxy.status === 'unhealthy' ? <span className="text-negative">unhealthy</span> : proxy.status}</div>
                {proxy.lastError && <div className="text-negative">{proxy.lastError}</div>}
                <div className="flex gap-2 pt-2">
                  <button className="btn-secondary btn-sm" onClick={() => checkProxy(proxy.id)}>{proxy.status === 'healthy' ? <CheckCircle size={12} /> : <Globe size={12} />} Check</button>
                  <button className="btn-danger btn-sm" onClick={() => removeProxy(proxy.id)}><Trash size={12} /> Delete</button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add proxy">
        <div className="space-y-3">
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
              <option value="socks4">SOCKS4</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </Field>
          <Field label="Host"><input className="input" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} /></Field>
          <Field label="Port"><input className="input" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} /></Field>
          <Field label="Username"><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Password"><input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Country (optional)"><input className="input" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={createProxy}>Save</button>
        </div>
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk import proxies">
        <Field label="Proxy list (host:port or host:port:user:pass or URLs)">
          <textarea className="input min-h-40" value={bulkText} onChange={(e) => setBulkText(e.target.value)} />
        </Field>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setBulkOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={importBulk}>Import</button>
        </div>
      </Modal>
    </div>
  );
}
