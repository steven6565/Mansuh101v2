import { useEffect, useState } from 'react';
import { api, queryString } from '../lib/api.js';
import { Card, SectionHeader, LoadingBlock, Badge, StatTile } from '../components/ui.jsx';
import { Globe, Server, Alert, Refresh, Shield, Sparkles } from '../components/Icons.jsx';

function toneFor(check) {
  if (!check) return 'neutral';
  if (check.ok === true || check.configured === true) return 'positive';
  if (check.ok === false) return 'negative';
  return 'neutral';
}

function labelFor(key) {
  return {
    dns: 'DNS lookup',
    internet: 'Direct HTTPS',
    rumbleTcp: 'Rumble TCP :443',
    chromium: 'Chromium browser',
    gemini: 'Gemini',
  }[key] || key;
}

function CheckRow({ name, check, icon: Icon = Globe }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-line bg-elevated px-3 py-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sunken text-muted"><Icon size={13} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] font-medium text-ink">{name}</p>
          <Badge tone={toneFor(check)} dot>
            {check?.ok === true ? 'ok' : check?.ok === false ? 'failed' : check?.configured ? 'configured' : 'unknown'}
          </Badge>
        </div>
        {check?.error && <p className="mt-1 break-words text-[11px] text-negative">{check.error}</p>}
        {check?.hint && <p className="mt-1 text-[11px] leading-relaxed text-muted">{check.hint}</p>}
        {check?.message && <p className="mt-1 text-[11px] leading-relaxed text-muted">{check.message}</p>}
        {check?.path && <p className="mt-1 break-all font-mono text-[10px] text-faint">{check.path}</p>}
        {check?.status && <p className="mt-1 font-mono text-[10px] text-faint">HTTP {check.status}</p>}
        {check?.addresses?.length > 0 && <p className="mt-1 break-all font-mono text-[10px] text-faint">{check.addresses.join(', ')}</p>}
        {check?.latencyMs != null && <p className="mt-1 text-[10px] text-faint">{check.latencyMs} ms</p>}
        {check?.model && <p className="mt-1 text-[10px] text-faint">Model: {check.model}</p>}
      </div>
    </div>
  );
}

export default function Network() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [proxyId, setProxyId] = useState('');
  const [testingProxy, setTestingProxy] = useState(false);

  async function load(selectedProxy = '') {
    setLoading(true);
    setError(null);
    try {
      const result = await api(`/rumble/network${queryString({ proxyId: selectedProxy })}`);
      setData(result);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
      setTestingProxy(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function testProxy() {
    if (!proxyId) return;
    setTestingProxy(true);
    await load(proxyId);
  }

  if (loading && !data) return <LoadingBlock rows={5} height="h-16" />;

  const checks = data?.checks || {};
  const summary = data?.summary || {};
  const proxies = checks.proxies || [];

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Network Diagnostics"
        description="Direct connectivity by default. A proxy is optional and is used only where you explicitly assign it."
        actions={<button className="btn-secondary btn-sm" onClick={() => load()}><Refresh size={13} /> Re-run checks</button>}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-negative/20 bg-negative/5 px-3 py-2 text-[12px] text-negative">
          <Alert size={14} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Direct connection" value={summary.directOk ? 'OK' : 'Restricted'} hint={summary.directOk ? 'No proxy required' : 'Local dashboard still works'} icon={Globe} />
        <StatTile label="Checks failed" value={summary.failures?.length ?? 0} hint="See details below" icon={Alert} />
        <StatTile label="Saved proxies" value={proxies.length} hint="Optional" icon={Shield} />
        <StatTile label="Response time" value={data?.responseTimeMs != null ? `${data.responseTimeMs} ms` : '—'} hint="Total diagnostics time" icon={Server} />
      </div>

      <Card title="Connection checks" description={summary.note}>
        <div className="grid gap-2 lg:grid-cols-2">
          <CheckRow name={labelFor('dns')} check={checks.dns} />
          <CheckRow name={labelFor('internet')} check={checks.internet} />
          <CheckRow name={labelFor('rumbleTcp')} check={checks.rumbleTcp} />
          <CheckRow name={labelFor('chromium')} check={checks.chromium} icon={Server} />
          <CheckRow name={labelFor('gemini')} check={checks.gemini} icon={Sparkles} />
        </div>
        <div className="mt-3 rounded-lg border border-line bg-sunken/40 px-3 py-2 text-[11px] leading-relaxed text-muted">
          <strong className="text-ink">How to read this:</strong> a DNS failure, connection reset or timeout is an external network
          condition unless the log names an application error. This page does not rotate proxies, bypass service restrictions or
          generate engagement.
        </div>
      </Card>

      <Card
        title="Proxy checks"
        description="Proxies are optional. Test a saved proxy against its own exit IP without changing the dashboard connection."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <select className="input w-56" value={proxyId} onChange={(e) => setProxyId(e.target.value)}>
              <option value="">Select a proxy</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.type} · {p.host}:{p.port}</option>)}
            </select>
            <button className="btn-secondary btn-sm" onClick={testProxy} disabled={!proxyId || testingProxy}>
              {testingProxy ? 'Testing…' : 'Test proxy'}
            </button>
          </div>
        )}
      >
        {proxies.length === 0 ? (
          <p className="text-[12px] text-muted">No proxies saved. The dashboard uses a direct connection.</p>
        ) : (
          <div className="space-y-2">
            {proxies.map((proxy) => (
              <div key={proxy.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-[11.5px]">
                <div className="min-w-0">
                  <p className="font-mono text-ink">{proxy.type}://{proxy.host}:{proxy.port}</p>
                  <p className="text-[10px] text-faint">{proxy.lastError || proxy.lastCheckedAt || 'not checked yet'}</p>
                </div>
                <Badge tone={proxy.status === 'healthy' ? 'positive' : proxy.status === 'unhealthy' ? 'negative' : 'neutral'}>
                  {proxy.status}{proxy.latencyMs != null ? ` · ${proxy.latencyMs} ms` : ''}
                </Badge>
              </div>
            ))}
          </div>
        )}

        {data?.proxyTest && (
          <div className="mt-3 rounded-lg border border-brand-500/25 bg-brand-500/5 px-3 py-2 text-[11.5px]">
            <p className="font-medium text-ink">Proxy test result</p>
            <p className={data.proxyTest.ok ? 'text-positive' : 'text-negative'}>
              {data.proxyTest.ok ? 'Proxy reachable.' : data.proxyTest.error || 'Proxy check failed.'}
            </p>
            {data.proxyTest.exitIp && <p className="text-muted">Exit IP: {data.proxyTest.exitIp}{data.proxyTest.country ? ` · ${data.proxyTest.country}` : ''}</p>}
            {data.proxyTest.latencyMs != null && <p className="text-muted">Latency: {data.proxyTest.latencyMs} ms</p>}
          </div>
        )}
      </Card>

      <Card title="Raw diagnostics" description="Useful when reporting a problem.">
        <pre className="max-h-72 overflow-auto rounded-lg bg-sunken p-3 text-[10.5px] text-muted">{JSON.stringify(data, null, 2)}</pre>
      </Card>
    </div>
  );
}
