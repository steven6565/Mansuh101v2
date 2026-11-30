import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, LoadingBlock } from '../components/ui.jsx';

export default function Logs() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/activity?limit=200').then((d) => setEvents(d.events || [])).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingBlock rows={8} height="h-10" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Activity Logs" description="Activity and error events." />
      {events.length === 0 ? (
        <EmptyState title="No events" description="Events will appear here." />
      ) : (
        <Card title="Events" flush>
          <div className="divide-y divide-line">
            {events.map((event, index) => (
              <div key={index} className="px-4 py-2 text-[12px]">
                <span className="text-faint">{event.at}</span> · <span className="font-medium">{event.type}</span> · {event.message}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
