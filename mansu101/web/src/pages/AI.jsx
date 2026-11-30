import { useEffect, useState } from 'react';
import { api, post } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Sparkles, CheckCircle } from '../components/Icons.jsx';

export default function AI() {
  const [videos, setVideos] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [selectedVideo, setSelectedVideo] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [comment, setComment] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [v, d] = await Promise.all([api('/rumble/videos'), api('/rumble/ai/drafts')]);
      setVideos(v.videos || []);
      setDrafts(d.drafts || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function analyze() {
    setAnalyzing(true);
    try {
      await post('/rumble/ai/analyze', { videoId: selectedVideo || undefined, title, description });
      await load();
    } catch (e) {
      alert(e.message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function approve() {
    try {
      await post(`/rumble/ai/drafts/${activeDraft.id}/approve`, { comment });
      setApproveOpen(false);
      setComment('');
      await load();
    } catch (e) {
      alert(e.message);
    }
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader title="Gemini AI Assistant" description="Analyze videos and draft comments for human review." />
      <Card title="Analyze video">
        <div className="space-y-3">
          <Field label="Video">
            <select className="input" value={selectedVideo} onChange={(e) => setSelectedVideo(e.target.value)}>
              <option value="">Manual metadata</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
          </Field>
          <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Description"><textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <button className="btn-primary btn-sm" disabled={analyzing} onClick={analyze}>{analyzing ? 'Analyzing…' : 'Analyze'}</button>
        </div>
      </Card>

      <Card title="Drafts">
        {drafts.length === 0 ? (
          <EmptyState title="No drafts" description="Analyze a video to generate suggestions." />
        ) : (
          <div className="space-y-3">
            {drafts.map((draft) => (
              <div key={draft.id} className="rounded-lg border border-line p-3 text-[12px]">
                <div className="font-semibold">{draft.title}</div>
                <div className="mt-1 text-muted">{draft.analysis?.summary}</div>
                {draft.analysis?.commentSuggestions?.length > 0 && (
                  <ul className="mt-2 list-disc pl-5">
                    {draft.analysis.commentSuggestions.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                )}
                <div className="mt-2 text-faint">Status: {draft.status}</div>
                {draft.approvedComment && <div className="mt-1 text-positive">Approved: {draft.approvedComment}</div>}
                <button className="btn-secondary btn-sm mt-2" onClick={() => { setActiveDraft(draft); setComment(draft.analysis?.commentSuggestions?.[0] || ''); setApproveOpen(true); }}>
                  <CheckCircle size={12} /> Review & approve
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={approveOpen} onClose={() => setApproveOpen(false)} title="Approve comment">
        <Field label="Final comment">
          <textarea className="input min-h-24" value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setApproveOpen(false)}>Cancel</button>
          <button className="btn-primary btn-sm" onClick={approve}>Approve</button>
        </div>
      </Modal>
    </div>
  );
}
