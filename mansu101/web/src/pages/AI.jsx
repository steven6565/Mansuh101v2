import { useEffect, useState } from 'react';
import { api, post, patch, del } from '../lib/api.js';
import { Card, SectionHeader, EmptyState, Modal, Field, LoadingBlock, Badge } from '../components/ui.jsx';
import { Sparkles, CheckCircle, Eye, Alert, Refresh } from '../components/Icons.jsx';

export default function AI() {
  const [videos, setVideos] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [models, setModels] = useState([]);
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [error, setError] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState('');
  const [topic, setTopic] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [generating, setGenerating] = useState(false);
  const [metadata, setMetadata] = useState(null);
  const [applying, setApplying] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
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
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const video = videos.find((item) => item.id === selectedVideo);
    if (!video) return;
    setTitle(video.title || '');
    setDescription(video.description || '');
    setTopic(video.title || '');
  }, [selectedVideo, videos]);

  async function saveKey() {
    setError(null);
    setTestResult(null);
    if (!apiKey.trim()) {
      setError(new Error('Enter a Gemini API key first, or use Test connection to test the saved key.'));
      return;
    }
    setSavingKey(true);
    try {
      await post('/rumble/ai/settings', { apiKey: apiKey.trim(), model: model || undefined });
      setApiKey('');
      await load();
      setTestResult({ ok: true, message: 'API key saved and encrypted.' });
    } catch (e) {
      setError(e);
    } finally {
      setSavingKey(false);
    }
  }

  async function removeKey() {
    if (!confirm('Remove the saved Gemini API key from this device?')) return;
    setError(null);
    setTestResult(null);
    try {
      await del('/rumble/ai/settings');
      await load();
      setTestResult({ ok: true, message: 'Saved API key removed.' });
    } catch (e) {
      setError(e);
    }
  }

  async function testConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await post('/rumble/ai/test', { apiKey: apiKey.trim() || undefined, model: model || undefined });
      setTestResult(result);
      await load();
    } catch (e) {
      setTestResult({ ok: false, message: e.message });
    } finally {
      setTesting(false);
    }
  }

  async function generateMetadata() {
    setGenerating(true);
    setError(null);
    setMetadata(null);
    try {
      const result = await post('/rumble/ai/generate-metadata', {
        videoId: selectedVideo || undefined,
        topic: topic || undefined,
        title: title || undefined,
        description: description || undefined,
      });
      setMetadata(result.metadata);
    } catch (e) {
      setError(e);
    } finally {
      setGenerating(false);
    }
  }

  async function applyMetadata() {
    if (!selectedVideo || !metadata) return;
    setApplying(true);
    setError(null);
    try {
      const descriptionWithTags = metadata.hashtags?.length
        ? `${metadata.description || ''}\n\n${metadata.hashtags.join(' ')}`.trim()
        : metadata.description;
      await patch(`/rumble/videos/${selectedVideo}`, {
        title: metadata.title || undefined,
        description: descriptionWithTags || undefined,
      });
      setTestResult({ ok: true, message: 'Generated metadata saved to the selected video.' });
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setApplying(false);
    }
  }

  async function analyze() {
    setAnalyzing(true);
    setError(null);
    try {
      await post('/rumble/ai/analyze', { videoId: selectedVideo || undefined, title, description });
      await load();
    } catch (e) {
      setError(e);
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
      setError(e);
    }
  }

  if (loading) return <LoadingBlock rows={4} height="h-20" />;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Gemini AI"
        description="Store an encrypted API key, test the connection, and draft video metadata for human review."
        actions={<button className="btn-secondary btn-sm" onClick={load}><Refresh size={13} /> Refresh</button>}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-negative/20 bg-negative/5 px-3 py-2 text-[12px] text-negative">
          <Alert size={14} className="mt-0.5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card title="Gemini configuration" description="The key is encrypted with AES-256-GCM and survives restarts.">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Badge tone={settings?.configured ? 'positive' : 'warning'} dot>
                {settings?.configured ? 'configured' : 'not configured'}
              </Badge>
              {settings?.maskedKey && <span className="font-mono text-[11px] text-muted">{settings.maskedKey}</span>}
              <span className="text-muted">Source: {settings?.source || 'none'}</span>
            </div>
            {settings?.lastConnectedAt && <div className="text-[11px] text-muted">Last successful connection: {new Date(settings.lastConnectedAt).toLocaleString()}</div>}
            {settings?.lastError && <div className="text-[11.5px] text-negative">Last error: {settings.lastError}</div>}

            <Field label="API key" hint={settings?.maskedKey ? 'Enter a new key to replace the saved one. Leave blank to keep it.' : 'Create a key in Google AI Studio.'}>
              <div className="flex gap-2">
                <input
                  type={showKey ? 'text' : 'password'}
                  className="input flex-1"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={settings?.maskedKey ? 'Replace saved key (optional)' : 'Enter Gemini API key'}
                  autoComplete="off"
                />
                <button type="button" className="btn-secondary btn-sm" onClick={() => setShowKey(!showKey)} aria-label={showKey ? 'Hide API key' : 'Show API key'}>
                  <Eye size={13} /> {showKey ? 'Hide' : 'Show'}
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
              <button className="btn-primary btn-sm" onClick={saveKey} disabled={savingKey}>{savingKey ? 'Saving…' : 'Save API key'}</button>
              <button className="btn-secondary btn-sm" onClick={testConnection} disabled={testing}>{testing ? 'Testing…' : 'Test connection'}</button>
              <button className="btn-secondary btn-sm" onClick={removeKey} disabled={!settings?.configured}>Remove API key</button>
            </div>
            {testResult && (
              <div className={`text-[12px] ${testResult.ok ? 'text-positive' : 'text-negative'}`}>{testResult.message}</div>
            )}
            {!settings?.configured && (
              <p className="text-[11px] leading-relaxed text-faint">
                Without a key, Gemini actions return a clear error. Accounts, videos, sessions and diagnostics are unaffected.
              </p>
            )}
          </div>
        </Card>

        <Card title="Generate video metadata" description="Create a title, description and hashtags from a topic or an existing video.">
          <div className="space-y-3">
            <Field label="Saved video (optional)">
              <select className="input" value={selectedVideo} onChange={(e) => setSelectedVideo(e.target.value)}>
                <option value="">Manual topic</option>
                {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
              </select>
            </Field>
            <Field label="Topic">
              <input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What is the video about?" />
            </Field>
            <Field label="Current title">
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Current description">
              <textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary btn-sm" onClick={generateMetadata} disabled={generating || (!topic && !title && !description)}>
                <Sparkles size={13} /> {generating ? 'Generating…' : 'Generate metadata'}
              </button>
              <button className="btn-secondary btn-sm" onClick={analyze} disabled={analyzing || (!title && !description)}>
                {analyzing ? 'Analyzing…' : 'Analyze for discussion'}
              </button>
            </div>

            {metadata && (
              <div className="space-y-2 rounded-lg border border-brand-500/25 bg-brand-500/5 p-3 text-[12px]">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">Generated title</p>
                  <p className="mt-0.5 font-medium text-ink">{metadata.title || '—'}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">Description</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-muted">{metadata.description || '—'}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-faint">Hashtags</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(metadata.hashtags || []).map((tag) => <Badge key={tag} tone="neutral">{tag}</Badge>)}
                    {!metadata.hashtags?.length && <span className="text-muted">—</span>}
                  </div>
                </div>
                {selectedVideo && (
                  <button className="btn-primary btn-sm" onClick={applyMetadata} disabled={applying}>
                    {applying ? 'Saving…' : 'Apply to selected video'}
                  </button>
                )}
              </div>
            )}
            <p className="text-[10.5px] leading-relaxed text-faint">
              Generated text is a draft. Review it before publishing. It does not create views, likes or engagement.
            </p>
          </div>
        </Card>
      </div>

      <Card title="Review drafts" description="Drafts from the optional discussion analysis are stored locally for a human to review.">
        {drafts.length === 0 ? (
          <EmptyState title="No drafts" description="Analyze a video to generate discussion suggestions." compact />
        ) : (
          <div className="space-y-3">
            {drafts.map((draft) => (
              <div key={draft.id} className="rounded-lg border border-line p-3 text-[12px]">
                <div className="font-semibold text-ink">{draft.title}</div>
                <div className="mt-1 text-muted">{draft.analysis?.summary}</div>
                {draft.analysis?.commentSuggestions?.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-muted">
                    {draft.analysis.commentSuggestions.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone={draft.status === 'approved' ? 'positive' : 'neutral'}>{draft.status}</Badge>
                  <button className="btn-secondary btn-sm" onClick={() => { setActiveDraft(draft); setComment(draft.analysis?.commentSuggestions?.[0] || ''); setApproveOpen(true); }}>
                    <CheckCircle size={12} /> Review
                  </button>
                </div>
                {draft.approvedComment && <div className="mt-1 text-positive">Approved for manual use: {draft.approvedComment}</div>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={approveOpen} onClose={() => setApproveOpen(false)} title="Review draft comment">
        <Field label="Final comment (copy and post manually)">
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
