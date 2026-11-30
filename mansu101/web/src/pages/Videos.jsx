import { useEffect, useMemo, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock, Badge } from '../components/ui.jsx';
import { Plus, Trash, Play, External, Refresh, Eye, Alert } from '../components/Icons.jsx';

function formatDuration(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return 'duration unknown';
  const total = Math.round(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`;
}

function isDirectMedia(url) {
  return /\.(mp4|webm|ogg|m4v)(\?|$)/i.test(url || '')
    || String(url || '').includes('/api/rumble/test-media/');
}

export default function Videos({ onNavigate }) {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ url: '', title: '', description: '', thumbnail: '', durationSeconds: '' });
  const [validating, setValidating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [metadataNote, setMetadataNote] = useState(null);
  const [playerError, setPlayerError] = useState(null);

  const selected = useMemo(() => videos.find((video) => video.id === selectedId) || null, [videos, selectedId]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/rumble/videos');
      const list = data.videos || [];
      setVideos(list);
      setSelectedId((current) => (list.some((video) => video.id === current) ? current : (list[0]?.id || '')));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function openAdd() {
    setEditingId(null);
    setForm({ url: '', title: '', description: '', thumbnail: '', durationSeconds: '' });
    setMetadataNote(null);
    setOpen(true);
  }

  function openEdit(video) {
    setEditingId(video.id);
    setForm({
      url: video.url || '',
      title: video.title || '',
      description: video.description || '',
      thumbnail: video.thumbnail || '',
      durationSeconds: video.durationSeconds || '',
    });
    setMetadataNote(null);
    setOpen(true);
  }

  async function checkUrl() {
    if (!form.url.trim()) {
      setMetadataNote({ ok: false, message: 'Enter a Rumble video URL or the local test media URL first.' });
      return;
    }
    setValidating(true);
    setMetadataNote(null);
    try {
      const result = await post('/rumble/videos/validate', { url: form.url });
      if (!result.valid) {
        setMetadataNote({ ok: false, message: result.reason || 'URL is not valid.' });
        return;
      }
      const meta = result.metadata || {};
      setForm((current) => ({
        ...current,
        url: result.url || current.url,
        title: current.title || meta.title || '',
        description: current.description || meta.description || '',
        thumbnail: current.thumbnail || meta.thumbnail || '',
        durationSeconds: current.durationSeconds || meta.durationSeconds || '',
      }));
      setMetadataNote({
        ok: true,
        message: meta.title || meta.durationSeconds
          ? 'Metadata found. Review the title, thumbnail and duration before saving.'
          : 'URL accepted. Add a title or metadata manually if the page did not expose any.',
      });
    } catch (e) {
      setMetadataNote({ ok: false, message: e.message });
    } finally {
      setValidating(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        url: form.url,
        title: form.title,
        description: form.description,
        thumbnail: form.thumbnail || null,
        durationSeconds: form.durationSeconds === '' ? null : Number(form.durationSeconds),
      };
      const result = editingId
        ? await patch(`/rumble/videos/${editingId}`, payload)
        : await post('/rumble/videos', payload);
      setOpen(false);
      await load();
      if (result.video?.id) setSelectedId(result.video.id);
    } catch (e) {
      setMetadataNote({ ok: false, message: e.message });
    } finally {
      setSaving(false);
    }
  }

  async function remove(video) {
    if (!confirm(`Delete "${video.title}" from the library?`)) return;
    try {
      await del(`/rumble/videos/${video.id}`);
      await load();
    } catch (e) {
      setError(e);
    }
  }

  if (loading && videos.length === 0) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Video Manager"
        description="Save Rumble URLs, review metadata and open controlled local playback. No views or engagement are generated."
        actions={(
          <>
            <button className="btn-secondary btn-sm" onClick={load}><Refresh size={13} /> Refresh</button>
            <button className="btn-primary btn-sm" onClick={openAdd}><Plus size={13} /> Add video</button>
          </>
        )}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-negative/20 bg-negative/5 px-3 py-2 text-[12px] text-negative">
          <Alert size={14} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {videos.length === 0 ? (
        <EmptyState
          title="No videos saved"
          description="Add a Rumble video URL, or use the local test media URL http://127.0.0.1:4000/api/rumble/test-media/sample.mp4 for authorized playback testing."
          action={<button className="btn-primary btn-sm" onClick={openAdd}><Plus size={13} /> Add video</button>}
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
          <div className="space-y-2">
            {videos.map((video) => {
              const active = video.id === selectedId;
              return (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => { setSelectedId(video.id); setPlayerError(null); }}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    active ? 'border-brand-500/50 bg-brand-500/5' : 'border-line bg-elevated hover:border-brand-500/30'
                  }`}
                >
                  <div className="flex gap-2.5">
                    <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md bg-sunken">
                      {video.thumbnail ? (
                        <img src={video.thumbnail} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Play size={18} className="text-faint" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-ink">{video.title}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-muted">{video.url}</p>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-faint">
                        <span>{formatDuration(video.durationSeconds)}</span>
                        {video.rumbleId && <span className="font-mono">#{video.rumbleId}</span>}
                        {active && <Badge tone="brand">selected</Badge>}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {selected && (
            <Card
              title={selected.title}
              description={selected.url}
              actions={(
                <>
                  <button className="btn-secondary btn-sm" onClick={() => openEdit(selected)}>Edit</button>
                  <button className="btn-danger btn-sm" onClick={() => remove(selected)}><Trash size={12} /> Delete</button>
                </>
              )}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                  <Badge tone="neutral">{formatDuration(selected.durationSeconds)}</Badge>
                  {selected.rumbleId && <Badge tone="neutral">Rumble #{selected.rumbleId}</Badge>}
                  <span>Saved {selected.updatedAt ? new Date(selected.updatedAt).toLocaleString() : 'locally'}</span>
                </div>

                {isDirectMedia(selected.url) ? (
                  <video
                    key={selected.id}
                    src={selected.url}
                    controls
                    preload="metadata"
                    className="aspect-video w-full rounded-lg bg-black"
                    onError={() => setPlayerError('The browser could not load this media URL. Check that the local test file exists and that the server is reachable.')}
                  />
                ) : selected.rumbleId ? (
                  <iframe
                    key={selected.id}
                    title={`Rumble preview: ${selected.title}`}
                    src={`https://rumble.com/embed/${selected.rumbleId}/`}
                    className="aspect-video w-full rounded-lg border border-line bg-black"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[12px] text-muted">
                    No embedded preview is available for this URL. Open it in a new tab or run it in a Live Screen.
                  </div>
                )}

                {playerError && (
                  <p className="flex items-start gap-1.5 text-[11.5px] text-negative"><Alert size={13} className="mt-0.5 shrink-0" /> {playerError}</p>
                )}

                {selected.description && <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-muted">{selected.description}</p>}
                {selected.notes && <p className="text-[11px] text-faint">Notes: {selected.notes}</p>}

                <div className="flex flex-wrap gap-2 pt-1">
                  <a className="btn-secondary btn-sm" href={selected.url} target="_blank" rel="noreferrer"><External size={12} /> Open source</a>
                  <button className="btn-primary btn-sm" onClick={() => onNavigate?.('live')}><Eye size={12} /> Open Live Screens</button>
                </div>
                <p className="text-[10.5px] leading-relaxed text-faint">
                  Manual playback here is for viewing and authorized testing. Browser sessions in Live Screens report the real
                  video element state; they do not create artificial views or watch time.
                </p>
              </div>
            </Card>
          )}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editingId ? 'Edit video' : 'Add video'}
        description="Rumble video URLs and the local test media URL are accepted."
        size="max-w-xl"
      >
        <div className="space-y-3">
          <Field label="Video URL" hint="Example: https://rumble.com/v... or http://127.0.0.1:4000/api/rumble/test-media/sample.mp4">
            <div className="flex gap-2">
              <input className="input flex-1" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://rumble.com/v..." />
              <button type="button" className="btn-secondary btn-sm" onClick={checkUrl} disabled={validating}>
                {validating ? 'Checking…' : 'Check'}
              </button>
            </div>
          </Field>
          <Field label="Title">
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <Field label="Description">
            <textarea className="input min-h-20" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Thumbnail URL">
              <input className="input" value={form.thumbnail} onChange={(e) => setForm({ ...form, thumbnail: e.target.value })} placeholder="https://..." />
            </Field>
            <Field label="Duration (seconds)" hint="Optional. Live playback still reports the real duration.">
              <input className="input" type="number" min="0" value={form.durationSeconds} onChange={(e) => setForm({ ...form, durationSeconds: e.target.value })} />
            </Field>
          </div>
          {form.thumbnail && (
            <div className="overflow-hidden rounded-lg border border-line">
              <img src={form.thumbnail} alt="" className="h-28 w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            </div>
          )}
          {metadataNote && (
            <p className={`text-[11.5px] ${metadataNote.ok ? 'text-positive' : 'text-negative'}`}>{metadataNote.message}</p>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={save} disabled={saving || !form.url.trim()}>
            {saving ? 'Saving…' : 'Save video'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
