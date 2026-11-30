import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Play, Pause, X, Refresh, Eye } from '../components/Icons.jsx';

const LAYOUTS = [1, 2, 4, 6, 9, 12, 15];

export default function LiveScreens() {
  const [sessions, setSessions] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [videos, setVideos] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [layout, setLayout] = useState(4);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ accountId: '', videoId: '', proxyId: '' });
  const [tick, setTick] = useState(Date.now());

  async function load() {
    const [s, a, v, p] = await Promise.all([
      api('/rumble/sessions'),
      api('/rumble/accounts'),
      api('/rumble/videos'),
      api('/rumble/proxies'),
    ]);
    setSessions(s.sessions || []);
    setAccounts(a.accounts || []);
    setVideos(v.videos || []);
    setProxies(p.proxies || []);
  }

  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 3000); return () => clearInterval(t); }, []);

  async function startSession() {
    try {
      await post('/rumble/sessions', {
        accountId: form.accountId,
        videoId: form.videoId || undefined,
        proxyId: form.proxyId || undefined,
      });
      setOpen(false);
      await load();
    } catch (e) {
      alert(e.message);
    }
  }

  async function control(id, action) {
    try {
      await post(`/rumble/sessions/${id}/${action}`);
      await load();
    } catch (e) {
      alert(e.message);
    }
  }

  const gridClass = {
    1: 'grid-cols-1',
    2: 'grid-cols-2',
    4: 'grid-cols-2 xl:grid-cols-2',
    6: 'grid-cols-2 xl:grid-cols-3',
    9: 'grid-cols-3',
    12: 'grid-cols-3 xl:grid-cols-4',
    15: 'grid-cols-3 xl:grid-cols-5',
  }[layout];

  return (
    <div className="space-y-4">
      <SectionHeader title="Live Screens" description="Monitor and control browser sessions." actions={
        <>
          <select className="input w-24" value={layout} onChange={(e) => setLayout(Number(e.target.value))}>
            {LAYOUTS.map((n) => <option key={n} value={n}>{n} layout</option>)}
          </select>
          <button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Play size={13} /> Start session</button>
        </>
      } />
      {sessions.length === 0 ? (
        <EmptyState title="No live sessions" description="Start a session to see previews." />
      ) : (
        <div className={`grid gap-3 ${gridClass}`}>
          {sessions.map((session) => (
            <Card key={session.id} title={session.accountNickname} description={session.videoTitle}>
              <div className="space-y-2 text-[11px]">
                <div className="aspect-video overflow-hidden rounded bg-black">
                  <img src={`/api/rumble/sessions/${session.id}/preview?t=${tick}`} alt="preview" className="h-full w-full object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                </div>
                <div className="flex items-center justify-between">
                  <span>{session.status}</span>
                  <span>{session.proxyCountry || 'direct'}</span>
                </div>
                <div>Progress: {Math.round(session.playback?.progressPercent || 0)}%</div>
                <div>Position: {Math.round(session.playback?.currentTime || 0)}s / {Math.round(session.playback?.duration || 0)}s</div>
                <div>Remaining: {session.playback?.remainingSeconds != null ? `${Math.round(session.playback.remainingSeconds)}s` : '—'}</div>
                <div>Buffering: {session.playback?.buffering ? 'yes' : 'no'}</div>
                {session.lastError && <div className="text-negative">{session.lastError}</div>}
                <div className="flex gap-2 pt-1">
                  <button className="btn-secondary btn-sm" onClick={() => control(session.id, 'pause')}><Pause size={11} /></button>
                  <button className="btn-secondary btn-sm" onClick={() => control(session.id, 'resume')}><Play size={11} /></button>
                  <button className="btn-danger btn-sm" onClick={() => control(session.id, 'stop')}><X size={11} /></button>
                  <button className="btn-secondary btn-sm" onClick={() => control(session.id, 'restart')}><Refresh size={11} /></button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Start session">
        <div className="space-y-3">
          <Field label="Account">
            <select className="input" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
              <option value="">Select account</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
            </select>
          </Field>
          <Field label="Video">
            <select className="input" value={form.videoId} onChange={(e) => setForm({ ...form, videoId: e.target.value })}>
              <option value="">Account default / select</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </Field>
          <Field label="Proxy">
            <select className="input" value={form.proxyId} onChange={(e) => setForm({ ...form, proxyId: e.target.value })}>
              <option value="">Account default</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.host}:{p.port}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={startSession}>Start</button>
        </div>
      </Modal>
    </div>
  );
}
