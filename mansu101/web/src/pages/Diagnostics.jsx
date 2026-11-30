import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, LoadingBlock } from '../components/ui.jsx';

export default function Diagnostics() {
  const [diagnostics, setDiagnostics] = useState(null);
  const [network, setNetwork] = useState(null);

  async function load() {
    const [d, n] = await Promise.all([api('/diagnostics'), api('/rumble/network')]);
    setDiagnostics(d);
    setNetwork(n);
  }

  useEffect(() => { load(); }, []);

  if (!diagnostics) return <LoadingBlock rows={4} height="h-16" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="System Diagnostics" description="Platform, browser and network status." actions={<button className="btn-secondary btn-sm" onClick={load}>Refresh</button>} />
      <Card title="Platform and browser">
        <pre className="overflow-auto text-[11px]">{JSON.stringify(diagnostics, null, 2)}</pre>
      </Card>
      <Card title="Network">
        <pre className="overflow-auto text-[11px]">{JSON.stringify(network, null, 2)}</pre>
      </Card>
    </div>
  );
}
