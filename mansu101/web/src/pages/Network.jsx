import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, LoadingBlock } from '../components/ui.jsx';
import { Globe, Server, Alert } from '../components/Icons.jsx';

export default function Network() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await api('/rumble/network');
      setData(result);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  if (loading) return <LoadingBlock rows={4} height="h-16" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Network Diagnostics" description="Connectivity and service status." actions={<button className="btn-secondary btn-sm" onClick={load}>Refresh</button>} />
      <Card title="Checks">
        <pre className="overflow-auto text-[11px]">{JSON.stringify(data, null, 2)}</pre>
      </Card>
    </div>
  );
}
