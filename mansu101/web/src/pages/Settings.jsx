import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { Card, SectionHeader, Field, LoadingBlock } from '../components/ui.jsx';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [health, setHealth] = useState(null);
  const [boot, setBoot] = useState(null);
  const [browserPath, setBrowserPath] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    const [s, h, b] = await Promise.all([api('/rumble/settings'), api('/health'), api('/bootstrap')]);
    setSettings(s.settings || {});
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
        <pre className="overflow-auto text-[11px]">{JSON.stringify({ health, app: boot.app, limits: boot.limits }, null, 2)}</pre>
      </Card>
    </div>
  );
}
