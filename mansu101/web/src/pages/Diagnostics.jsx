import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, LoadingBlock } from '../components/ui.jsx';

export default function Diagnostics() {
  const [health, setHealth] = useState(null);
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    Promise.all([api('/health'), api('/rumble/overview')]).then(([h, o]) => {
      setHealth(h);
      setOverview(o);
    });
  }, []);

  if (!health) return <LoadingBlock rows={4} height="h-16" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="System Diagnostics" description="Health and resource information." />
      <Card title="Health">
        <pre className="overflow-auto text-[11px]">{JSON.stringify(health, null, 2)}</pre>
      </Card>
      <Card title="Overview">
        <pre className="overflow-auto text-[11px]">{JSON.stringify(overview, null, 2)}</pre>
      </Card>
    </div>
  );
}
