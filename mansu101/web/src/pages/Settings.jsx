import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, LoadingBlock } from '../components/ui.jsx';

export default function Settings() {
  const [health, setHealth] = useState(null);
  const [boot, setBoot] = useState(null);

  useEffect(() => {
    Promise.all([api('/health'), api('/bootstrap')]).then(([h, b]) => {
      setHealth(h);
      setBoot(b);
    });
  }, []);

  if (!health || !boot) return <LoadingBlock rows={4} height="h-16" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Settings" description="Application configuration and status." />
      <Card title="Runtime">
        <pre className="overflow-auto text-[11px]">{JSON.stringify({ health, app: boot.app, limits: boot.limits }, null, 2)}</pre>
      </Card>
    </div>
  );
}
