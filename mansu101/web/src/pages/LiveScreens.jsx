import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock, Badge, Progress } from '../components/ui.jsx';
import { Play, Pause, X, Refresh, Eye, Alert, Plus } from '../components/Icons.jsx';

const LAYOUTS = [1, 2, 4, 6, 9, 12, 15];

function formatTime(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return '—';
  const total = Math.floor(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`;
}

const STATUS_TONE = {
  running: 'positive',
  paused: 'warning',
  completed: 'info',
  failed: 'negative',
  starting: 'brand',
  stopping: 'neutral',
  stopped: 'neutral',
};

function ConnectionBadge({ session }) {
  const connection = session.connection || {};
  const tone = connection.status === 'connected'
    ? 'positive'
    : connection.status === 'error' || connection.status === 'disconnected'
      ? 'negative'
      : connection.status === 'paused'
        ? 'warning'
        : 'neutral';
  return (
    <Badge tone={tone} dot>
      {connection.status || 'unknown'}
    </Badge>
  );
}

export default function LiveScreens({ onNavigate }) {
  const [sessions, setSessions] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [videos, setVideos] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [layout, setLayout] = useState(4);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ accountId: '', videoId: '', proxyId: '' });
  const [tick, setTick] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [startError, setStartError] = useState(null);
  const [starting, setStarting] = useState(false);
  const [pending, setPending] = useState({});
  const [previewState, setPreviewState] = useState({});
  const [now, setNow] = useState(Date.now());

  async function load({ quiet = false } = {}) {
    if (!quiet) setLoading(true);
    setError(null);
    try {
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
      setTick(Date.now());
      setForm((current) => ({
        ...current,
        accountId: current.accountId || a.accounts?.[0]?.id || '',
        videoId: current.videoId || v.videos?.[0]?.id || '',
      }));
    } catch (e) {
      setError(e);
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const dataTimer = setInterval(() => load({ quiet: true }), 3000);
    const clockTimer = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(dataTimer); clearInterval(clockTimer); };
  }, []);

  async function startSession() {
    setStartError(null);
    if (!form.accountId) {
      setStartError('Select an account first.');
      return;
    }
    if (!form.videoId) {
      setStartError('Select a video first.');
      return;
    }
    setStarting(true);
    try {
      const result = await post('/rumble/sessions', {
        accountId: form.accountId,
        videoId: form.videoId,
        proxyId: form.proxyId || undefined,
      });
      if (result.session?.status === 'failed') {
        setStartError(result.session.lastError || 'The browser session could not start.');
        await load({ quiet: true });
        return;
      }
      setOpen(false);
      await load({ quiet: true });
    } catch (e) {
      setStartError(e.message);
    } finally {
      setStarting(false);
    }
  }

  async function control(id, action) {
    setPending((current) => ({ ...current, [id]: action }));
    setError(null);
    try {
      await post(`/rumble/sessions/${id}/${action}`);
      await load({ quiet: true });
    } catch (e) {
      setError(e);
    } finally {
      setPending((current) => ({ ...current, [id]: null }));
    }
  }

  const gridClass = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 sm:grid-cols-2',
    4: 'grid-cols-1 sm:grid-cols-2',
    6: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
    9: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
    12: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4',
    15: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5',
  }[layout];

  if (loading && sessions.length === 0) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Live Screens"
        description="Real isolated Chromium sessions with screenshot previews and actual video-element playback state."
        actions={(
          <>
            <select className="input w-28" value={layout} onChange={(e) => setLayout(Number(e.target.value))} aria-label="Grid layout">
              {LAYOUTS.map((n) => <option key={n} value={n}>{n} tiles</option>)}
            </select>
            <button className="btn-secondary btn-sm" onClick={() => load()}><Refresh size={13} /> Refresh</button>
            <button className="btn-primary btn-sm" onClick={() => { setStartError(null); setOpen(true); }}><Plus size={13} /> Start session</button>
          </>
        )}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-negative/20 bg-negative/5 px-3 py-2 text-[12px] text-negative">
          <Alert size={14} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {sessions.length === 0 ? (
        <EmptyState
          title="No live sessions"
          description="Create an account and save a video, then start a session. Chromium is required for previews; the rest of the dashboard works without it."
          action={(
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={() => onNavigate?.('accounts')}>Accounts</button>
              <button className="btn-primary btn-sm" onClick={() => { setStartError(null); setOpen(true); }}>Start session</button>
            </div>
          )}
        />
      ) : (
        <div className={`grid gap-3 ${gridClass}`}>
          {sessions.map((session) => {
            const playback = session.playback || {};
            const connection = session.connection || {};
            const progress = Math.max(0, Math.min(100, Number(playback.progressPercent) || 0));
            const busy = pending[session.id];
            const preview = previewState[session.id];
            const canPlay = ['paused', 'completed', 'failed'].includes(session.status) || playback.paused;
            return (
              <Card
                key={session.id}
                title={session.accountNickname || 'Account'}
                description={session.videoTitle || 'No video'}
                actions={<Badge tone={STATUS_TONE[session.status] || 'neutral'} dot>{session.status}</Badge>}
              >
                <div className="space-y-2.5 text-[11.5px]">
                  <div className="relative aspect-video overflow-hidden rounded-lg border border-line bg-slate-950">
                    {session.previewPath && preview !== 'error' ? (
                      <img
                        src={`/api/rumble/sessions/${session.id}/preview?t=${tick}`}
                        alt={`Browser preview for ${session.videoTitle || 'session'}`}
                        className={`h-full w-full object-contain transition-opacity ${preview === 'ok' ? 'opacity-100' : 'opacity-0'}`}
                        onLoad={() => setPreviewState((current) => ({ ...current, [session.id]: 'ok' }))}
                        onError={() => setPreviewState((current) => ({ ...current, [session.id]: 'error' }))}
                      />
                    ) : null}

                    {(!session.previewPath || preview !== 'ok') && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
                        <Eye size={18} className="text-slate-400" />
                        {preview === 'error' ? (
                          <p className="text-[11px] text-negative">Preview unavailable. The screenshot request failed.</p>
                        ) : session.previewPath ? (
                          <p className="text-[11px] text-slate-300">Loading preview…</p>
                        ) : (
                          <p className="text-[11px] text-slate-300">
                            {session.status === 'starting' ? 'Starting browser…' : 'Waiting for the first screenshot…'}
                          </p>
                        )}
                        <p className="text-[10px] text-slate-500">Previews are periodic JPEG screenshots, not a video stream.</p>
                      </div>
                    )}

                    <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                      <Badge tone={STATUS_TONE[session.status] || 'neutral'} dot>{session.status}</Badge>
                      <ConnectionBadge session={session} />
                    </div>
                    {session.proxyCountry && (
                      <div className="absolute right-2 top-2"><Badge tone="info">{session.proxyCountry}</Badge></div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-ink">{session.videoTitle || 'No video assigned'}</span>
                      <span className="shrink-0 tabular-nums text-muted">{Math.round(progress)}%</span>
                    </div>
                    <Progress value={progress} tone={session.status === 'failed' ? 'negative' : session.status === 'completed' ? 'positive' : 'brand'} />
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] text-muted">
                      <span className="tabular-nums">{formatTime(playback.currentTime)} / {formatTime(playback.duration)}</span>
                      <span className="tabular-nums">
                        {playback.remainingSeconds != null ? `${formatTime(playback.remainingSeconds)} left` : 'remaining unknown'}
                      </span>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]">
                    <div className="flex justify-between gap-2"><dt className="text-faint">Connection</dt><dd className="truncate text-ink">{connection.status || 'unknown'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-faint">Video element</dt><dd className="text-ink">{connection.videoFound ? 'found' : 'not found'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-faint">Ready state</dt><dd className="text-ink">{playback.readyState ?? '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-faint">Buffering</dt><dd className="text-ink">{playback.buffering ? 'yes' : 'no'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-faint">Login</dt><dd className="truncate text-ink">{session.loginStatus || '—'}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-faint">Proxy</dt><dd className="truncate text-ink">{session.proxyCountry || 'direct'}</dd></div>
                  </dl>

                  {(session.lastError || connection.lastError) && (
                    <div className="flex items-start gap-1.5 rounded-md border border-negative/20 bg-negative/5 px-2 py-1.5 text-[10.5px] text-negative">
                      <Alert size={12} className="mt-0.5 shrink-0" />
                      <span>{session.lastError || connection.lastError}</span>
                    </div>
                  )}

                  {connection.requestFailures?.length > 0 && (
                    <details className="rounded-md border border-line bg-sunken/50 px-2 py-1.5 text-[10.5px] text-muted">
                      <summary className="cursor-pointer">Recent failed requests ({connection.requestFailures.length})</summary>
                      <ul className="mt-1 space-y-1">
                        {connection.requestFailures.slice(-3).map((failure, index) => (
                          <li key={index} className="break-all font-mono text-[9.5px]">{failure.type}: {failure.error}</li>
                        ))}
                      </ul>
                    </details>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {canPlay ? (
                      <button className="btn-primary btn-sm" onClick={() => control(session.id, 'resume')} disabled={Boolean(busy)} title="Play / resume">
                        <Play size={11} /> {busy === 'resume' ? 'Starting…' : 'Play'}
                      </button>
                    ) : (
                      <button className="btn-secondary btn-sm" onClick={() => control(session.id, 'pause')} disabled={Boolean(busy)} title="Pause">
                        <Pause size={11} /> {busy === 'pause' ? 'Pausing…' : 'Pause'}
                      </button>
                    )}
                    <button className="btn-secondary btn-sm" onClick={() => control(session.id, 'restart')} disabled={Boolean(busy)} title="Restart session">
                      <Refresh size={11} /> Restart
                    </button>
                    <button className="btn-danger btn-sm" onClick={() => control(session.id, 'stop')} disabled={Boolean(busy)} title="Stop session">
                      <X size={11} /> Stop
                    </button>
                  </div>
                  <p className="text-[9.5px] text-faint">
                    Last state {session.lastStateAt ? `${Math.max(0, Math.round((now - new Date(session.lastStateAt).getTime()) / 1000))}s ago` : 'not received yet'}
                    {session.previewUpdatedAt && Number.isFinite(new Date(session.previewUpdatedAt).getTime()) ? ` · preview ${Math.max(0, Math.round((now - new Date(session.previewUpdatedAt).getTime()) / 1000))}s ago` : ''}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Start browser session" description="Select an authorized account and a saved video. A proxy is optional.">
        <div className="space-y-3">
          <Field label="Account">
            <select className="input" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
              <option value="">Select account</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}{a.username ? ` · ${a.username}` : ''}</option>)}
            </select>
          </Field>
          <Field label="Video">
            <select className="input" value={form.videoId} onChange={(e) => setForm({ ...form, videoId: e.target.value })}>
              <option value="">Select video</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </Field>
          <Field label="Proxy" hint="Leave empty for a direct connection.">
            <select className="input" value={form.proxyId} onChange={(e) => setForm({ ...form, proxyId: e.target.value })}>
              <option value="">Direct (no proxy)</option>
              {proxies.map((p) => <option key={p.id} value={p.id}>{p.type} · {p.host}:{p.port}{p.country ? ` · ${p.country}` : ''}</option>)}
            </select>
          </Field>
          {accounts.length === 0 && <p className="text-[11.5px] text-warning">Add an account first in Account Manager.</p>}
          {videos.length === 0 && <p className="text-[11.5px] text-warning">Add a video first in Video Manager.</p>}
          {startError && (
            <div className="flex items-start gap-1.5 rounded-md border border-negative/20 bg-negative/5 px-2.5 py-2 text-[11.5px] text-negative">
              <Alert size={13} className="mt-0.5 shrink-0" />
              <span>{startError}</span>
            </div>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={startSession} disabled={starting || !form.accountId || !form.videoId}>
            {starting ? 'Starting…' : 'Start session'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
