import { useEffect, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Plus, Trash, Play, External } from '../components/Icons.jsx';

export default function Videos() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ url: '', title: '', description: '' });

  async function load() {
    setLoading(true);
    try {
      const data = await api('/rumble/videos');
      setVideos(data.videos || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function validateAndAdd() {
    const result = await post('/rumble/videos/validate', { url: form.url });
    if (!result.valid) throw new Error(result.reason);
    await post('/rumble/videos', form);
    setOpen(false);
    setForm({ url: '', title: '', description: '' });
    await load();
  }

  async function removeVideo(id) {
    if (!confirm('Delete video?')) return;
    await del(`/rumble/videos/${id}`);
    await load();
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Video Library" description="Add and validate Rumble video URLs." actions={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={13} /> Add video</button>} />
      {videos.length === 0 ? (
        <EmptyState title="No videos" description="Add a Rumble video URL." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {videos.map((video) => (
            <Card key={video.id} title={video.title} description={video.url}>
              <div className="space-y-2 text-[12px]">
                {video.description && <p className="text-muted">{video.description}</p>}
                {video.thumbnail && <img src={video.thumbnail} alt="" className="h-24 w-full rounded object-cover" />}
                <div className="flex gap-2">
                  <a className="btn-secondary btn-sm" href={video.url} target="_blank" rel="noreferrer"><External size={12} /> Open</a>
                  <button className="btn-danger btn-sm" onClick={() => removeVideo(video.id)}><Trash size={12} /> Delete</button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add video">
        <div className="space-y-3">
          <Field label="Rumble URL"><input className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} /></Field>
          <Field label="Title (optional)"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Description (optional)"><textarea className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={validateAndAdd}>Save</button>
        </div>
      </Modal>
    </div>
  );
}
