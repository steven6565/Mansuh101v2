import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { Card, SectionHeader, Field, LoadingBlock } from '../components/ui.jsx';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [health, setHealth] = useState(null);
  const [boot, setBoot] = useState(null);
  const [runtime, setRuntime] = useState(null);
  const [browserPath, setBrowserPath] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    const [s, h, b] = await Promise.all([api('/rumble/settings'), api('/health'), api('/bootstrap')]);
    setSettings(s.settings || {});
    setRuntime(s.runtime || null);
    setBrowserPath(s.settings?.browserPath || '');
    setHealth(h);
    setBoot(b);
  }

  useEffect(() => { load(); }, []);

  async function save() {
    setSaving(true);
    try {
      const result = await post('/rumble/settings', { browserPath });
      setSettings(result.settings);
    } finally {
      setSaving(false);
    }
  }

  if (!settings || !health || !boot) return <LoadingBlock rows={4} height="h-16" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Settings" description="Runtime configuration and browser executable path." />
      <Card title="Browser">
        <div className="space-y-3">
          <Field label="Chromium executable path" hint="Leave blank to auto-detect. Use an absolute path for Termux, Linux or Windows.">
            <input className="input" value={browserPath} onChange={(e) => setBrowserPath(e.target.value)} placeholder="/usr/bin/chromium" />
          </Field>
          <div className="text-[12px] text-muted">Effective path: {settings.effectiveBrowserPath || 'not found'}</div>
          <button className="btn-primary btn-sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save browser path'}</button>
        </div>
      </Card>
      <Card title="Runtime">
        <div className="mb-3 grid gap-2 text-[11.5px] sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-line px-3 py-2"><p className="text-faint">Mode</p><p className="font-medium text-ink">{runtime?.mode ?? '—'}</p></div>
          <div className="rounded-lg border border-line px-3 py-2"><p className="text-faint">Bind</p><p className="font-medium text-ink">{runtime ? `${runtime.host}:${runtime.port}` : '—'}</p></div>
          <div className="rounded-lg border border-line px-3 py-2"><p className="text-faint">Platform</p><p className="font-medium text-ink">{runtime ? `${runtime.platform}/${runtime.arch}` : '—'}</p></div>
          <div className="rounded-lg border border-line px-3 py-2"><p className="text-faint">Node</p><p className="font-medium text-ink">{runtime?.node ?? '—'}</p></div>
        </div>
        <p className="mb-3 text-[11px] text-muted">Legacy SEO module: {runtime?.legacySeoEnabled ? 'enabled' : 'disabled (data preserved)'}. Headless browser: {runtime?.browserHeadless ? 'yes' : 'no'}.</p>
        <pre className="overflow-auto text-[11px]">{JSON.stringify({ health, app: boot.app, limits: boot.limits }, null, 2)}</pre>
      </Card>
    </div>
  );
}
