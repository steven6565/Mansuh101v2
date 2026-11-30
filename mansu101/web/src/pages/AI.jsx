import { useEffect, useState } from 'react';
import { api, post, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock } from '../components/ui.jsx';
import { Sparkles, CheckCircle, Eye } from '../components/Icons.jsx';

export default function AI() {
  const [videos, setVideos] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [models, setModels] = useState([]);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [v, d, s, m] = await Promise.all([
        api('/rumble/videos'),
        api('/rumble/ai/drafts'),
        api('/rumble/ai/settings'),
        api('/rumble/ai/models'),
      ]);
      setVideos(v.videos || []);
      setDrafts(d.drafts || []);
      setSettings(s.settings || null);
      setModels(m.models || []);
      setModel((s.settings && s.settings.model) || '');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function saveKey() {
    await post('/rumble/ai/settings', { apiKey, model: model || undefined });
    setApiKey('');
    await load();
  }

  async function removeKey() {
    await del('/rumble/ai/settings');
    await load();
  }

  async function testConnection() {
    setTesting(true);
    try {
      const result = await post('/rumble/ai/test', { apiKey: apiKey || undefined, model: model || undefined });
      setTestResult(result);
      await load();
    } catch (e) {
      setTestResult({ ok: false, message: e.message });
    } finally {
      setTesting(false);
    }
  }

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
      <SectionHeader title="Gemini AI Assistant" description="Configure Gemini securely and draft comments for human review." />

      <Card title="Gemini configuration">
        <div className="space-y-3">
          <div className="text-[12px] text-muted">
            Status: {settings?.configured ? 'Connected' : 'Not configured'} · Model: {settings?.model || 'default'}
          </div>
          {settings?.maskedKey && <div className="text-[12px]">Saved key: {settings.maskedKey}</div>}
          {settings?.lastConnectedAt && <div className="text-[12px] text-muted">Last successful connection: {settings.lastConnectedAt}</div>}
          {settings?.lastError && <div className="text-[12px] text-negative">{settings.lastError}</div>}

          <Field label="API key">
            <div className="flex gap-2">
              <input
                type={showKey ? 'text' : 'password'}
                className="input flex-1"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={settings?.maskedKey ? 'Enter a new key to replace' : 'Enter Gemini API key'}
              />
              <button type="button" className="btn-secondary btn-sm" onClick={() => setShowKey(!showKey)}>
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
          </Field>

          <Field label="Model">
            <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Default</option>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>

          <div className="flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" onClick={saveKey}>Save API key</button>
            <button className="btn-secondary btn-sm" onClick={testConnection} disabled={testing}>{testing ? 'Testing…' : 'Test connection'}</button>
            <button className="btn-secondary btn-sm" onClick={removeKey}>Remove API key</button>
          </div>
          {testResult && (
            <div className={`text-[12px] ${testResult.ok ? 'text-positive' : 'text-negative'}`}>
              {testResult.message}
            </div>
          )}
        </div>
      </Card>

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
