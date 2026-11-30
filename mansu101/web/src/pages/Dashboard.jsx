import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, LoadingBlock, StatTile } from '../components/ui.jsx';
import { Users, Play, Globe, Alert, Eye } from '../components/Icons.jsx';

export default function Dashboard() {
  const [overview, setOverview] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [o, s] = await Promise.all([api('/rumble/overview'), api('/rumble/sessions')]);
      setOverview(o);
      setSessions(s.sessions || []);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);

  if (loading && !overview) return <LoadingBlock rows={6} height="h-20" />;
  if (error) return <div className="text-negative">{error.message}</div>;

  return (
    <div className="space-y-4">
      <SectionHeader title="Overview" description="Real-time system state for configured accounts and sessions." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Configured accounts" value={overview?.accounts} icon={Users} />
        <StatTile label="Active sessions" value={overview?.activeSessions} icon={Play} />
        <StatTile label="Available proxies" value={overview?.proxies} hint={`${overview?.healthyProxies ?? 0} healthy`} icon={Globe} />
        <StatTile label="Videos playing" value={overview?.playing} icon={Eye} />
        <StatTile label="Failed sessions" value={overview?.failedSessions} icon={Alert} />
        <StatTile label="Unhealthy proxies" value={overview?.unhealthyProxies} icon={Alert} />
        <StatTile label="Videos in library" value={overview?.videos} />
        <StatTile label="Max sessions" value={overview?.maxSessions} />
      </div>
      <Card title="Active sessions">
        {sessions.length === 0 ? (
          <EmptyState title="No active sessions" description="Start a session from Live Screens or Accounts." />
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <div key={session.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12px]">
                <span>{session.accountNickname} · {session.videoTitle}</span>
                <span className="text-muted">{session.status} · {Math.round(session.playback?.progressPercent || 0)}%</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
