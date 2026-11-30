import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, LoadingBlock } from '../components/ui.jsx';
import { Download } from '../components/Icons.jsx';

export default function Analytics() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/rumble/sessions').then((d) => setSessions(d.sessions || [])).finally(() => setLoading(false));
  }, []);

  function exportData(format) {
    const blob = new Blob([JSON.stringify(sessions, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `playback-analytics.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Playback Analytics" description="Local playback test measurements. These are not verified Rumble analytics." actions={
        <>
          <button className="btn-secondary btn-sm" onClick={() => exportData('json')}><Download size={12} /> JSON</button>
          <button className="btn-secondary btn-sm" onClick={() => exportData('csv')}><Download size={12} /> CSV</button>
        </>
      } />
      {sessions.length === 0 ? (
        <EmptyState title="No session data" description="Run sessions to collect playback measurements." />
      ) : (
        <Card title="Sessions">
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="py-2">Account</th>
                  <th>Video</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Duration</th>
                  <th>Elapsed</th>
                  <th>Buffering</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b border-line/50">
                    <td className="py-2">{s.accountNickname}</td>
                    <td>{s.videoTitle}</td>
                    <td>{s.status}</td>
                    <td>{Math.round(s.playback?.progressPercent || 0)}%</td>
                    <td>{Math.round(s.playback?.duration || 0)}s</td>
                    <td>{Math.round(s.playback?.currentTime || 0)}s</td>
                    <td>{s.playback?.buffering ? 'yes' : 'no'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
